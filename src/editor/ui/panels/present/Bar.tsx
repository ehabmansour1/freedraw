'use client';

import { Blinds, ChevronLeft, ChevronRight, Crosshair, LayoutGrid, Pause, Play, Spotlight, Timer as TimerIcon, WandSparkles, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, IconButton, Island, Menu, Separator } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { clockText, type Timer } from './timer';
import s from './Present.module.css';

export type PresentTool = 'laser' | 'pen' | 'spotlight' | 'curtain';

interface BarProps {
  at: number;
  count: number;
  /** Language the board is shown in, which decides where "next" is. */
  lang: Lang;
  tool: PresentTool | null;
  timer: Timer;
  onTurn: (turn: 'next' | 'back') => void;
  onTool: (tool: PresentTool) => void;
  onOverview: () => void;
  onLanguage: () => void;
  onExit: () => void;
  onMenu: (open: boolean) => void;
}

const MINUTES = [1, 3, 5, 10];

/** Arabic counts minutes with four different words. */
const minutesAr = (n: number) => (n === 1 ? 'دقيقة واحدة' : n <= 10 ? `${n} دقائق` : `${n} دقيقة`);

export function Bar({ at, count, lang, tool, timer, onTurn, onTool, onOverview, onLanguage, onExit, onMenu }: BarProps) {
  const { t, lang: ui } = useI18n();
  const rtl = lang === 'ar';

  const toggle = (id: PresentTool, label: string, icon: ReactNode, shortcut: string) => (
    <IconButton label={label} icon={icon} shortcut={shortcut} active={tool === id} side="top" onClick={() => onTool(id)} />
  );

  return (
    <Island role="toolbar" aria-label={t('أدوات العرض', 'Presentation tools')} className={s.bar}>
      {count > 1 && (
        <>
          <div className={s.turns} dir={rtl ? 'rtl' : 'ltr'}>
            <IconButton
              label={t('الشريحة السابقة', 'Previous slide')}
              icon={rtl ? <ChevronRight /> : <ChevronLeft />}
              shortcut={rtl ? '→' : '←'}
              side="top"
              disabled={at === 0}
              onClick={() => onTurn('back')}
            />
            <span className={s.counter} aria-live="polite" dir={ui === 'ar' ? 'rtl' : 'ltr'}>
              {t(`${at + 1} من ${count}`, `${at + 1} of ${count}`)}
            </span>
            <IconButton
              label={t('الشريحة التالية', 'Next slide')}
              icon={rtl ? <ChevronLeft /> : <ChevronRight />}
              shortcut={rtl ? '←' : '→'}
              side="top"
              disabled={at === count - 1}
              onClick={() => onTurn('next')}
            />
          </div>
          <IconButton label={t('كل الشرائح', 'All slides')} icon={<LayoutGrid />} shortcut="G" side="top" onClick={onOverview} />
          <Separator />
        </>
      )}
      {toggle('laser', t('مؤشر ليزر', 'Laser pointer'), <Crosshair />, 'K')}
      {toggle('pen', t('قلم يختفي أثره', 'Vanishing pen'), <WandSparkles />, 'P')}
      {toggle('spotlight', t('بقعة ضوء', 'Spotlight'), <Spotlight />, 'S')}
      {toggle('curtain', t('ستارة ورقية', 'Paper curtain'), <Blinds />, 'C')}
      <Menu
        label={t('المؤقت', 'Timer')}
        side="top"
        align="center"
        onOpenChange={onMenu}
        trigger={<IconButton label={t('المؤقت', 'Timer')} icon={<TimerIcon />} active={timer.now ? true : undefined} side="top" />}
        items={[
          ...MINUTES.map((n) => ({ id: String(n), label: t(minutesAr(n), n === 1 ? '1 minute' : `${n} minutes`), onSelect: () => timer.start(n) })),
          ...(timer.now ? [{ separator: true as const }, { id: 'stop', label: t('إيقاف المؤقت', 'Stop the timer'), onSelect: timer.stop }] : []),
        ]}
      />
      <Separator />
      <IconButton
        label={lang === 'ar' ? t('اعرض بالإنجليزية', 'Show in English') : t('اعرض بالعربية', 'Show in Arabic')}
        icon={<span className={s.code}>{lang === 'ar' ? 'EN' : 'ع'}</span>}
        shortcut="Shift+L"
        side="top"
        onClick={onLanguage}
      />
      <IconButton label={t('إنهاء العرض', 'End the presentation')} icon={<X />} shortcut="Esc" side="top" onClick={onExit} />
    </Island>
  );
}

/** The countdown stays on screen when the other controls hide. */
export function Clock({ timer }: { timer: Timer }) {
  const { t } = useI18n();
  if (!timer.now) return null;
  const { left, running } = timer.now;
  const over = left === 0;
  return (
    <Island className={s.clock} data-over={over || undefined} role="timer" aria-label={t('الوقت المتبقي', 'Time left')}>
      <span className={s.time} dir="ltr">
        {/* The digits of Thmanyah differ in width. Each has a place of its own, or the clock would jump every second. */}
        {[...clockText(left)].map((sign, i) => (
          <span key={i} className={sign === ':' ? undefined : s.digit}>
            {sign}
          </span>
        ))}
      </span>
      <span className="sr-only" aria-live="assertive">
        {over && t('انتهى الوقت', 'Time is up')}
      </span>
      {over ? (
        <Button variant="ghost" onClick={timer.stop}>
          {t('انتهى الوقت', 'Time is up')}
        </Button>
      ) : (
        <IconButton
          label={running ? t('إيقاف مؤقت', 'Pause') : t('متابعة', 'Continue')}
          icon={running ? <Pause /> : <Play />}
          side="bottom"
          onClick={timer.toggle}
        />
      )}
      {!over && <IconButton label={t('إغلاق المؤقت', 'Close the timer')} icon={<X />} side="bottom" onClick={timer.stop} />}
    </Island>
  );
}
