import { resolveLine } from '@/engine/connect';
import { center, elBox } from '@/engine/geometry';
import type { El, LineEl, Op, Pt, Theme } from '@/engine/types';
import { connect, growFrom, isNode, type Side } from '../../actions/connect';
import { makeEl } from '../../actions/make';
import { opsFor } from '@/engine/render';
import type { Surface } from '../../pointer/surface';
import { holdAt, holdOps, type Hold } from '../bind';
import { accent, circlePath, line, path } from '../marks';
import type { Drag } from './drag';

/**
 * The plus signs next to a box. A click adds a connected box on that side;
 * dragging one draws the arrow to another box or to an empty place.
 */

export interface Plus {
  side: Side;
  at: Pt;
}

const AWAY = { fine: 24, coarse: 34 };
const RADIUS = { fine: 9, coarse: 14 };
/** Smaller boxes would disappear between their own plus signs. */
const LEAST = 44;

const size = (coarse: boolean) => (coarse ? 'coarse' : 'fine');

function plusesOf(el: El, px: (v: number) => number, coarse: boolean): Plus[] {
  if (!isNode(el) || el.locked) return [];
  const b = elBox(el);
  if (Math.min(b.w, b.h) < px(LEAST) * 0.7 || Math.max(b.w, b.h) < px(LEAST)) return [];
  const c = center(b);
  const d = px(AWAY[size(coarse)]);
  return [
    { side: 'up', at: { x: c.x, y: b.y - d } },
    { side: 'right', at: { x: b.x + b.w + d, y: c.y } },
    { side: 'down', at: { x: c.x, y: b.y + b.h + d } },
    { side: 'left', at: { x: b.x - d, y: c.y } },
  ];
}

export const plusAt = (el: El, p: Pt, px: (v: number) => number, coarse: boolean): Plus | null =>
  plusesOf(el, px, coarse).find((q) => Math.hypot(q.at.x - p.x, q.at.y - p.y) <= px(RADIUS[size(coarse)] + (coarse ? 6 : 3))) ?? null;

/** The one in reading direction is filled, because that is where a flow continues. */
export function plusOps(el: El, hot: Side | null, theme: Theme, lang: 'ar' | 'en', paper: string, px: (v: number) => number, coarse: boolean): Op[] {
  const color = accent(theme);
  const onward: Side = lang === 'ar' ? 'left' : 'right';
  return plusesOf(el, px, coarse).flatMap(({ side, at }): Op[] => {
    const strong = side === onward || side === hot;
    const r = px(RADIUS[size(coarse)] * (side === hot ? 1.12 : 1));
    const arm = r * 0.5;
    return [
      { t: 'path', d: circlePath(at, r), fill: strong ? color : paper, stroke: color, sw: px(1.25), alpha: strong ? 1 : 0.75 },
      line(`${path({ x: at.x - arm, y: at.y }, { x: at.x + arm, y: at.y })} ${path({ x: at.x, y: at.y - arm }, { x: at.x, y: at.y + arm })}`, strong ? paper : color, px(1.6)),
    ];
  });
}

/** Dragging a plus sign. Nothing is written before it is dropped. */
export function startPlus(surface: Surface, from: El, plus: Plus): Drag {
  const { editor } = surface;
  let hold: Hold | null = null;
  let at = plus.at;
  const preview: LineEl = makeEl(editor, 'line', { x: plus.at.x, y: plus.at.y, w: 0, h: 0 }, { start: { id: from.id, fx: 0.5, fy: 0.5 } });
  return {
    move(e) {
      const found = holdAt(editor.getState(), e.at, surface.px, from.id);
      hold = found && found.el.type !== 'frame' ? found : null;
      ({ at } = e);
      surface.redraw();
    },
    done() {
      if (hold) connect(editor, from.id, hold.el.id);
      else if (Math.hypot(at.x - plus.at.x, at.y - plus.at.y) > surface.px(24)) growFrom(editor, from.id, at);
    },
    ops() {
      const ctx = surface.view();
      const shown: LineEl = { ...preview, pts: [0, 0, at.x - preview.x, at.y - preview.y], end: hold && { id: hold.el.id, fx: 0.5, fy: 0.5 } };
      // Without a visible route there is nothing to show yet.
      if (resolveLine(shown, ctx.resolve).points.length < 2) return [];
      return [...opsFor(shown, ctx), ...holdOps(hold, ctx.theme, surface.px)];
    },
    cursor: 'crosshair',
  };
}
