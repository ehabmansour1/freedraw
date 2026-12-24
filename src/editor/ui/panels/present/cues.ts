import { useEffect, useRef } from 'react';
import type { Editor, EditorState } from '@/editor/store';

/** Up to where they were followed, so that a presentation that starts again does not repeat them. */
const followed = new WeakMap<Editor, number>();

/**
 * An AI app that is connected to the account can turn the slides, so that the
 * person who talks does not have to. The server only passes on what was said
 * in the last few seconds. `run` answers whether the last cue could be
 * followed: a slide that was drawn a moment ago may still be on its way.
 */
export function useCues(editor: Editor, run: (list: string[]) => boolean) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    let waiting = false;
    const take = ({ peers }: EditorState, starting = false) => {
      const done = followed.get(editor) ?? 0;
      const fresh = peers.flatMap((p) => p.turns ?? []).filter(({ key }) => key > done).sort((a, b) => a.key - b.key);
      waiting = false;
      if (!fresh.length) return;
      const list = fresh.map(({ to }) => to);
      const keys = [done, ...fresh.map(({ key }) => key)];
      // Before anything moves, because moving is heard here as well.
      followed.set(editor, keys[keys.length - 1]);
      // What ended the presentation before this one says nothing about this one.
      waiting = !latest.current(starting ? list.slice(list.lastIndexOf('end') + 1) : list);
      if (waiting) followed.set(editor, keys[keys.length - 2]);
    };
    take(editor.getState(), true);
    return editor.subscribe((s, old) => {
      if (s.peers !== old.peers || (waiting && s.base !== old.base)) take(s);
    });
  }, [editor]);
}
