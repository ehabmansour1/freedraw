'use client';

import { useMemo, useState } from 'react';
import { center } from '@/engine/geometry';
import { useI18n } from '@/i18n';
import { Cursor, reach } from './Cursor';
import { Drawn } from './Drawn';
import { assistantSketch } from './drawings';
import { useWideSection } from './media';
import pieces from './pieces.module.css';
import s from './Assistant.module.css';

/** What one says to an AI app, sentence by sentence, and what becomes of it on the board. */
export function Assistant() {
  const { t, lang } = useI18n();
  const wide = useWideSection();
  const [said, setSaid] = useState(1);
  const els = useMemo(() => assistantSketch(lang, wide, said), [lang, wide, said]);
  const fresh = useMemo(() => {
    const before = new Set(said > 1 ? assistantSketch(lang, wide, said - 1).map((e) => e.id) : []);
    return new Set(els.filter((e) => !before.has(e.id)).map((e) => e.id));
  }, [els, lang, wide, said]);

  const w = wide ? 646 : 346;
  const h = wide ? 262 : 330;
  const left = lang === 'ar' ? -w : -6;
  const name = t('مساعدك (AI)', 'Assistant (AI)');
  // It stands where it worked last: at the last step, or where the way back begins.
  const pointer = (): [number, number] => {
    const step = els[said === 2 ? 1 : 2];
    if (wide) {
      const { x, y } = center(step);
      return [Math.min(x + 24, left + w - reach(name)), y + 30];
    }
    // On a phone the steps stand close together, so its name goes beside them, below the way back.
    const free = lang === 'ar' ? step.x - 6 - reach(name) : Math.min(step.x + step.w + 8, left + w - reach(name));
    return [free, step.y + step.h / 2 + (said === 2 ? 14 : -8)];
  };
  const sentences = [
    t('ارسم خطوات طلب الإجازة', 'Draw the steps of a leave request'),
    t('وماذا لو رُفض؟', 'And if it is refused?'),
    t('علّم ما انتهى منها', 'Mark what is done'),
  ];
  return (
    <div className={pieces.piece}>
      <ol className={s.said}>
        {sentences.map((sentence, i) => (
          <li key={i}>
            <button type="button" className={s.sentence} aria-pressed={i + 1 === said} onClick={() => setSaid(i + 1)}>
              {sentence}
            </button>
          </li>
        ))}
      </ol>
      <svg viewBox={`${left} -8 ${w} ${h}`} className={pieces.drawing} role="img" aria-label={t('مخطط طلب إجازة يرسمه المساعد', 'Diagram of a leave request, drawn by the assistant')}>
        <Drawn els={els} lang={lang} animate={fresh} />
        <Cursor name={name} color="#6741d9" className={s.pointer} at={pointer()} />
      </svg>
    </div>
  );
}
