import { create } from 'zustand';
import { boundsOf, center } from '@/engine/geometry';
import type { Pt } from '@/engine/types';
import { getEl, isMirrored, type Editor, type EditorState } from '../../store';
import { glide } from '../panels/shared/camera';

/** Going along with somebody else on the board, for example a class with its teacher. */

export const useFollowing = create<{ id: string | null }>()(() => ({ id: null }));

/** Far away nobody can see what a pointer points at, so going to it also comes closer. */
const CLOSE = 0.5;
/** Share of the screen, at every edge, that a pointer may not enter without the board moving along. */
const MARGIN = 0.2;

/** Where somebody works now: at their pointer, otherwise at what they have selected. null: they show neither. */
export function placeOf(s: EditorState, id: string): Pt | null {
  const peer = s.peers.find((p) => p.id === id);
  if (!peer) return null;
  if (peer.cursor) return isMirrored(s) ? { x: -peer.cursor.x, y: peer.cursor.y } : peer.cursor;
  const box = boundsOf(peer.selection.flatMap((e) => getEl(s, e) ?? []), (e) => getEl(s, e));
  return box && center(box);
}

function inView({ camera: c, viewport: v }: EditorState, p: Pt): boolean {
  const [x, y] = [((p.x - c.x) * c.z) / v.w, ((p.y - c.y) * c.z) / v.h];
  return x > MARGIN && y > MARGIN && x < 1 - MARGIN && y < 1 - MARGIN;
}

let leave: (() => void) | null = null;

export function unfollow() {
  leave?.();
  leave = null;
  if (useFollowing.getState().id) useFollowing.setState({ id: null });
}

/**
 * Brings a person's place to the middle and goes along with them, until the
 * reader moves the board or starts to work on it. Small movements in the middle of the screen leave it
 * still. Returns false when there is no place to go to yet.
 */
export function follow(editor: Editor, id: string): boolean {
  unfollow();
  /** The camera is moving because of us, not because of the reader. */
  let flying = false;
  let halt = () => {};
  const go = (p: Pt, z: number) => {
    const { viewport: v } = editor.getState();
    // Our own next flight does not count as somebody else's.
    halt();
    flying = true;
    halt = glide(editor, { x: p.x - v.w / 2 / z, y: p.y - v.h / 2 / z, z }, { done: () => (flying = false), lost: unfollow });
  };

  const stop = editor.subscribe((s, old) => {
    // The board has turned round, and the place with it.
    const turned = s.viewLang !== old.viewLang;
    if (s.camera !== old.camera && !flying && !turned) return unfollow();
    if (s.peers === old.peers && !turned) return;
    if (!s.peers.some((p) => p.id === id)) return unfollow();
    const place = placeOf(s, id);
    if (place && !inView(s, place)) go(place, s.camera.z);
  });
  /** Whoever starts to draw or to drag stays here: a flight would pull the stroke along. */
  const press = (e: Event) => {
    if (editor.getState().mode === 'edit' && e.target instanceof Element && e.target.closest('[role="application"]')) unfollow();
  };
  globalThis.addEventListener?.('pointerdown', press, true);
  leave = () => {
    globalThis.removeEventListener?.('pointerdown', press, true);
    stop();
    halt();
  };
  useFollowing.setState({ id });

  const s = editor.getState();
  const place = placeOf(s, id);
  if (place) go(place, Math.max(s.camera.z, CLOSE));
  return !!place;
}
