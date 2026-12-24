import { INK, LINE_KIND } from '@/engine/theme';
import type { El, StatusKey, Style } from '@/engine/types';
import { getEl, type Brush, type Editor } from '../store';
import { fitted } from './sizing';

/** Changing how the selection looks. */

const STYLE: (keyof Style)[] = ['stroke', 'fill', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity'];

const has = <T extends object, K extends keyof T>(o: T, k: K): o is T & Required<Pick<T, K>> => o[k] !== undefined;

/** The part of a brush change that means something for this element. */
function changeFor(el: El, p: Partial<Brush>): Partial<El> {
  const out: Record<string, unknown> = {};
  for (const k of STYLE) if (has(p, k)) out[k] = p[k];
  switch (el.type) {
    case 'pen':
      if (has(p, 'penColor')) out.stroke = p.penColor;
      if (has(p, 'penWidth')) out.strokeWidth = p.penWidth;
      if (has(p, 'penMode')) out.mode = p.penMode;
      break;
    case 'line':
      if (has(p, 'lineKind')) {
        // The meaning of a line is its colour, dashes and heads together.
        const kind = LINE_KIND[p.lineKind];
        Object.assign(out, { kind: p.lineKind, stroke: INK, strokeStyle: 'solid', startHead: kind.start, endHead: kind.end });
      }
      if (has(p, 'routing')) out.routing = p.routing;
      if (has(p, 'startHead')) out.startHead = p.startHead;
      if (has(p, 'endHead')) out.endHead = p.endHead;
      if (has(p, 'fontSize')) out.fontSize = p.fontSize;
      break;
    case 'shape':
      if (has(p, 'shape')) out.kind = p.shape;
    // falls through
    case 'note':
    case 'text':
      if (has(p, 'align')) out.align = p.align;
    // falls through
    case 'table':
      if (has(p, 'font')) out.font = p.font;
      if (has(p, 'fontSize')) out.fontSize = p.fontSize;
      break;
    case 'frame':
    case 'image':
    case 'legend':
    case 'timeline':
      break;
  }
  return out as Partial<El>;
}

const RESIZES: (keyof Brush)[] = ['font', 'fontSize', 'shape'];

/** Styles the selection, or the brush for the next elements when nothing is selected. */
export function setStyle(editor: Editor, patch: Partial<Brush>, ids = editor.getState().selection) {
  const s = editor.getState();
  if (!ids.length) return s.setBrush(patch);
  const list = ids.flatMap((id) => getEl(s, id) ?? []).filter((el) => !el.locked);
  const refit = RESIZES.some((k) => has(patch, k));
  s.patch(list.map((el) => el.id), (el) => {
    const change = changeFor(el, patch);
    const keys = Object.keys(change) as (keyof El)[];
    if (keys.every((k) => change[k] === el[k])) return null;
    const next = { ...el, ...change } as El;
    return refit ? fitted(next, s.viewLang) : next;
  });
}

/** Marks boxes and notes with a status; null takes it away. */
export function setStatus(editor: Editor, status: StatusKey | null) {
  const s = editor.getState();
  s.patch(s.selection, (el) => ((el.type === 'shape' || el.type === 'note') && !el.locked && el.status !== status ? { status } : null));
}
