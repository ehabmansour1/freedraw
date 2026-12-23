'use client';

import { memo, useId, useSyncExternalStore, type RefCallback } from 'react';
import { OpNodes } from '@/components/OpNodes';
import { drawAngle, opsFor, type RenderCtx } from '@/engine/render';
import { fontsVersion, loadFonts } from '@/engine/text';
import type { El, Lang, Theme } from '@/engine/types';
import { useTheme } from '@/lib/theme';

const subscribe = (changed: () => void) => {
  let live = true;
  void loadFonts().then(() => live && changed());
  return () => {
    live = false;
  };
};
/** -1 until text can be measured, which is never the case on the server. */
const useFontsReady = () => useSyncExternalStore(subscribe, fontsVersion, () => -1) >= 0;

export interface DrawnProps {
  /** View space, bottom to top. */
  els: El[];
  lang: Lang;
  /** Ids whose strokes appear one after the other. */
  animate?: ReadonlySet<string>;
  /** Milliseconds between two of them. */
  step?: number;
  /** Gets the group of every element, for moving it. */
  groupRef?: (id: string) => RefCallback<SVGGElement>;
}

/** Elements inside an <svg> of the caller. Unlike Sketch it leaves the view box alone, so nothing jumps while drawing. */
export function Drawn({ els, lang, animate, step = 130, groupRef }: DrawnProps) {
  const { theme } = useTheme();
  const ready = useFontsReady();
  if (!ready) return null;
  const byId = new Map(els.map((e) => [e.id, e]));
  const ctx: RenderCtx = { lang, theme, statusNames: {}, resolve: (id) => byId.get(id), all: () => els };
  return els.map((el, i) => {
    // The engine keeps the list of an unchanged element, so memo skips everything but the stroke being drawn.
    const ops = opsFor(el, ctx);
    return <One key={el.id} el={el} ops={ops} lang={lang} theme={theme} delay={animate?.has(el.id) ? i * step : undefined} groupRef={groupRef?.(el.id)} />;
  });
}

interface OneProps {
  el: El;
  ops: ReturnType<typeof opsFor>;
  lang: Lang;
  theme: Theme;
  delay?: number;
  groupRef?: RefCallback<SVGGElement>;
}

const One = memo(function One({ el, ops, lang, delay, groupRef }: OneProps) {
  const uid = useId();
  const angle = drawAngle(el, lang);
  const turn = angle ? `rotate(${(angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})` : undefined;
  return (
    <g ref={groupRef}>
      <g transform={turn} opacity={el.opacity < 100 ? el.opacity / 100 : undefined}>
        <OpNodes ops={ops} uid={uid} delay={delay} />
      </g>
    </g>
  );
});
