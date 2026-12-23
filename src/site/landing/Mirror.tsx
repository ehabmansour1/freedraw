'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Segmented } from '@/components/Segmented';
import { center } from '@/engine/geometry';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { LANGS } from '@/site/preferences';
import { Drawn } from './Drawn';
import { mirrorSketch } from './drawings';
import { useWideSection } from './media';
import s from './pieces.module.css';

const MS = 620;

/** A board that turns around with its language, element by element, so that one can follow what goes where. */
export function Mirror() {
  const { t, lang: page } = useI18n();
  const wide = useWideSection();
  const [picked, setPicked] = useState<Lang | null>(null);
  const lang = picked ?? page;
  const els = useMemo(() => mirrorSketch(lang, wide), [lang, wide]);
  const groups = useRef(new Map<string, SVGGElement>());
  const places = useRef<{ wide: boolean; at: Map<string, number> } | null>(null);

  const w = wide ? 640 : 340;
  const h = wide ? 260 : 310;
  const left = lang === 'ar' ? -w : -6;

  useLayoutEffect(() => {
    const before = places.current;
    const at = new Map(els.map((e) => [e.id, center(e).x - left]));
    places.current = { wide, at };
    if (before?.wide !== wide || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of els) {
      const from = (before.at.get(el.id) ?? 0) - at.get(el.id)!;
      const group = groups.current.get(el.id);
      if (!group || !from) continue;
      // Lines hang between the boxes; they are drawn again once the boxes have arrived.
      const frames: Keyframe[] = el.type === 'line' ? [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }] : [{ transform: `translateX(${from}px)` }, { transform: 'none' }];
      group.animate(frames, { duration: MS, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' });
    }
  }, [els, left, wide]);

  return (
    <div className={s.piece}>
      <div className={s.above}>
        <Segmented label={t('لغة اللوحة', 'Language of the board')} value={lang} onChange={setPicked} options={LANGS} />
      </div>
      <svg
        viewBox={`${left} -12 ${w + 6} ${h}`}
        className={s.drawing}
        role="img"
        aria-label={lang === 'ar' ? t('مخطط يُقرأ من اليمين إلى اليسار', 'Diagram that reads from right to left') : t('المخطط نفسه من اليسار إلى اليمين', 'The same diagram from left to right')}
      >
        <Drawn
          els={els}
          lang={lang}
          groupRef={(id) => (g) => {
            if (g) groups.current.set(id, g);
            else groups.current.delete(id);
          }}
        />
      </svg>
    </div>
  );
}
