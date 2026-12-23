'use client';

import { CalendarDays, LayoutTemplate, Stamp, Workflow } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useEditor, useEditorApi } from '@/editor/context';
import { renderCtx } from '@/editor/paint/context';
import { usePanels } from '@/editor/panels';
import type { Bi, El } from '@/engine/types';
import { useI18n } from '@/i18n';
import { addToBoard } from '../shared/add';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import { SidePanel } from '../shared/SidePanel';
import { makeDate, makeKanban, makeLegend, makeSwimlanes, makeTable, makeTimeline } from './build';
import { bothDates, dateIn } from './dates';
import { TablePicker } from './TablePicker';
import s from './Insert.module.css';

interface Arrangement {
  name: Bi;
  make: () => El[];
}

/** Things that are inserted whole instead of being drawn. `table` puts the focus on the table grid. */
export function Insert({ onClose, table }: { onClose: () => void; table: boolean }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const show = usePanels((p) => p.show);
  const [lang, theme, names] = useEditor((st) => [st.viewLang, st.theme, st.settings.statusNames] as const);

  // Made once per opening, so that the small pictures do not wobble while the pointer moves.
  const [items] = useState(() => {
    const list: Arrangement[] = [
      { name: { ar: 'خط زمني', en: 'Timeline' }, make: makeTimeline },
      { name: { ar: 'لوحة مهام', en: 'Task board' }, make: () => makeKanban(lang, names) },
      { name: { ar: 'مسارات', en: 'Swimlanes' }, make: makeSwimlanes },
      { name: { ar: 'مفتاح الرموز', en: 'Legend' }, make: () => makeLegend({ ...renderCtx(editor.getState()), hide: null }) },
    ];
    return list.map((item) => ({ ...item, sample: item.make() }));
  });
  const [today] = useState(() => {
    const now = new Date();
    return [dateIn('gregorian', now), dateIn('hijri', now), bothDates(now)];
  });

  const insert = (els: El[]) => {
    onClose();
    addToBoard(editor, els);
  };

  const link = (icon: ReactNode, label: string, panel: 'stamps' | 'templates' | 'diagram') => (
    <button type="button" className={s.row} onClick={() => show(panel)}>
      {icon}
      {label}
    </button>
  );

  return (
    <SidePanel title={table ? t('جدول', 'Table') : t('إدراج', 'Insert')} onClose={onClose}>
      <div className={s.body}>
        <section aria-label={t('جدول', 'Table')}>
          <TablePicker focused={table} onPick={(rows, cols) => insert(makeTable(rows, cols))} />
        </section>
        {!table && (
          <>
            <ul className={s.tiles}>
              {items.map((item) => (
                <li key={item.name.en}>
                  <button type="button" className={s.tile} onClick={() => insert(item.make())}>
                    <span className={s.picture}>
                      <Preview els={item.sample} images={boardImages(editor)} lang={lang} theme={theme} statusNames={names} inset={6} />
                    </span>
                    {t(item.name.ar, item.name.en)}
                  </button>
                </li>
              ))}
            </ul>
            <section aria-labelledby="insert-date">
              <h3 id="insert-date" className={s.heading}>
                {t('تاريخ اليوم', 'Today’s date')}
              </h3>
              {today.map((words) => (
                <button key={words.en} type="button" className={s.row} onClick={() => insert(makeDate(words))}>
                  <CalendarDays aria-hidden="true" />
                  {t(words.ar, words.en)}
                </button>
              ))}
            </section>
            <div className={s.more}>
              {link(<Stamp aria-hidden="true" />, t('أختام', 'Stamps'), 'stamps')}
              {link(<LayoutTemplate aria-hidden="true" />, t('القوالب', 'Templates'), 'templates')}
              {link(<Workflow aria-hidden="true" />, t('مخطط من نص', 'Diagram from text'), 'diagram')}
            </div>
          </>
        )}
      </div>
    </SidePanel>
  );
}
