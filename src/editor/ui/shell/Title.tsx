'use client';

import { useState } from 'react';
import { Tooltip } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor, useEditorApi } from '../../context';
import { useShell } from './state';
import s from './TopBar.module.css';

const MAX = 120;
const BUTTON = 'board-title';

/** The name of the board, cut at its own end when it is long. A click turns it into a field; Enter keeps the new name and Escape the old one. */
export function Title({ readOnly }: { readOnly: boolean }) {
  const { t } = useI18n();
  const title = useEditor((st) => st.title);
  const renaming = useShell((st) => st.renaming) && !readOnly;
  const name = title.trim() || t('لوحة بلا عنوان', 'Untitled board');

  if (readOnly) return <h1 dir="auto" className={s.title} title={name}>{name}</h1>;
  if (renaming) return <TitleField title={title} />;
  return (
    <h1 className={s.heading}>
      <Tooltip text={t('تغيير الاسم', 'Rename')}>
        <button id={BUTTON} type="button" dir="auto" className={s.title} aria-label={t(`اسم اللوحة: ${name}. تغيير الاسم`, `Board name: ${name}. Rename`)} onClick={() => useShell.setState({ renaming: true })}>
          {name}
        </button>
      </Tooltip>
    </h1>
  );
}

function TitleField({ title }: { title: string }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const [value, setValue] = useState(title);

  const close = (save: boolean, byKey = false) => {
    // Closing removes the field, which sends another blur: only the first call counts.
    if (!useShell.getState().renaming) return;
    useShell.setState({ renaming: false });
    // Somebody working with keys goes on from the place where they started.
    if (byKey) requestAnimationFrame(() => document.getElementById(BUTTON)?.focus());
    const next = value.trim();
    if (save && next && next !== title) editor.getState().setTitle(next);
  };

  return (
    <span className={s.field}>
      {/* An invisible copy makes the field as wide as its text. */}
      <span aria-hidden="true">{value || ' '}</span>
      <input
        autoFocus
        dir="auto"
        value={value}
        maxLength={MAX}
        aria-label={t('اسم اللوحة', 'Board name')}
        enterKeyHint="done"
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => close(true)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') close(true, true);
          else if (e.key === 'Escape') close(false, true);
          else return;
          e.stopPropagation();
        }}
      />
    </span>
  );
}
