'use client';

import { FileText, Languages, Menu as MenuIcon, Palette } from 'lucide-react';
import { IconButton, Menu, type MenuItem } from '@/components';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { PAPERS, THEMES } from '../../commands/view';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import { menuItems, type MenuEntry } from './use-command';

const BOARD: MenuEntry[] = [
  'new-board', 'templates', 'open-file', 'duplicate-board', '-',
  'export', 'copy-image', 'print', 'history', 'connect-ai', '-',
  'present', 'search', 'palette', 'outline', 'replay', '-',
  { id: 'theme', ar: 'المظهر', en: 'Theme', icon: <Palette />, items: THEMES.map((o) => ({ id: `theme-${o.value}`, ...o.name })) },
  { id: 'paper', ar: 'الورقة', en: 'Paper', icon: <FileText />, items: PAPERS.map((o) => ({ id: `paper-${o.value}`, ...o.name })) },
];
const REST: MenuEntry[] = ['snap', 'zen', 'settings', '-', 'help'];

/** Everything about the board that has no button of its own. */
export function MainMenu({ before = [] }: { before?: readonly string[] }) {
  const { lang, setLang, t } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  // The items read the board themselves; these are the parts that change what they say.
  useTheme();
  useEditor((st) => [st.settings.paper, st.mode, st.snap, st.zen, st.canUndo, st.base] as const);

  const language: MenuItem = {
    id: 'language', label: t('لغة الواجهة', 'Interface language'), icon: <Languages />,
    items: [
      { id: 'ar', label: 'العربية', checked: lang === 'ar', onSelect: () => setLang('ar') },
      { id: 'en', label: 'English', checked: lang === 'en', onSelect: () => setLang('en') },
    ],
  };
  return (
    <Menu
      align="end"
      trigger={<IconButton label={t('القائمة', 'Menu')} icon={<MenuIcon />} />}
      items={[...menuItems([...before, ...BOARD], editor, env, lang), language, ...menuItems(REST, editor, env, lang)]}
    />
  );
}
