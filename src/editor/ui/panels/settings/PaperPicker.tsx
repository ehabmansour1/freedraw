'use client';

import { useId } from 'react';
import { PAPERS } from '@/editor/commands/view';
import { useEditor, useEditorApi } from '@/editor/context';
import type { El } from '@/engine/types';
import { useI18n } from '@/i18n';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import s from './Settings.module.css';

const NOTHING: El[] = [];

/** The sheets of paper as they look on the board. */
export function PaperPicker() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const name = useId();
  const [paper, theme, lang] = useEditor((st) => [st.settings.paper, st.theme, st.viewLang] as const);
  return (
    <fieldset className={s.papers}>
      <legend>{t('الورقة', 'Paper')}</legend>
      {PAPERS.map((p) => (
        <label key={p.value} className={s.sheet}>
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={paper === p.value}
            onChange={() => editor.getState().setSettings({ paper: p.value })}
          />
          <span className={s.sample}>
            <Preview els={NOTHING} images={boardImages(editor)} lang={lang} theme={theme} paper={p.value} />
          </span>
          {t(p.name.ar, p.name.en)}
        </label>
      ))}
    </fieldset>
  );
}
