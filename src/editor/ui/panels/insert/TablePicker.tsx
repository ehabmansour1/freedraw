'use client';

import { useState, type KeyboardEvent } from 'react';
import { cx } from '@/components';
import { useI18n } from '@/i18n';
import s from './Insert.module.css';

const ROWS = 6;
const COLS = 8;

interface TablePickerProps {
  onPick: (rows: number, cols: number) => void;
  /** The panel was opened to insert a table: the grid takes the focus. */
  focused: boolean;
}

/** Sets the size of a table by pointing at its last cell. */
export function TablePicker({ onPick, focused }: TablePickerProps) {
  const { t, dir } = useI18n();
  const [size, setSize] = useState({ rows: 3, cols: 4 });

  const nameOf = (rows: number, cols: number) => t(`جدول من ${rows} × ${cols}: الصفوف ثم الأعمدة`, `Table of ${rows} rows by ${cols} columns`);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const ahead = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const steps: Record<string, [number, number]> = { [ahead]: [0, 1], [back]: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    const rows = Math.min(ROWS, Math.max(1, size.rows + step[0]));
    const cols = Math.min(COLS, Math.max(1, size.cols + step[1]));
    setSize({ rows, cols });
    e.currentTarget.querySelector<HTMLElement>(`[data-cell="${rows},${cols}"]`)?.focus();
  };

  return (
    <div className={s.picker}>
      <div role="group" aria-label={t('حجم الجدول', 'Size of the table')} className={s.grid} onKeyDown={onKeyDown}>
        {Array.from({ length: ROWS * COLS }, (_, i) => {
          const rows = Math.floor(i / COLS) + 1;
          const cols = (i % COLS) + 1;
          const last = rows === size.rows && cols === size.cols;
          return (
            <button
              key={i}
              type="button"
              data-cell={`${rows},${cols}`}
              data-autofocus={focused && last ? '' : undefined}
              tabIndex={last ? 0 : -1}
              aria-label={nameOf(rows, cols)}
              className={cx(s.cell, rows <= size.rows && cols <= size.cols && s.on, rows === 1 && s.head)}
              onPointerEnter={() => setSize({ rows, cols })}
              onFocus={() => setSize({ rows, cols })}
              onClick={() => onPick(rows, cols)}
            />
          );
        })}
      </div>
      <p className={s.size}>
        <span>
          {t('الصفوف', 'Rows')} <b>{size.rows}</b>
        </span>
        <span>
          {t('الأعمدة', 'Columns')} <b>{size.cols}</b>
        </span>
      </p>
    </div>
  );
}
