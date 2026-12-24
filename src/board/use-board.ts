import { useEffect, useState, useSyncExternalStore } from 'react';
import { createEditor, type Editor } from '@/editor/store';
import { attachSync, BoardProblem, type Problem, type SyncHandle, type SyncOptions, type SyncState } from '@/sync/session';
import { langOf } from './link-lang';
import { rememberedLang } from './view-lang';

export type Opening =
  | { kind: 'opening' }
  | { kind: 'open'; editor: Editor; handle: SyncHandle }
  | { kind: 'failed'; problem: Problem; retry: () => void };

/** Opens a board and keeps it in step with the device and the server while the component is there. */
export function useBoard(options: SyncOptions): Opening {
  const [result, setResult] = useState<Exclude<Opening, { kind: 'failed' }> | { kind: 'failed'; problem: Problem }>({ kind: 'opening' });
  const [attempt, setAttempt] = useState(0);
  /** Only what the board is opened with; the page gives the component a key for another board. */
  const [opened] = useState(options);

  useEffect(() => {
    let live = true;
    /** Nobody waits for the answer any more, so an opening that is still asking the server stops. */
    const left = new AbortController();
    // Every attempt has its own editor, so that one that is still closing cannot touch it.
    const editor = createEditor();
    const opening = attachSync(editor, { ...opened, signal: left.signal });
    opening.then(
      (handle) => {
        if (!live) return;
        // Before the editor is on the page: there it looks for the best first view, and would take
        // the turn to the other language for a move by the reader. Embedded boards leave no traces here.
        // The service worker keeps a shared page by its path alone, so the address knows better than the page.
        const wanted = opened.shareToken ? langOf(new URLSearchParams(location.search).get('lang')) : undefined;
        const lang = wanted ?? (opened.memory ? undefined : rememberedLang(opened.boardId));
        if (lang) editor.getState().setViewLang(lang);
        setResult({ kind: 'open', editor, handle });
      },
      (error: unknown) => live && setResult({ kind: 'failed', problem: error instanceof BoardProblem ? error.problem : 'server' }),
    );
    return () => {
      live = false;
      left.abort();
      opening.then((handle) => handle.detach(), () => undefined);
    };
  }, [opened, attempt]);

  if (result.kind !== 'failed') return result;
  const retry = () => {
    setResult({ kind: 'opening' });
    setAttempt((n) => n + 1);
  };
  return { ...result, retry };
}

export const useSyncState = (handle: SyncHandle): SyncState =>
  useSyncExternalStore((fn) => handle.subscribe(fn), () => handle.state, () => handle.state);
