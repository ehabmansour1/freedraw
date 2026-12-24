import { useCallback, useSyncExternalStore } from 'react';
import { fontsVersion, loadFonts, rareFontsIn } from '@/engine/text';
import type { El, FontKey } from '@/engine/types';

/**
 * Loads the fonts these elements are written with, and draws them again when
 * they are there. Text is measured in the browser, so on the server it is -1.
 */
export function useDrawingFonts(els: Iterable<El>): number {
  // As a string: the elements change with every stroke, their fonts hardly ever.
  const rare = rareFontsIn(els).join();
  const subscribe = useCallback(
    (changed: () => void) => {
      let live = true;
      void loadFonts(rare.split(',') as FontKey[]).then(() => live && changed());
      return () => {
        live = false;
      };
    },
    [rare],
  );
  return useSyncExternalStore(subscribe, fontsVersion, () => -1);
}
