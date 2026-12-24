import { growBox, outline } from '@/engine/geometry';
import { opsFor } from '@/engine/render';
import { fontCss } from '@/engine/render/fonts';
import { opsToSvg, placeSvg, sceneToSvg } from '@/engine/svg';
import { loadFonts } from '@/engine/text';
import type { Box, El, FileData, Lang, Op, Scene } from '@/engine/types';
import { toBase64, utf8 } from './binary';
import type { ExportOptions } from './options';
import { mirrorBox, subset, titleIn, viewOf } from './view';
import { VIEWER_SCRIPT, viewerControls, viewerCss } from './viewer';

/**
 * The board as one page that needs nothing else: no network, no account, no
 * app. Both languages are drawn in advance, so the script only shows, moves and
 * zooms.
 *
 * Boards come from strangers, so the page is built to stay harmless. All text
 * is escaped by the SVG writer, data sits in JSON blocks without a single "<",
 * and the policy at the top allows one script only, by its fingerprint.
 */

const LANGS: Lang[] = ['ar', 'en'];
const SHEET_MARGIN = 20_000;
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITY[c]);
const num = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const jsonBlock = (id: string, v: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(v).replaceAll('<', '\\u003c')}</script>`;

/** Contents of an SVG document of our own, without the root element and its title. */
const inside = (svg: string) => svg.slice(svg.indexOf('</title>') + '</title>'.length, svg.lastIndexOf('</svg>'));

async function sheet(scene: Scene, o: ExportOptions, box: Box): Promise<string> {
  const paper = o.paper === undefined ? scene.settings.paper : o.paper;
  const empty = { ...scene, elements: [], files: {} };
  return inside(await sceneToSvg(empty, { lang: o.lang, theme: o.theme, paper: paper ?? 'plain', box: growBox(box, SHEET_MARGIN) }));
}

/** Pictures are written once and shown in both languages; the board in the page also points at them. */
function pictures(files: Record<string, FileData>) {
  const ids = new Map<string, string>();
  const defs = Object.values(files).filter((f) => PICTURE.test(f.dataUrl)).map((f, i) => {
    ids.set(f.id, `picture-${i}`);
    return `<image id="picture-${i}" width="1" height="1" preserveAspectRatio="none" href="${f.dataUrl}"/>`;
  });
  const shared = Object.fromEntries(Object.entries(files).map(([id, f]) => [id, { ...f, dataUrl: ids.has(f.id) ? `#${ids.get(f.id)}` : '' }]));
  return { ids, defs: defs.join(''), files: shared };
}

/** Numbers of the elements that lines are attached to, and for every line those at its ends. */
function connections(els: El[]) {
  const at = new Map(els.flatMap((el, i) => (el.type === 'line' ? [] : [[el.id, i] as const])));
  const lines = new Map<string, number[]>();
  for (const el of els) {
    if (el.type !== 'line') continue;
    const ends = [el.start, el.end].flatMap((b) => (b && at.has(b.id) ? [at.get(b.id)!] : []));
    if (ends.length) lines.set(el.id, ends);
  }
  return { lines, nodes: new Set([...lines.values()].flat()) };
}

/** Where the pointer rests on an element: everywhere inside, though most shapes are empty there. A frame counts at its edge only, as in the editor. */
function touchArea(el: El): string {
  const d = outline({ ...el, angle: 0 }).map((p, i) => `${i ? 'L' : 'M'}${num(p.x)} ${num(p.y)}`).join('');
  return `<path d="${d}Z" fill="none" stroke-width="12" pointer-events="${el.type === 'frame' ? 'stroke' : 'all'}"/>`;
}

export interface PageParts {
  /** Font rules and the style of the controls. */
  css: string;
  /** What goes inside the svg element: pictures, paper, and the drawing in both languages. */
  drawing: string;
  viewBox: string;
  /** For the script, see viewer.ts. */
  view: { lang: Lang; box: Record<Lang, Box>; title: Record<Lang, string>; look?: Record<Lang, Box> };
}

