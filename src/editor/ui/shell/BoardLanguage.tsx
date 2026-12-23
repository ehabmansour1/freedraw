'use client';

import { cx, IconButton, Segmented, Tooltip } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { commandById, formatShortcut } from '../../commands';
import { useEditor, useEditorApi } from '../../context';
import { showBoardIn } from './flip';
import s from './TopBar.module.css';

const FULL: { value: Lang; label: string }[] = [{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }];
const SHORT: { value: Lang; label: string }[] = [{ value: 'ar', label: 'ع' }, { value: 'en', label: 'EN' }];

/** Language of the board, not of the interface: the texts change and the layout mirrors. */
export function BoardLanguage({ size = 'full' }: { size?: 'full' | 'short' | 'button' }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const lang = useEditor((st) => st.viewLang);
  const label = t('لغة اللوحة', 'Board language');
  const shortcut = formatShortcut(commandById('board-language').shortcuts![0]);

  if (size === 'button') {
    const other: Lang = lang === 'ar' ? 'en' : 'ar';
    return (
      <IconButton
        label={other === 'en' ? t('عرض اللوحة بالإنجليزية', 'Show the board in English') : t('عرض اللوحة بالعربية', 'Show the board in Arabic')}
        icon={<span className={s.code}>{other === 'en' ? 'EN' : 'ع'}</span>}
        onClick={() => showBoardIn(editor, other)}
      />
    );
  }
  return (
    <Tooltip
      text={t('لغة اللوحة: تتبدّل النصوص وينقلب اتجاه الرسم معها', 'Board language: the texts change and the layout mirrors with them')}
      shortcut={shortcut}
      describe
    >
      <div className={cx(s.language, size === 'short' && s.short)}>
        <Segmented label={label} value={lang} onChange={(next) => showBoardIn(editor, next)} options={size === 'full' ? FULL : SHORT} />
      </div>
    </Tooltip>
  );
}
