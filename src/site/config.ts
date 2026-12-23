'use client';

import { useSyncExternalStore } from 'react';
import type { PublicConfig } from '@/sync/types';

/** Which optional ways to sign in this server has. Until the answer comes, none. */

const NONE: PublicConfig = { google: false, reset: false };
let config = NONE;
let asked: Promise<void> | undefined;

const subscribe = (changed: () => void) => {
  let live = true;
  asked ??= fetch('/api/config')
    .then((res) => (res.ok ? (res.json() as Promise<PublicConfig>) : NONE))
    .then((found) => void (config = found))
    .catch(() => {
      // Offline: ask again when the next page needs it.
      asked = undefined;
    });
  void asked.then(() => live && changed());
  return () => {
    live = false;
  };
};

export const useConfig = () => useSyncExternalStore(subscribe, () => config, () => NONE);
