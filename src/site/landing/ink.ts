import { generateKeyBetween } from 'fractional-indexing';
import { hitEl, pointsBox } from '@/engine/geometry';
import { streamline, type Recognized } from '@/engine/simplify';
import { bi, DEFAULT_STYLE } from '@/engine/theme';
import type { Base, Box, El, Lang, LineEl, PenEl, PenMode, Pt, Scene, ShapeEl } from '@/engine/types';

/** What the visitor of the home page draws: real elements of the engine, so a board can take them over. */

export interface Nib {
  mode: PenMode;
  color: string;
  width: number;
}

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

const base = (box: Box): Base => ({
  ...DEFAULT_STYLE, ...box, id: newId(), angle: 0, seed: (Math.random() * 2 ** 31) | 0, groups: [], frame: null, locked: false, link: null,
  z: '', version: 1, nonce: 0, updated: 0, deleted: false,
});

/** Points are x, y, pressure of the whole stroke in the space of the drawing. */
export function inkEl(raw: number[], nib: Nib, tolerance = 0.4): PenEl {
  const pts = streamline(raw, tolerance, nib.width);
  const at: Pt[] = [];
  for (let i = 0; i < pts.length; i += 3) at.push({ x: pts[i], y: pts[i + 1] });
  const box = pointsBox(at);
  return {
    ...base(box), type: 'pen', mode: nib.mode, stroke: nib.color, strokeWidth: nib.width,
    pts: pts.map((v, i) => (i % 3 === 0 ? v - box.x : i % 3 === 1 ? v - box.y : v)),
  };
}

/** The clean shape, line or arrow that a stroke stands for. */
export function cleanEl(found: Recognized, nib: Nib): ShapeEl | LineEl {
  const look = { stroke: nib.color, strokeWidth: Math.max(1.8, nib.width * 0.5) };
  if (found.kind === 'shape') {
    return {
      ...base(found.box), ...look, type: 'shape', kind: found.shape, angle: found.angle, title: bi(), body: bi(), font: 'hand', fontSize: 22,
      align: 'center', status: null, badge: null,
    };
  }
  const { a, b } = found;
  const box = pointsBox([a, b]);
  const arrow = found.kind === 'arrow';
  return {
    ...base(box), ...look, type: 'line', pts: [a.x - box.x, a.y - box.y, b.x - box.x, b.y - box.y], kind: arrow ? 'flow' : 'plain', routing: 'straight',
    bend: 0, startHead: 'none', endHead: arrow ? 'arrow' : 'none', start: null, end: null, label: bi(), labelAt: 0.5, fontSize: 16,
  };
}

/** Puts an element on top of the others. */
export const onTop = <T extends El>(els: readonly El[], el: T): T => ({ ...el, z: generateKeyBetween(els.at(-1)?.z || null, null) });

/** What is left after the eraser has touched one place. The same list when it touched nothing. */
export function rubbed(els: El[], at: Pt, reach: number): El[] {
  const byId = new Map(els.map((e) => [e.id, e]));
  const left = els.filter((e) => !hitEl(e, at, reach, (id) => byId.get(id)));
  return left.length === els.length ? els : left;
}

/** The drawing as a board of its own, in the language it was seen in. */
export const sceneOfPage = (els: El[], lang: Lang, title: string): Scene => ({
  format: 'freedraw', v: 1, title, settings: { baseLang: lang, paper: 'dots', statusNames: {} }, elements: els, files: {},
});
