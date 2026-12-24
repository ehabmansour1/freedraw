import { useEffect, useRef, type RefObject } from 'react';
import type { Editor } from '@/editor/store';
import type { Pt } from '@/engine/types';

export interface StageCalls {
  /** A press without movement. */
  tap(pointer: string): void;
  swipe(dx: number): void;
  /** True when dragging moves the board instead of turning the slide. */
  pans(): boolean;
  /** Where the mouse rests on the slide, or null when it has left. */
  point(at: Pt | null): void;
}

const TAP = 8;
const SWIPE = 50;
/** How fast Ctrl and the wheel, or a pinch on a touchpad, changes the zoom. */
const WHEEL = 0.0022;

/** Pointer, touch and wheel on the slide itself: turn, look closer, move around. */
export function useStage(ref: RefObject<HTMLElement | null>, editor: Editor, calls: StageCalls) {
  const latest = useRef(calls);
  useEffect(() => {
    latest.current = calls;
  });

  useEffect(() => {
    const stage = ref.current!;
    const down = new Map<number, Pt>();
    let from: Pt | null = null;
    let moved = false;

    const local = (e: MouseEvent): Pt => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pan = (dx: number, dy: number) => {
      const { camera: c, setCamera } = editor.getState();
      setCamera({ ...c, x: c.x - dx / c.z, y: c.y - dy / c.z });
    };
    /** Middle of the fingers and how far they are apart. */
    const span = () => {
      const [a, b] = [...down.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    };

    const onDown = (e: PointerEvent) => {
      if (e.button) return;
      stage.setPointerCapture(e.pointerId);
      down.set(e.pointerId, local(e));
      moved = down.size > 1;
      from = moved ? null : local(e);
    };
    const onMove = (e: PointerEvent) => {
      const before = down.get(e.pointerId);
      if (!before) {
        if (e.pointerType !== 'touch') latest.current.point(local(e));
        return;
      }
      const p = local(e);
      if (down.size === 2) {
        const was = span();
        down.set(e.pointerId, p);
        const is = span();
        pan(is.x - was.x, is.y - was.y);
        if (was.d > 0) editor.getState().zoomAt(is.d / was.d, is);
        return;
      }
      down.set(e.pointerId, p);
      if (from && Math.hypot(p.x - from.x, p.y - from.y) > TAP) moved = true;
      if (moved && latest.current.pans()) {
        pan(p.x - before.x, p.y - before.y);
        from = null;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!down.delete(e.pointerId) || e.type === 'pointercancel' || !from) return;
      const p = local(e);
      const [dx, dy] = [p.x - from.x, p.y - from.y];
      from = null;
      if (!moved) latest.current.tap(e.pointerType);
      else if (Math.abs(dx) > SWIPE && Math.abs(dx) > 2 * Math.abs(dy)) latest.current.swipe(dx);
    };
    const onLeave = () => latest.current.point(null);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) editor.getState().zoomAt(Math.exp(-e.deltaY * WHEEL), local(e));
      else pan(-(e.shiftKey ? e.deltaY : e.deltaX), e.shiftKey ? 0 : -e.deltaY);
    };

    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    stage.addEventListener('pointerleave', onLeave);
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('wheel', onWheel);
    };
  }, [ref, editor]);
}
