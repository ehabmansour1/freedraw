import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { fontsArrived, loadFonts, rareFontsIn } from '@/engine/text';
import type { El } from '@/engine/types';

/**
 * Goes from -1 to 1 when the fonts of a drawing are there, by default all of
 * them. Before that every measured width would be the one of a stand-in.
 */
export function useFonts(els?: readonly El[]): 1 | -1 {
  const families = useMemo(() => els && rareFontsIn(els), [els]);
  const subscribe = useCallback(
    (changed: () => void) => {
      let live = true;
      void loadFonts(families).then(() => live && changed());
      return () => {
        live = false;
      };
    },
    [families],
  );
  return useSyncExternalStore(subscribe, () => (fontsArrived(families) ? 1 : -1), () => -1);
}
