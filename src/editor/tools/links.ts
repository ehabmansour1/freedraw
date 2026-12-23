import { elBox } from '@/engine/geometry';
import { arcPoints } from '@/engine/sketch';
import type { El, Op, Pt, Theme } from '@/engine/types';
import { resolver } from '../actions/units';
import { els, type EditorState } from '../store';
import { accent, circlePath, line, path } from './marks';

/** The small chain next to elements that carry a link. It belongs to the screen, not to the drawing. */

const RADIUS = 9;

const linked = (el: El): el is El & { link: string } => !!el.link;

/** Outside the top corner where reading ends, so that it covers nothing. */
function spot(s: EditorState, el: El, px: (v: number) => number): Pt {
  const b = elBox(el, resolver(s));
  const x = s.viewLang === 'ar' ? b.x - px(RADIUS * 0.4) : b.x + b.w + px(RADIUS * 0.4);
  return { x, y: b.y - px(RADIUS * 0.4) };
}

/** Far away the signs would be larger than what they belong to. */
const readable = (s: EditorState) => s.camera.z > 0.25;

export function linkAt(s: EditorState, p: Pt, px: (v: number) => number, coarse: boolean): string | null {
  if (!readable(s)) return null;
  const reach = px(coarse ? RADIUS * 2 : RADIUS + 2);
  return els(s).findLast((el) => linked(el) && Math.hypot(spot(s, el, px).x - p.x, spot(s, el, px).y - p.y) <= reach)?.link ?? null;
}

export function linkOps(s: EditorState, theme: Theme, paper: string, px: (v: number) => number): Op[] {
  if (!readable(s)) return [];
  const color = accent(theme);
  return els(s).filter(linked).flatMap((el): Op[] => {
    const c = spot(s, el, px);
    const r = px(2.6);
    const ring = (dx: number, dy: number, from: number) => path(...arcPoints(c.x + dx, c.y + dy, r, r, from, from + Math.PI * 1.5));
    return [
      { t: 'path', d: circlePath(c, px(RADIUS)), fill: paper, stroke: color, sw: px(1.25) },
      line(`${ring(-px(1.9), px(1.9), 0)} ${ring(px(1.9), -px(1.9), Math.PI)}`, color, px(1.4)),
    ];
  });
}

const SAFE = new Set(['http:', 'https:', 'mailto:']);

/** Opens a link in a new tab. Boards come from other people, so only ordinary addresses are followed. */
export function openLink(link: string) {
  if (URL.canParse(link) && SAFE.has(new URL(link).protocol)) window.open(link, '_blank', 'noopener,noreferrer');
}
