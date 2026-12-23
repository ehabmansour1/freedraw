import type { Editor } from '../store';
import { local } from './samples';

/** Zooming and scrolling with a wheel, a trackpad, and the trackpad pinch of Safari. */

const LINE = 16;
/** Zoom per pixel of a mouse wheel. */
const NOTCH = 0.0022;
/** A trackpad pinch arrives as a wheel with Ctrl and much smaller steps. */
const PINCH = 0.008;
const PINCH_STEP = 50;

/** Safari's own event for a pinch on a trackpad. */
interface SafariGesture extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

/** `after` runs when the board has moved, so that something being dragged can follow the pointer. */
export function listenWheel(editor: Editor, el: HTMLElement, touching: () => boolean, after: () => void): () => void {
  const listening = () => editor.getState().mode !== 'present';

  const onWheel = (e: WheelEvent) => {
    if (!listening()) return;
    e.preventDefault();
    const s = editor.getState();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? s.viewport.h : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    const { x, y, z } = s.camera;
    if (e.ctrlKey || e.metaKey) s.zoomAt(Math.exp(-dy * (Math.abs(dy) < PINCH_STEP ? PINCH : NOTCH)), local(el, e));
    else if (e.shiftKey) s.setCamera({ x: x + (dy || dx) / z, y, z });
    else s.setCamera({ x: x + dx / z, y: y + dy / z, z });
    after();
  };

  let scale = 1;
  const onStart = (e: Event) => {
    e.preventDefault();
    scale = 1;
  };
  const onChange = (e: Event) => {
    e.preventDefault();
    const g = e as SafariGesture;
    // On a phone the same event comes along with the fingers, which are handled already.
    if (!touching() && listening()) editor.getState().zoomAt(g.scale / scale, local(el, g));
    ({ scale } = g);
    after();
  };

  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('gesturestart', onStart);
  el.addEventListener('gesturechange', onChange);
  return () => {
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('gesturestart', onStart);
    el.removeEventListener('gesturechange', onChange);
  };
}
