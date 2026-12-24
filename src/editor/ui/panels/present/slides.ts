import type { Box, Camera, FrameEl, Lang } from '@/engine/types';
import { cameraFor, type Size } from '../shared/camera';
import { lineOf } from '../shared/texts';

export interface Slide {
  id: string;
  title: string;
  box: Box;
}

/** Frames are the slides. Without any, the whole board is the only one. */
export function slidesOf(frames: readonly FrameEl[], content: Box | null, lang: Lang): Slide[] {
  if (frames.length) return frames.map((f) => ({ id: f.id, title: lineOf(f.title, lang), box: { x: f.x, y: f.y, w: f.w, h: f.h } }));
  return content ? [{ id: 'board', title: '', box: content }] : [];
}

const EDGE = 0.03;

/** A slide as large as the screen allows, with a little air around it. */
export const cameraOfSlide = (slide: Slide, view: Size): Camera => cameraFor(slide.box, view, { inset: Math.min(28, Math.min(view.w, view.h) * EDGE) });

/** False while the camera is flying, or after the presenter has zoomed in on something. */
export function restsOn(camera: Camera, target: Camera): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) * target.z < 1;
  return Math.abs(camera.z / target.z - 1) < 0.002 && near(camera.x, target.x) && near(camera.y, target.y);
}

export type Turn = 'next' | 'back' | 'first' | 'last';

/** What a key means for the slides. The arrows follow the reading direction of the board. */
export function turnOf(e: { key: string; shiftKey: boolean }, lang: Lang): Turn | null {
  switch (e.key) {
    case 'PageDown':
      return 'next';
    case 'PageUp':
    case 'Backspace':
      return 'back';
    case ' ':
      return e.shiftKey ? 'back' : 'next';
    case 'ArrowLeft':
      return lang === 'ar' ? 'next' : 'back';
    case 'ArrowRight':
      return lang === 'ar' ? 'back' : 'next';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
}

/** Position after a turn; the ends hold. */
export function turnTo(turn: Turn, at: number, count: number): number {
  const wanted = { next: at + 1, back: at - 1, first: 0, last: count - 1 }[turn];
  return Math.min(count - 1, Math.max(0, wanted));
}

const isTurn = (cue: string): cue is Turn => cue === 'next' || cue === 'back' || cue === 'first' || cue === 'last';

/** The same for what an AI app asks for: a turn, or the id of a slide. Null for a slide that is not there, or not yet. */
export function turnBy(cue: string, at: number, slides: readonly Slide[]): number | null {
  if (isTurn(cue)) return turnTo(cue, at, slides.length);
  const index = slides.findIndex((slide) => slide.id === cue);
  return index < 0 ? null : index;
}

/** A horizontal swipe: the next slide comes in from the side where reading ends. */
export const swipeTurn = (dx: number, lang: Lang): Turn => (dx > 0 === (lang === 'ar') ? 'next' : 'back');
