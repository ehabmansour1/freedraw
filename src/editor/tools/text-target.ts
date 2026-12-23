import { center, rotate } from '@/engine/geometry';
import { drawAngle, textBlock, type RenderCtx } from '@/engine/render';
import { columnEdges } from '@/engine/render/layout';
import type { El, Pt, TableEl } from '@/engine/types';
import type { EditingTarget } from '../store';

/** Which text of an element is meant by a double click, and which one comes next. */

/** Row and column of a table at a point, or null outside it. */
function cellAt(el: TableEl, at: Pt, lang: RenderCtx['lang']): { row: number; col: number } | null {
  const xs = columnEdges(el, lang);
  const col = xs.findIndex((x, i) => at.x >= x && at.x <= x + el.cols[i]);
  let y = el.y;
  const row = el.rows.findIndex((h) => at.y >= y && at.y <= (y += h));
  return row < 0 || col < 0 ? null : { row, col };
}

/** All texts of an element in the order in which Tab goes through them. */
export function fieldsOf(el: El): EditingTarget[] {
  const { id } = el;
  switch (el.type) {
    case 'shape':
      return [{ id, field: 'title' }, { id, field: 'body' }];
    case 'note':
      return [{ id, field: 'title' }, { id, field: 'body' }, { id, field: 'tag' }];
    case 'text':
      return [{ id, field: 'text' }];
    case 'line':
      return [{ id, field: 'label' }];
    case 'frame':
      return [{ id, field: 'title' }];
    case 'timeline':
      return [{ id, field: 'title' }, ...el.items.flatMap((m): EditingTarget[] => [{ id, field: 'title', item: m.id }, { id, field: 'body', item: m.id }])];
    case 'table':
      return el.rows.flatMap((_, r) => el.cols.map((__, c): EditingTarget => ({ id, field: 'cell', item: `${r},${c}` })));
    case 'pen':
    case 'image':
    case 'legend':
      return [];
  }
}

/** The text nearest to a point, or null when the element has none. */
export function textAt(el: El, at: Pt, ctx: RenderCtx): EditingTarget | null {
  if (el.type === 'table') {
    const cell = cellAt(el, rotate(at, center(el), -el.angle), ctx.lang);
    return { id: el.id, field: 'cell', item: cell ? `${cell.row},${cell.col}` : '0,0' };
  }
  const p = el.type === 'line' ? at : rotate(at, center(el), -drawAngle(el, ctx.lang));
  const fields: EditingTarget[] = el.type === 'shape' && el.badge ? [...fieldsOf(el), { id: el.id, field: 'badge' }] : fieldsOf(el);
  let best: { target: EditingTarget; d: number } | null = null;
  for (const target of fields) {
    const block = textBlock(el, target, ctx);
    if (!block) continue;
    // An empty detail line would lie on top of the heading, so it can only be reached with Tab.
    if (!block.text && target.field !== fields[0].field) continue;
    const { box } = block;
    const dx = Math.max(box.x - p.x, 0, p.x - box.x - box.w);
    const dy = Math.max(box.y - p.y, 0, p.y - box.y - box.h);
    const d = Math.hypot(dx, dy);
    // A badge has to be hit; it is not what a click on the paper of the box means.
    if (target.field === 'badge' && d > 0) continue;
    if (!best || d < best.d || (d === 0 && target.field === 'badge')) best = { target, d };
  }
  return best?.target ?? fields[0] ?? null;
}

/** Fields that hold one short line: Enter ends them. */
export const oneLine = ({ field }: EditingTarget) => field === 'badge' || field === 'tag';
