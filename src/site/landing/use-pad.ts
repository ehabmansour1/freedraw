'use client';

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { recognize } from '@/engine/simplify';
import type { El, Pt } from '@/engine/types';
import { cleanEl, inkEl, onTop, rubbed, type Nib } from './ink';

const HOLD_MS = 500;
const HOLD_PX = 4;
/** Reach of the eraser and allowed error of a stroke, in CSS pixels. */
const RUB = 9;
const ERROR = 0.4;

export interface PadOptions {
  svg: RefObject<SVGSVGElement | null>;
  /** What is on the paper before anybody draws. Another list starts the paper over. */
  first: El[];
  nib: Nib | 'eraser';
  /** Resting the pen turns the stroke into the clean shape. */
  hold?: boolean;
  /** Whether a finger draws. Otherwise it scrolls the page. */
  touch: boolean;
}

interface Paper {
  first: El[];
  els: El[];
  past: El[][];
}

interface Stroke {
  pointer: number;
  /** x, y, pressure in the space of the drawing. */
  raw: number[];
  before: El[];
  clean: El | null;
  timer: number;
  rest: Pt;
}

/** A small board without an editor: draw, rub out, undo. */
export function usePad({ svg, first, nib, hold, touch }: PadOptions) {
  const [paper, setPaper] = useState<Paper>({ first, els: first, past: [] });
  const [draft, setDraft] = useState<El | null>(null);
  const stroke = useRef<Stroke | null>(null);
  const frame = useRef(0);
  const now = paper.first === first ? paper : { first, els: first, past: [] };

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      window.clearTimeout(stroke.current?.timer);
    },
    [],
  );

  const scale = () => svg.current!.getScreenCTM()!.a;
  const toWorld = (e: { clientX: number; clientY: number }): Pt => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };
  const add = (s: Stroke, e: PointerEvent) => {
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [e.nativeEvent]) {
      const p = toWorld(one);
      s.raw.push(p.x, p.y, one.pointerType === 'mouse' ? 0.5 : one.pressure || 0.5);
    }
  };
  const drawLater = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const s = stroke.current;
      if (s && nib !== 'eraser') setDraft(s.clean ?? inkEl(s.raw, nib, ERROR / scale()));
    });
  };
  const rub = (e: PointerEvent) => {
    const at = toWorld(e);
    const reach = RUB / scale();
    setPaper((p) => ({ ...p, els: rubbed(p.els, at, reach) }));
  };
  const watch = (s: Stroke, e: PointerEvent) => {
    if (Math.hypot(e.clientX - s.rest.x, e.clientY - s.rest.y) < HOLD_PX) return;
    s.rest = { x: e.clientX, y: e.clientY };
    window.clearTimeout(s.timer);
    if (!hold || nib === 'eraser') return;
    s.timer = window.setTimeout(() => {
      const found = recognize(inkPoints(s.raw, nib, ERROR / scale()));
      if (!found) return;
      s.clean = cleanEl(found, nib);
      drawLater();
    }, HOLD_MS);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (stroke.current || e.button !== 0 || (e.pointerType === 'touch' && !touch)) return;
    // Buttons and links on the paper stay buttons and links.
    if ((e.target as Element).closest('a, button, label, input')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const s: Stroke = { pointer: e.pointerId, raw: [], before: now.els, clean: null, timer: 0, rest: { x: -1e6, y: -1e6 } };
    stroke.current = s;
    if (now !== paper) setPaper(now);
    if (nib === 'eraser') return rub(e);
    add(s, e);
    watch(s, e);
    drawLater();
  };
  const onPointerMove = (e: PointerEvent) => {
    const s = stroke.current;
    if (s?.pointer !== e.pointerId) return;
    if (nib === 'eraser') return rub(e);
    if (s.clean) return;
    add(s, e);
    watch(s, e);
    drawLater();
  };
  const finish = (e: PointerEvent, keep: boolean) => {
    const s = stroke.current;
    if (s?.pointer !== e.pointerId) return;
    window.clearTimeout(s.timer);
    cancelAnimationFrame(frame.current);
    stroke.current = null;
    setDraft(null);
    if (nib === 'eraser') {
      return setPaper((p) => (p.els === s.before ? p : { ...p, past: [...p.past, s.before] }));
    }
    if (!keep) return;
    const ink = onTop(s.before, inkEl(s.raw, nib, ERROR / scale()));
    const inked = [...s.before, ink];
    // Two steps, as in the editor: the first undo brings the ink back.
    if (s.clean) setPaper((p) => ({ ...p, els: [...s.before, { ...s.clean!, z: ink.z }], past: [...p.past, s.before, inked] }));
    else setPaper((p) => ({ ...p, els: inked, past: [...p.past, s.before] }));
  };

  return {
    els: draft ? [...now.els, draft] : now.els,
    /** Whether the visitor changed anything. */
    touched: now.past.length > 0,
    undo: () => setPaper({ ...now, els: now.past.at(-1) ?? now.els, past: now.past.slice(0, -1) }),
    clear: () => setPaper({ ...now, els: now.first, past: [...now.past, now.els] }),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent) => finish(e, true),
      onPointerCancel: (e: PointerEvent) => finish(e, false),
    },
  };
}

/** The points of a stroke as they would be stored, but still in the space of the drawing. */
function inkPoints(raw: number[], nib: Nib, tolerance: number): number[] {
  const { x, y, pts } = inkEl(raw, nib, tolerance);
  return pts.map((v, i) => (i % 3 === 0 ? v + x : i % 3 === 1 ? v + y : v));
}
