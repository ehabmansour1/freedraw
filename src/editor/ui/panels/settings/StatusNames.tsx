'use client';

import { useState } from 'react';
import { Button, SketchBox } from '@/components';
import { useEditorApi } from '@/editor/context';
import { STATUS, STATUS_KEYS } from '@/engine/theme';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { changedNames, shownNames, type Names } from './names';
import s from './Settings.module.css';

const LANGS: Lang[] = ['ar', 'en'];
/** The server accepts no longer names. */
const LONGEST = 200;

/** The six statuses under the names a team uses for them, in both languages. */
export function StatusNames() {
  const { t } = useI18n();
  const editor = useEditorApi();
  // Kept here while typing, so that a field can be emptied before a new name goes in.
  const [names, setNames] = useState(() => shownNames(editor.getState().settings.statusNames));

  const change = (next: Names) => {
    setNames(next);
    editor.getState().setSettings({ statusNames: changedNames(next) });
  };
  const usual = !Object.keys(changedNames(names)).length;

  return (
    <fieldset className={s.names}>
      <legend>{t('أسماء الحالات', 'Names of the statuses')}</legend>
      <p className={s.hint}>{t('تظهر هذه الأسماء على الشارات وفي مفتاح الرموز.', 'Badges and the legend use these names.')}</p>
      <div className={s.head} aria-hidden="true">
        <span />
        <span>{t('بالعربية', 'In Arabic')}</span>
        <span>{t('بالإنجليزية', 'In English')}</span>
      </div>
      {STATUS_KEYS.map((k, i) => (
        <div key={k} className={s.name}>
          <SketchBox status={k} seed={i + 3} className={s.swatch} />
          {LANGS.map((lang) => (
            <input
              key={lang}
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              lang={lang}
              maxLength={LONGEST}
              value={names[k][lang]}
              placeholder={STATUS[k].name[lang]}
              aria-label={`${t(STATUS[k].name.ar, STATUS[k].name.en)}، ${lang === 'ar' ? t('بالعربية', 'in Arabic') : t('بالإنجليزية', 'in English')}`}
              onChange={(e) => change({ ...names, [k]: { ...names[k], [lang]: e.target.value } })}
            />
          ))}
        </div>
      ))}
      <Button disabled={usual} onClick={() => change(shownNames({}))}>
        {t('استعادة الأسماء الأصلية', 'Restore the original names')}
      </Button>
    </fieldset>
  );
}
