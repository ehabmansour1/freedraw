import { useSyncExternalStore } from 'react';

const media = (query: string) => ({
  subscribe: (fn: () => void) => {
    const list = matchMedia(query);
    list.addEventListener('change', fn);
    return () => list.removeEventListener('change', fn);
  },
  get: () => matchMedia(query).matches,
});

/* The same widths as in the style sheets, where the layout changes with the drawing. */
const HERO = media('(min-width: 1000px)');
const SECTION = media('(min-width: 720px)');
const COARSE = media('(pointer: coarse)');

export const useWideHero = () => useSyncExternalStore(HERO.subscribe, HERO.get, () => true);
export const useWideSection = () => useSyncExternalStore(SECTION.subscribe, SECTION.get, () => true);
/** Fingers: they scroll the page until somebody asks to draw. */
export const useCoarse = () => useSyncExternalStore(COARSE.subscribe, COARSE.get, () => false);
