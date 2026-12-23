import type { Box, El, Lang, Pt } from '@/engine/types';

/**
 * The order of the slides is where they lie on the board. Moving a slide in the
 * list therefore lays the frames out again: same rows, same gaps, new order.
 */

export interface Slide {
  id: string;
  box: Box;
}

interface Row {
  top: number;
  height: number;
  /** Where reading starts: the right edge in Arabic. */
  start: number;
  /** Space after each slide of the row but the last. */
  gaps: number[];
}

const startOf = (b: Box, lang: Lang) => (lang === 'ar' ? -(b.x + b.w) : b.x);

/** Rows as `frames()` reads them: slides that start in the upper half of the first one stand beside it. */
function rowsOf(slides: readonly Slide[], lang: Lang): Row[] {
  const rows: Slide[][] = [];
  for (const slide of [...slides].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows[rows.length - 1];
    if (row && slide.box.y < row[0].box.y + row[0].box.h / 2) row.push(slide);
    else rows.push([slide]);
  }
  return rows.map((list) => {
    const row = list.sort((a, b) => slides.indexOf(a) - slides.indexOf(b));
    const top = Math.min(...row.map((r) => r.box.y));
    return {
      top,
      height: Math.max(...row.map((r) => r.box.y + r.box.h)) - top,
      start: startOf(row[0].box, lang),
      gaps: row.slice(1).map((r, i) => Math.max(0, startOf(r.box, lang) - startOf(row[i].box, lang) - row[i].box.w)),
    };
  });
}

/** Moves one entry of a list to another place. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.filter((_, i) => i !== from);
  next.splice(to, 0, list[from]);
  return next;
}

/** New corner of every slide that has to move. `slides` are in their present order. */
export function layOut(slides: readonly Slide[], from: number, to: number, lang: Lang): Map<string, Pt> {
  const order = moved(slides, from, to);
  const out = new Map<string, Pt>();
  let next = 0;
  let shift = 0;
  for (const row of rowsOf(slides, lang)) {
    let at = row.start;
    let height = 0;
    for (let i = 0; i <= row.gaps.length; i++) {
      const { id, box } = order[next++];
      const corner = { x: lang === 'ar' ? -(at + box.w) : at, y: row.top + shift };
      if (corner.x !== box.x || corner.y !== box.y) out.set(id, corner);
      at += box.w + (row.gaps[i] ?? 0);
      height = Math.max(height, box.h);
    }
    // A taller slide pushes the rows below it down, a lower one lets them come up.
    shift += height - row.height;
  }
  return out;
}

/** The frames at their new corners, together with everything that lies in them. */
export function carry(els: readonly El[], corners: ReadonlyMap<string, Pt>): El[] {
  const byId = new Map(els.map((e) => [e.id, e]));
  const frameOf = (el: El): El | undefined => {
    const seen = new Set<string>();
    for (let e: El | undefined = el; e && !seen.has(e.id); e = e.frame ? byId.get(e.frame) : undefined) {
      if (corners.has(e.id)) return e;
      seen.add(e.id);
    }
    return undefined;
  };
  return els.flatMap((el) => {
    const frame = frameOf(el);
    const to = frame && corners.get(frame.id);
    return frame && to ? [{ ...el, x: el.x + to.x - frame.x, y: el.y + to.y - frame.y }] : [];
  });
}
