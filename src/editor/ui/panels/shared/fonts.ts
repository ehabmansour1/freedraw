import { useSyncExternalStore } from 'react';
import { fontsVersion, loadFonts } from '@/engine/text';

const subscribe = (changed: () => void) => {
  let live = true;
  void loadFonts().then(() => live && changed());
  return () => {
    live = false;
  };
};

/** Changes when the drawing fonts arrive, because every measured width changes with them. */
export const useFonts = () => useSyncExternalStore(subscribe, fontsVersion, () => -1);
