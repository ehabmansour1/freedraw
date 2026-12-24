'use client';

import { Island } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor } from '../../context';
import { selected } from '../../store';
import { styleValues } from './style-values';
import { ColorRows, LineRows, LookRows, PartRows, PenRow, StatusRow, TextRows } from './StyleRows';
import { CommandButton } from './use-command';
import s from './StylePanel.module.css';

/** How the selection looks, or what the next element will look like. Shows only what applies. */
export function StylePanel({ className }: { className?: string }) {
  const { t } = useI18n();
  const values = useStyleValues();
  if (!values) return null;
  return (
    <Island as="section" column aria-label={values.brush ? t('شكل ما سترسمه', 'Look of new elements') : t('شكل المحدد', 'Look of the selection')} className={className}>
      <StyleRows />
    </Island>
  );
}

export function useStyleValues() {
  const list = useEditor(selected);
  const { tool, brush, mode } = useEditor((st) => ({ tool: st.tool, brush: st.brush, mode: st.mode }));
  return mode === 'edit' ? styleValues({ tool, brush }, list) : null;
}

/** The rows alone, for the panel at the side and for the sheet on a phone. */
export function StyleRows() {
  const values = useStyleValues();
  if (!values) return null;
  return (
    <div className={s.rows}>
      {!values.brush && <PartRows />}
      <StatusRow values={values} />
      <PenRow values={values} />
      <LineRows values={values} />
      <ColorRows values={values} />
      <LookRows values={values} />
      <TextRows values={values} />
      {!values.brush && <ArrangeRows />}
    </div>
  );
}

const SIDES = ['align-start', 'align-center', 'align-end'];
const ALIGN = ['align-top', 'align-middle', 'align-bottom', 'distribute-x', 'distribute-y'];
const ORDER = ['order-front', 'order-forward', 'order-backward', 'order-back', 'group', 'ungroup', 'tidy', 'wrap-frame'];
const MORE = ['duplicate', 'link', 'badge', 'lock', 'delete'];

function ArrangeRows() {
  const { t, lang } = useI18n();
  const { many, board } = useEditor((st) => ({ many: st.selection.length > 1, board: st.viewLang }));
  // The button that lines up on the left is the left one, also when the interface reads the other way than the board.
  const sides = lang === board ? SIDES : [...SIDES].reverse();
  return (
    <div className={s.arrange} role="group" aria-label={t('الترتيب', 'Arrange')}>
      {many && <div>{[...sides, ...ALIGN].map((id) => <CommandButton key={id} id={id} />)}</div>}
      <div>{ORDER.map((id) => <CommandButton key={id} id={id} hide={!id.startsWith('order')} />)}</div>
      <div>{MORE.map((id) => <CommandButton key={id} id={id} hide={id !== 'delete'} />)}</div>
    </div>
  );
}
