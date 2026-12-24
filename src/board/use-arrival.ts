import { useEffect, useRef, useState } from 'react';
import { contentBox } from '@/editor/actions';
import { usePanels } from '@/editor/panels';
import { frameAt } from '@/editor/actions/units';
import { els, isMirrored, type Editor } from '@/editor/store';
import { cameraFor, glide } from '@/editor/ui/panels/shared/camera';
import { boxContains, growBox } from '@/engine/geometry';
import type { Box } from '@/engine/types';

/**
 * What the address asked for, as AI apps write it (src/server/mcp/tools/show.ts):
 * `look=x,y,w,h` shows that part of the board, `as=presentation` or `as=video`
 * gets the board ready for it. It counts once: a reload shows the plain board.
 */

const PART = /^-?\d{1,7}(?:,-?\d{1,7}){3}$/;

export function readArrival(search: string): { look: Box | null; as: 'presentation' | 'video' | null; rest: string } {
  const query = new URLSearchParams(search);
  const [part, as] = [query.get('look') ?? '', query.get('as')];
  const [x, y, w, h] = PART.test(part) ? part.split(',').map(Number) : [0, 0, 0, 0];
  query.delete('look');
  query.delete('as');
  return { look: w > 0 && h > 0 ? { x, y, w, h } : null, as: as === 'presentation' || as === 'video' ? as : null, rest: query.toString() };
}

/**
 * Runs once, as soon as there is a screen and something on the board, or
 * `never` when somebody begins to draw before that: then the board was empty,
 * and what they draw is not what the address meant.
 */
function whenThere(editor: Editor, run: () => void, never: () => void): () => void {
  const isThere = () => editor.getState().viewport.w > 1 && contentBox(editor) !== null;
  if (isThere()) {
    run();
    return () => {};
  }
  const begun = () => {
    const { viewport, mode } = editor.getState();
    if (viewport.w <= 1 || mode !== 'edit') return;
    stop();
    never();
  };
  const unsubscribe = editor.subscribe(() => {
    if (!isThere()) return;
    stop();
    // After everybody else who waits for the same moment, such as the first look at the board.
    queueMicrotask(run);
  });
  const stop = () => {
    unsubscribe();
    window.removeEventListener('pointerdown', begun, true);
    window.removeEventListener('keydown', begun, true);
  };
  window.addEventListener('pointerdown', begun, true);
  window.addEventListener('keydown', begun, true);
  return stop;
}

/** The slide that is looked at first, if the address points at one. */
function frameIn(editor: Editor, box: Box): string | undefined {
  const s = editor.getState();
  // The address has whole numbers, so it may say a little more than the slide itself.
  const around = els(s).filter((el) => el.type === 'frame' && boxContains(growBox(el, 1), box));
  const [closest] = around.sort((a, b) => a.w * a.h - b.w * b.h);
  return (closest ?? frameAt(s, box))?.id;
}

/** True while a presentation waits for the click that lets it fill the screen. */
export function useArrival(editor: Editor, allowed: boolean): [boolean, (go: boolean) => void] {
  const [ready, setReady] = useState(false);
  const first = useRef<Box | null>(null);
  useEffect(() => {
    if (!allowed) return;
    const { look, as, rest } = readArrival(location.search);
    if (!look && !as) return;
    const forget = () => history.replaceState(null, '', location.pathname + (rest && `?${rest}`));
    return whenThere(editor, () => {
      forget();
      const s = editor.getState();
      const box = look && (isMirrored(s) ? { ...look, x: -look.x - look.w } : look);
      if (as === 'video') usePanels.getState().show('replay');
      if (as === 'presentation') {
        first.current = box;
        setReady(true);
      } else if (box) glide(editor, cameraFor(box, s.viewport, { inset: Math.min(96, s.viewport.w * 0.1), maxZoom: 1.5 }));
    }, forget);
  }, [editor, allowed]);
  return [ready, (go) => {
    setReady(false);
    if (!go) return;
    const s = editor.getState();
    // Looked for only now: the slide may be newer than what this device had when the board opened.
    const slide = first.current && frameIn(editor, first.current);
    // The presentation begins at what was selected. An outline around it is nothing for the audience.
    if (slide) s.select([slide]);
    s.set({ mode: 'present', selection: [], editing: null });
  }];
}
