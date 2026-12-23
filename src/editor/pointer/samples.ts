import type { Editor } from '../store';
import type { Modifiers, ToolEvent, ToolPoint } from '../tools/types';

/** Turns browser events into the points and events that tools work with. */

export type PointerKind = ToolEvent['pointer'];

export const kindOf = (e: PointerEvent): PointerKind => (e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse');

interface Place {
  clientX: number;
  clientY: number;
}

/** CSS pixels inside the canvas. */
export function local(el: HTMLElement, p: Place) {
  const r = el.getBoundingClientRect();
  return { x: p.clientX - r.left, y: p.clientY - r.top };
}

/** Without a real pressure the engine derives one from the speed, which it recognises by this value. */
const NO_PRESSURE = 0.5;

function point(editor: Editor, box: DOMRect, e: PointerEvent): ToolPoint {
  const { x, y, z } = editor.getState().camera;
  const sx = e.clientX - box.left;
  const sy = e.clientY - box.top;
  // A stylus that lifts off reports 0, which would end every line in a thin tail of its own.
  const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : NO_PRESSURE;
  return { x: x + sx / z, y: y + sy / z, sx, sy, pressure, time: e.timeStamp };
}

const modsOf = (e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Modifiers => ({
  shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey,
});

/**
 * Between two frames a stylus moves several times. Browsers without that
 * information leave the method out or return nothing.
 */
function trailOf(e: PointerEvent): PointerEvent[] {
  const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
  return list.length ? list : [e];
}

export function toolEvent(editor: Editor, el: HTMLElement, e: PointerEvent, clicks: number): ToolEvent {
  const box = el.getBoundingClientRect();
  const at = point(editor, box, e);
  const trail = trailOf(e).map((p) => point(editor, box, p));
  const last = trail[trail.length - 1];
  if (last.sx !== at.sx || last.sy !== at.sy) trail.push(at);
  return { at, trail, pointer: kindOf(e), mods: modsOf(e), clicks };
}

export function predictedPoints(editor: Editor, el: HTMLElement, e: PointerEvent): ToolPoint[] {
  if (e.pointerType !== 'pen' || typeof e.getPredictedEvents !== 'function') return [];
  const box = el.getBoundingClientRect();
  return e.getPredictedEvents().map((p) => point(editor, box, p));
}
