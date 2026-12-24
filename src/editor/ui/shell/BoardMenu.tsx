'use client';

import { AlignHorizontalJustifyCenter, FileText, Layers, LockOpen } from 'lucide-react';
import { ContextMenu } from '@/components';
import { useI18n } from '@/i18n';
import { PAPERS } from '../../commands/view';
import { useEditor, useEditorApi, useEditorEnv } from '../../context';
import { useCanvasMenu } from '../../pointer/menu';
import { selected, type EditorState } from '../../store';
import { partEntries } from './part-entries';
import { menuItems, type MenuEntry } from './use-command';

const LOCK: MenuEntry = 'lock';
/** The way out has to be found by its name. */
const UNLOCK: MenuEntry = { id: 'lock', ar: 'فك القفل', en: 'Unlock', icon: <LockOpen />, action: true };

export const onElements = (s: EditorState): MenuEntry[] => [
  ...partEntries(s), '-',
  'edit-text', 'link', 'badge', '-',
  'cut', 'copy', 'paste', 'duplicate', 'copy-image', '-',
  { id: 'order', ar: 'الترتيب في الطبقات', en: 'Order', icon: <Layers />, items: ['order-front', 'order-forward', 'order-backward', 'order-back'] },
  {
    id: 'align', ar: 'المحاذاة والتوزيع', en: 'Align and distribute', icon: <AlignHorizontalJustifyCenter />,
    items: ['align-start', 'align-center', 'align-end', '-', 'align-top', 'align-middle', 'align-bottom', '-', 'distribute-x', 'distribute-y', 'tidy'],
  },
  'group', 'ungroup', 'wrap-frame', selected(s).every((el) => el.locked) ? UNLOCK : LOCK, '-', 'fit-selection', '-', 'delete',
];

const ON_PAPER: MenuEntry[] = [
  'paste', 'select-all', '-',
  { id: 'paper', ar: 'الورقة', en: 'Paper', icon: <FileText />, items: PAPERS.map((o) => ({ id: `paper-${o.value}`, ...o.name })) },
  'snap', 'zen', '-', 'fit-all', 'fit-width', '-', 'copy-image', 'export', 'print',
];

/** The menu of a right click, a long press or the menu key on the board. */
export function BoardMenu() {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const at = useCanvasMenu((st) => st.at);
  const close = useCanvasMenu((st) => st.close);
  const some = useEditor((st) => st.selection.length > 0);
  if (!at) return null;
  return (
    <ContextMenu
      at={at}
      onClose={close}
      label={some ? t('أوامر المحدد', 'Commands for the selection') : t('أوامر اللوحة', 'Board commands')}
      items={menuItems(some ? onElements(editor.getState()) : ON_PAPER, editor, env, lang, { hideDisabled: true })}
    />
  );
}
