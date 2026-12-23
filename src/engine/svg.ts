import { mirrored } from './mirror';
import { drawAngle, opsFor, sceneBox, type RenderCtx } from './render';
import { fontCss } from './render/fonts';
import { haloWidth } from './render/paint';
import {
  baseline, DOT_AT, DOT_PITCH, DOT_R, GRID_MAJOR, LINE_PITCH, SCRIPT_BASE, SCRIPT_GUIDES, SCRIPT_ROW,
} from './render/paper';
import { hash } from './sketch';
import { dotColor, paperColor } from './theme';
import type { Box, El, FileData, Lang, Op, Paper, Scene, Theme } from './types';

/** The same primitives as SVG text. Everything that came from a person is escaped. */

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text and attribute values, and drops characters XML does not allow at all. */
const escapeXml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')
    .replace(/[&<>"']/g, (c) => ENTITY[c]);

type Attrs = Record<string, string | number | undefined>;

const attrs = (a: Attrs) =>
  Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${typeof v === 'number' ? round(v) : escapeXml(v as string)}"`)
    .join('');

const round = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Primitives as SVG elements, without the <svg> around them. Clip ids come from
 * the clip itself, so the result is the same on the server and in the browser
 * and several drawings can share a page; `prefix` keeps them apart when one of
 * the drawings may be hidden.
 */
export function opsToSvg(ops: Op[], files: Record<string, FileData> = {}, prefix = 'fd'): string {
  const clips = new Map<string, string>();
  const body = ops.map((op) => {
    if (op.t === 'text') return textToSvg(op);
    if (op.t === 'image') return imageToSvg(op, files[op.fileId]);
    let clip: string | undefined;
    if (op.clip) {
      const id = `${prefix}-${hash(op.clip).toString(36)}`;
      clips.set(id, op.clip);
      clip = `url(#${id})`;
    }
    return `<path${attrs({
      d: op.d,
      fill: op.fill ?? 'none',
      stroke: op.stroke,
      'stroke-width': op.stroke && (op.sw ?? 1),
      'stroke-linecap': op.stroke && op.cap,
      'stroke-linejoin': op.stroke && 'round',
      'stroke-dasharray': op.stroke && op.dash?.map(round).join(' '),
      'clip-path': clip,
      opacity: op.alpha,
      style: op.blend && `mix-blend-mode:${op.blend}`,
    })}/>`;
  });
  const defs = Array.from(clips, ([id, d]) => `<clipPath id="${escapeXml(id)}"><path${attrs({ d })}/></clipPath>`).join('');
  return (defs && `<defs>${defs}</defs>`) + body.join('');
}

function textToSvg(op: Extract<Op, { t: 'text' }>): string {
  // SVG anchors follow the direction: "start" is the right-hand side of right-to-left text.
  const start = op.dir === 'rtl' ? 'right' : 'left';
  return `<text${attrs({
    x: op.x,
    y: op.y,
    'font-size': op.size,
    'font-family': op.font,
    'font-weight': op.weight,
    'text-anchor': op.anchor === 'center' ? 'middle' : op.anchor === start ? 'start' : 'end',
    direction: op.dir,
    fill: op.fill,
    'paint-order': op.halo && 'stroke',
    stroke: op.halo,
    'stroke-width': op.halo && haloWidth(op.size),
    'stroke-linejoin': op.halo && 'round',
    'xml:space': / {2}|^ /.test(op.s) ? 'preserve' : undefined,
  })}>${escapeXml(op.s)}</text>`;
}

function imageToSvg(op: Extract<Op, { t: 'image' }>, file: FileData | undefined): string {
  const place = { x: op.x, y: op.y, width: op.w, height: op.h };
  // Only bytes that travel inside the picture: a remote address could be used to track readers.
  if (!file || !PICTURE.test(file.dataUrl)) return `<rect${attrs({ ...place, fill: '#adb5bd', opacity: 0.3 })}/>`;
  return `<image${attrs({ ...place, preserveAspectRatio: 'none', href: file.dataUrl })}/>`;
}

export interface SvgOptions {
  lang: Lang;
  theme: Theme;
  /** Part of the board to show, in the view space of `lang`. Everything by default. */
  box?: Box;
  /** Room around the content when no box is given. */
  padding?: number;
  /** Marks on the sheet; the board's own paper by default. */
  paper?: Paper;
  /** false leaves out the sheet and its marks. */
  background?: boolean;
  /** embed: carry the font files. link: load them from this site. none: the page already has them. */
  fonts?: 'embed' | 'link' | 'none';
}

const byZ = (a: El, b: El) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1);

/** A whole board as a standalone SVG document. */
export async function sceneToSvg(scene: Scene, o: SvgOptions): Promise<string> {
  const { lang, theme } = o;
  const base = scene.elements.filter((e) => !e.deleted).sort(byZ);
  const els = lang === scene.settings.baseLang ? base : base.map(mirrored);
  const byId = new Map(els.map((e) => [e.id, e]));
  const ctx: RenderCtx = { lang, theme, statusNames: scene.settings.statusNames, resolve: (id) => byId.get(id), all: () => els };

  const pad = o.padding ?? 32;
  const content = sceneBox(els, ctx) ?? { x: 0, y: 0, w: 400, h: 300 };
  const box = o.box ?? { x: content.x - pad, y: content.y - pad, w: content.w + pad * 2, h: content.h + pad * 2 };
  const view = { x: round(box.x), y: round(box.y), width: round(box.w), height: round(box.h) };

  const drawn = els.map((el) => ({ el, ops: opsFor(el, ctx) }));
  const fonts = o.fonts && o.fonts !== 'none' ? await fontCss(drawn.flatMap((d) => d.ops), o.fonts) : '';
  const background = o.background === false ? '' : sheet(o.paper ?? scene.settings.paper, theme, view);
  const body = drawn.map(({ el, ops }) => placeSvg(el, lang, opsToSvg(ops, scene.files))).join('');
  return (
    `<svg${attrs({
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: `${view.x} ${view.y} ${view.width} ${view.height}`,
      width: view.width,
      height: view.height,
      'text-rendering': 'geometricPrecision',
      role: 'img',
    })}><title>${escapeXml(scene.title)}</title>` +
    (fonts && `<style>${fonts}</style>`) +
    `${background}${body}</svg>`
  );
}

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

/** Gives the drawn primitives of an element its rotation, opacity and link. */
export function placeSvg(el: El, lang: Lang, body: string): string {
  const angle = drawAngle(el, lang);
  const group = attrs({
    opacity: el.opacity < 100 ? el.opacity / 100 : undefined,
    transform: angle ? `rotate(${round((angle * 180) / Math.PI)} ${round(el.x + el.w / 2)} ${round(el.y + el.h / 2)})` : undefined,
  });
  const out = group ? `<g${group}>${body}</g>` : body;
  if (!el.link || !SAFE_LINK.test(el.link)) return out;
  return `<a${attrs({ href: el.link, target: '_blank', rel: 'noopener noreferrer' })}>${out}</a>`;
}

/** Paper colour and its marks as a repeating pattern, aligned with the board's own coordinates. */
function sheet(paper: Paper, theme: Theme, view: { x: number; y: number; width: number; height: number }): string {
  const color = `<rect${attrs({ ...view, fill: paperColor(theme) })}/>`;
  if (paper === 'plain') return color;
  const faint = dotColor(theme);
  const row = (y: number, w: number, sw: number, stroke = faint, opacity?: number) =>
    `<path${attrs({ d: `M0 ${y} H${w}`, stroke, 'stroke-width': sw, opacity })}/>`;
  /** One tile of the sheet; `shift` moves it so that no line is cut by the edge of the tile. */
  const pattern = (w: number, h: number, marks: string, shift?: string) =>
    `<defs><pattern${attrs({ id: `fd-${paper}`, width: w, height: h, patternUnits: 'userSpaceOnUse', patternTransform: shift })}>${marks}</pattern></defs>`;
  const tile = (): string => {
    if (paper === 'dots') return pattern(DOT_PITCH, DOT_PITCH, `<circle${attrs({ cx: DOT_AT, cy: DOT_AT, r: DOT_R, fill: faint })}/>`);
    if (paper === 'grid') {
      const size = DOT_PITCH * GRID_MAJOR;
      const half = DOT_PITCH / 2;
      const lines = Array.from({ length: GRID_MAJOR }, (_, i) => {
        const at = i * DOT_PITCH + half;
        return `<path${attrs({ d: `M0 ${at} H${size} M${at} 0 V${size}`, stroke: faint, 'stroke-width': i ? 1 : 1.6 })}/>`;
      });
      return pattern(size, size, lines.join(''), `translate(${-half} ${-half})`);
    }
    if (paper === 'lines') return pattern(LINE_PITCH, LINE_PITCH, row(LINE_PITCH / 2, LINE_PITCH, 1.3), `translate(0 ${-LINE_PITCH / 2})`);
    const guides = SCRIPT_GUIDES.map((y) => row(y + 12, SCRIPT_ROW, 1)).join('');
    const base = baseline(theme);
    return pattern(SCRIPT_ROW, SCRIPT_ROW, guides + row(SCRIPT_BASE + 12, SCRIPT_ROW, 1.7, base.color, base.alpha), 'translate(0 -12)');
  };
  return `${color}${tile()}<rect${attrs({ ...view, fill: `url(#fd-${paper})` })}/>`;
}