/** Everything the page is made of. `site`: where the fonts are, for a page that may fetch them instead of carrying them. */
export async function pageParts(scene: Scene, o: ExportOptions, site?: string): Promise<{ parts: PageParts; part: Scene }> {
  const whole = subset(scene, o.ids);
  await loadFonts();
  const { ids, defs, files } = pictures(whole.files);
  const part = { ...whole, files };
  const views = LANGS.map((lang) => viewOf(whole, { ...o, lang, box: o.box && (lang === o.lang ? o.box : mirrorBox(o.box)) }));
  const ops: Op[] = [];
  const { lines, nodes } = connections(part.elements);
  const drawings = views.map(({ lang, els, ctx }) => {
    const draw = (el: El, under: string) => {
      const list = opsFor(el, ctx);
      const picture = el.type === 'image' && ids.get(el.fileId);
      if (picture) return placeSvg(el, lang, `${under}<use href="#${picture}" transform="translate(${num(el.x)} ${num(el.y)}) scale(${num(el.w)} ${num(el.h)})"/>`);
      ops.push(...list);
      // Its own prefix: a clip path inside the hidden drawing would not clip anything in the visible one.
      return placeSvg(el, lang, under + opsToSvg(list, {}, lang));
    };
    // The same numbers in both languages, so the script needs to know nothing about the board.
    const body = els.map((el, i) => {
      const ends = lines.get(el.id);
      if (ends) return `<g data-ends="${ends.join(' ')}">${draw(el, '')}</g>`;
      return nodes.has(i) ? `<g data-node="${i}">${draw(el, touchArea(el))}</g>` : draw(el, '');
    });
    return `<g id="draw-${lang}" lang="${lang}"${lang === o.lang ? '' : ' data-off'}>${body.join('')}</g>`;
  });

  const box = Object.fromEntries(views.map((v) => [v.lang, v.box])) as Record<Lang, Box>;
  const title = { ar: titleIn(part, 'ar'), en: titleIn(part, 'en') };
  const own = box[o.lang];
  const [fonts, back] = await Promise.all([site === undefined ? fontCss(ops, 'embed') : fontCss(ops, 'link', site), sheet(whole, o, own)]);
  return {
    part,
    parts: {
      css: fonts + viewerCss(o.theme, own.w >= own.h),
      drawing: `<defs>${defs}</defs>${back}\n${drawings.join('\n')}\n`,
      viewBox: [own.x, own.y, own.w, own.h].map(num).join(' '),
      view: { lang: o.lang, box, title },
    },
  };
}

export async function exportHtml(scene: Scene, o: ExportOptions): Promise<Blob> {
  const { part, parts: { css, drawing, viewBox, view } } = await pageParts(scene, o);
  const { title } = view;
  const fingerprint = toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(VIEWER_SCRIPT))));
  const policy = `default-src 'none'; script-src 'sha256-${fingerprint}'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'`;

  return new Blob([
    `<!DOCTYPE html>
<html lang="${o.lang}" dir="${o.lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="generator" content="freedraw">
<title>${escapeHtml(title[o.lang])}</title>
<style>${css}</style>
</head>
<body>
<svg id="board" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${escapeHtml(title[o.lang])}" text-rendering="geometricPrecision" viewBox="${viewBox}">
${drawing}</svg>
${viewerControls(o.lang)}
${jsonBlock('view', view)}
${jsonBlock('freedraw', part)}
<script>${VIEWER_SCRIPT}</script>
</body>
</html>
`,
  ], { type: 'text/html' });
}

/** The board inside an exported page, or null when there is none. The page's own scripts do not run. */
export function boardInHtml(html: string): unknown {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const raw = doc.getElementById('freedraw')?.textContent;
  if (!raw) return null;
  const scene = JSON.parse(raw) as { files?: Record<string, { dataUrl?: string }> };
  for (const f of Object.values(scene.files ?? {})) {
    if (f?.dataUrl?.startsWith('#')) f.dataUrl = doc.getElementById(f.dataUrl.slice(1))?.getAttribute('href') ?? '';
  }
  return scene;
}
