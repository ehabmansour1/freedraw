'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { IconButton } from '@/components';
import { stepOf } from '@/components/roving';
import { useEditor, useEditorApi } from '@/editor/context';
import { els } from '@/editor/store';
import { useI18n } from '@/i18n';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import type { Slide } from './slides';
import s from './Present.module.css';

interface OverviewProps {
  slides: Slide[];
  at: number;
  onPick: (index: number) => void;
  onClose: () => void;
}

/** All slides at once, to jump to one. */
export function Overview({ slides, at, onPick, onClose }: OverviewProps) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const board = useEditor(els);
  const [lang, theme, names] = useEditor((st) => [st.viewLang, st.theme, st.settings.statusNames] as const);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    grid.current?.querySelector<HTMLElement>('[aria-current]')?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    const from = buttons.indexOf(e.target as HTMLButtonElement);
    let next = stepOf(e, from, buttons.length, 'row');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length;
      const to = from + (e.key === 'ArrowDown' ? columns : -columns);
      next = to >= 0 && to < buttons.length ? to : from;
    }
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    buttons[next].focus();
  };

  return (
    <div className={s.overview} role="dialog" aria-label={t('كل الشرائح', 'All slides')}>
      <header>
        <h2>{t('كل الشرائح', 'All slides')}</h2>
        <IconButton label={t('رجوع إلى العرض', 'Back to the presentation')} icon={<X />} onClick={onClose} side="bottom" />
      </header>
      <div ref={grid} className={s.grid} dir={lang === 'ar' ? 'rtl' : 'ltr'} onKeyDown={onKeyDown}>
        {slides.map((slide, i) => (
          <button key={slide.id} type="button" className={s.tile} aria-current={i === at ? 'true' : undefined} onClick={() => onPick(i)}>
            <span className={s.picture}>
              <Preview els={board} images={boardImages(editor)} lang={lang} theme={theme} statusNames={names} box={slide.box} inset={6} />
            </span>
            <span className={s.caption}>
              <b>{i + 1}</b> <span dir="auto">{slide.title}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
