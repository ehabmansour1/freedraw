import { rowHeights } from '@/engine/render';
import { columnEdges } from '@/engine/render/layout';
import type { Lang, Pt, TableEl } from '@/engine/types';
import type { Surface } from '../../pointer/surface';
import type { Drag } from './drag';

/** The rules between columns and rows of a table can be dragged. */

export interface Rule {
  axis: 'x' | 'y';
  /** Column or row whose size changes. */
  i: number;
}

const REACH = 5;
const LEAST = { col: 36, row: 24 };

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

/** The inner rule under a point. The outer edges belong to the size handles. */
export function ruleAt(el: TableEl, p: Pt, lang: Lang, px: (v: number) => number, coarse: boolean): Rule | null {
  if (el.locked || p.x < el.x || p.x > el.x + el.w || p.y < el.y || p.y > el.y + el.h) return null;
  const reach = px(coarse ? REACH * 2.4 : REACH);
  const xs = columnEdges(el, lang);
  // The rule at the end side of a column changes that column.
  const col = xs.slice(0, -1).findIndex((x, i) => Math.abs(p.x - (lang === 'ar' ? x : x + el.cols[i])) <= reach);
  if (col >= 0) return { axis: 'x', i: col };
  let y = el.y;
  const row = el.rows.slice(0, -1).findIndex((h) => Math.abs(p.y - (y += h)) <= reach);
  return row >= 0 ? { axis: 'y', i: row } : null;
}

export function startRule(surface: Surface, el: TableEl, rule: Rule, from: Pt): Drag {
  const { editor } = surface;
  const lang = editor.getState().viewLang;
  return {
    move(e) {
      const next = { ...el };
      if (rule.axis === 'x') {
        const by = (e.at.x - from.x) * (lang === 'ar' ? -1 : 1);
        next.cols = el.cols.map((w, i) => (i === rule.i ? Math.max(LEAST.col, w + by) : w));
        next.w = sum(next.cols);
        // The side where reading starts stays in place.
        if (lang === 'ar') next.x = el.x + el.w - next.w;
      } else next.rows = el.rows.map((h, i) => (i === rule.i ? Math.max(LEAST.row, h + e.at.y - from.y) : h));
      const [ar, en] = [rowHeights(next, 'ar'), rowHeights(next, 'en')];
      next.rows = ar.map((h, i) => Math.max(h, en[i]));
      next.h = sum(next.rows);
      editor.getState().put([next]);
      surface.redraw();
    },
    cursor: rule.axis === 'x' ? 'col-resize' : 'row-resize',
  };
}
