'use client';

import { GripHorizontal, GripVertical, PanelTop, PanelRight } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cx, IconButton, Island, SketchBox } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import s from './Present.module.css';

const STEP = 0.05;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * A sheet of paper over the slide. Its edge is pulled away in the direction of
 * reading, or downwards, line by line.
 */
export function Curtain({ lang }: { lang: Lang }) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [down, setDown] = useState(false);
  /** Part of the slide that can be seen, 0..1. */
  const [shown, setShown] = useState(0);
  /** Distance between the pointer and the edge when the drag began. */
  const grab = useRef<number | null>(null);
  const rtl = lang === 'ar';

  const at = (e: PointerEvent): number => {
    const r = root.current!.getBoundingClientRect();
    if (down) return (e.clientY - r.top) / r.height;
    return rtl ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width;
  };
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = at(e) - shown;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (grab.current !== null) setShown(clamp(at(e) - grab.current));
  };
  const onPointerEnd = () => {
    grab.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const more = ['ArrowDown', rtl ? 'ArrowLeft' : 'ArrowRight'];
    const less = ['ArrowUp', rtl ? 'ArrowRight' : 'ArrowLeft'];
    if (more.includes(e.key)) setShown(clamp(shown + STEP));
    else if (less.includes(e.key)) setShown(clamp(shown - STEP));
    else if (e.key === 'Home') setShown(0);
    else if (e.key === 'End') setShown(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const share = `${shown * 100}%`;
  return (
    <div ref={root} className={s.stageLayer}>
      <div
        className={cx(s.sheet, down ? s.fromTop : s.fromSide)}
        // The paper lies on physical sides: it follows the board, not the language of the buttons.
        style={down ? { inset: `${share} 0 0` } : rtl ? { inset: `0 ${share} 0 0` } : { inset: `0 0 0 ${share}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <SketchBox seed={7} strokeWidth={2.2} className={cx('paper', s.paper)} />
        {shown < 0.04 && <p className={s.pull}>{t('اسحب طرف الورقة لتكشف ما تحتها', 'Pull the edge of the paper to show what is under it')}</p>}
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('طرف الورقة', 'Edge of the paper')}
          aria-orientation={down ? 'vertical' : 'horizontal'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(shown * 100)}
          aria-valuetext={t(`مكشوف ${Math.round(shown * 100)}%`, `${Math.round(shown * 100)}% shown`)}
          className={s.edge}
          style={down ? { top: 0, insetInline: 0 } : rtl ? { right: 0, insetBlock: 0 } : { left: 0, insetBlock: 0 }}
          onKeyDown={onKeyDown}
        >
          {down ? <GripHorizontal aria-hidden="true" /> : <GripVertical aria-hidden="true" />}
        </div>
      </div>
      <Island className={s.turn}>
        <IconButton label={t('كشف من الجانب', 'Open from the side')} icon={<PanelRight />} active={!down} onClick={() => setDown(false)} />
        <IconButton label={t('كشف من الأعلى', 'Open from the top')} icon={<PanelTop />} active={down} onClick={() => setDown(true)} />
      </Island>
    </div>
  );
}
