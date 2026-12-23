'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { between } from './sorting';

/** Boards picked for an action on all of them. `order` is what is on the screen now. */
export function useSelection(order: readonly string[]) {
  const [picked, setPicked] = useState<{ ids: ReadonlySet<string>; last: string | null }>({ ids: new Set(), last: null });
  // Boards that left the list, by an action or a search, are no longer picked.
  const ids = new Set(order.filter((id) => picked.ids.has(id)));

  const set = (list: Iterable<string>) => setPicked({ ids: new Set(list), last: null });
  const clear = () => set([]);
  const pick = (id: string, range: boolean) => {
    const next = new Set(ids);
    if (range && picked.last) between(order, picked.last, id).forEach((x) => next.add(x));
    else if (!next.delete(id)) next.add(id);
    setPicked({ ids: next, last: id });
  };

  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) clear();
  });
  const any = ids.size > 0;
  useEffect(() => {
    if (!any) return;
    const listen = (e: KeyboardEvent) => onEscape(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [any]);

  return { ids, set, clear, pick };
}

export type Selection = ReturnType<typeof useSelection>;
