'use client';

import { useMemo, useState } from 'react';
import { pick, STATUS } from '@/engine/theme';
import type { StatusKey } from '@/engine/types';
import { useI18n } from '@/i18n';
import { Drawn } from './Drawn';
import { laneSketch, stepName, type Step } from './drawings';
import { useWideSection } from './media';
import s from './pieces.module.css';

/** The order work usually goes through. */
const NEXT: Partial<Record<StatusKey, StatusKey>> = { ready: 'progress', progress: 'done', done: 'blocked', blocked: 'ready' };

/** Swimlanes whose steps can be pressed. */
export function Statuses() {
  const { t, lang } = useI18n();
  const wide = useWideSection();
  const [status, setStatus] = useState<Record<Step, StatusKey>>({ received: 'done', priced: 'done', packed: 'progress', shipped: 'ready' });
  const { els, steps } = useMemo(() => laneSketch(lang, wide, status), [lang, wide, status]);
  const w = wide ? 792 : 368;
  const h = wide ? 396 : 420;
  const left = lang === 'ar' ? 6 - w : -6;
  const part = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <div className={s.stage}>
      <svg viewBox={`${left} -6 ${w} ${h}`} className={s.drawing} aria-hidden="true">
        <Drawn els={els} lang={lang} />
      </svg>
      {steps.map(({ step, box }) => (
        <button
          key={step}
          type="button"
          className={s.step}
          style={{ left: part(box.x - left, w), top: part(box.y + 6, h), width: part(box.w, w), height: part(box.h, h) }}
          aria-label={t(
            `${stepName(step, 'ar')}، الحالة: ${pick(STATUS[status[step]].name, 'ar')}. اضغط لتغييرها`,
            `${stepName(step, 'en')}, status: ${pick(STATUS[status[step]].name, 'en')}. Press to change it`,
          )}
          onClick={() => setStatus((all) => ({ ...all, [step]: NEXT[all[step]] ?? 'ready' }))}
        />
      ))}
    </div>
  );
}
