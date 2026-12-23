import { textsOf } from '../shared/texts';
import type { El } from '@/engine/types';

/** Plans the replay of a board: what is drawn when, and for how long. */

export interface Step {
  el: El;
  /** Milliseconds from the beginning. */
  from: number;
  ms: number;
}

export interface Timeline {
  steps: Step[];
  total: number;
}

/** A short lift of the pen between two elements. */
const LIFT = 70;
/** Large boards are drawn faster, so that nobody waits longer than this. */
const LONGEST = 60_000;

const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));

/** The oldest first. What was made in one go is drawn from bottom to top. */
export const inDrawingOrder = (els: El[]): El[] =>
  [...els].sort((a, b) => a.updated - b.updated || (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1));

function strokeLength(pts: number[]): number {
  let sum = 0;
  for (let i = 3; i + 1 < pts.length; i += 3) sum += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2]);
  return sum;
}

/** Time a quick hand would like to have for it. */
export function drawingTime(el: El): number {
  if (el.type === 'pen') return between(300, strokeLength(el.pts) * 2, 1800);
  if (el.type === 'image') return 450;
  if (el.type === 'line') return el.label.ar || el.label.en ? 750 : 500;
  // Only one language is on screen, so count about half of the letters.
  const letters = textsOf(el).reduce((n, bit) => n + bit.text.length, 0) / 2;
  return el.type === 'text' ? between(300, letters * 45, 2200) : between(500, 480 + letters * 22, 2600);
}

export function timelineOf(els: El[]): Timeline {
  const drawn = inDrawingOrder(els.filter((e) => !e.deleted));
  const steps: Step[] = [];
  let at = 0;
  for (const el of drawn) {
    const ms = drawingTime(el);
    steps.push({ el, from: at, ms });
    at += ms + LIFT;
  }
  const last = steps.at(-1);
  const total = last ? last.from + last.ms : 0;
  const faster = Math.min(1, LONGEST / (total || 1));
  if (faster === 1) return { steps, total };
  return { steps: steps.map((s) => ({ ...s, from: s.from * faster, ms: s.ms * faster })), total: LONGEST };
}

/** Number of finished elements at `time`, and how much of the next one is drawn, 0..1. */
export function progressAt({ steps }: Timeline, time: number): { done: number; part: number } {
  let low = 0;
  let high = steps.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (steps[mid].from + steps[mid].ms <= time) low = mid + 1;
    else high = mid;
  }
  const next = steps.at(low);
  return { done: low, part: next && time > next.from ? (time - next.from) / next.ms : 0 };
}
