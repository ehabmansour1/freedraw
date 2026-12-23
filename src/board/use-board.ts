import { useEffect, useState, useSyncExternalStore } from 'react';
import { createEditor, type Editor } from '@/editor/store';
import { attachSync, BoardProblem, type Problem, type SyncHandle, type SyncOptions, type SyncState } from '@/sync/session';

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
    // Every attempt has its own editor, so that one that is still closing cannot touch it.
    const editor = createEditor();
    const opening = attachSync(editor, opened);
    opening.then(
      (handle) => live && setResult({ kind: 'open', editor, handle }),
      (error: unknown) => live && setResult({ kind: 'failed', problem: error instanceof BoardProblem ? error.problem : 'server' }),
    );
    return () => {
      live = false;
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
