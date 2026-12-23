'use client';

import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import type { Answer } from './ask';

/** Loads something of the account when the page opens. `answer` is null until it is there. */
export function useLoaded<T>(load: () => Promise<Answer<T>>): { answer: Answer<T> | null; reload: () => void } {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const [round, setRound] = useState(0);
  const start = useEffectEvent(load);

  useEffect(() => {
    let live = true;
    void start().then((found) => live && setAnswer(found));
    return () => {
      live = false;
    };
  }, [round]);

  return { answer, reload: useCallback(() => setRound((n) => n + 1), []) };
}
