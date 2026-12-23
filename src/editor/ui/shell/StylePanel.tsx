'use client';

import { Island } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor } from '../../context';
import { selected } from '../../store';
import { styleValues } from './style-values';
import { ColorRows, LineRows, LookRows, PenRow, StatusRow, TextRows } from './StyleRows';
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

const ALIGN = ['align-start', 'align-center', 'align-end', 'align-top', 'align-middle', 'align-bottom', 'distribute-x', 'distribute-y'];
const ORDER = ['order-front', 'order-forward', 'order-backward', 'order-back', 'group', 'ungroup', 'tidy', 'wrap-frame'];
const MORE = ['duplicate', 'link', 'badge', 'lock', 'delete'];

function ArrangeRows() {
  const { t } = useI18n();
  const { many, lang } = useEditor((st) => ({ many: st.selection.length > 1, lang: st.viewLang }));
  return (
    <div className={s.arrange} role="group" aria-label={t('الترتيب', 'Arrange')} data-board={lang}>
      {many && <div>{ALIGN.map((id) => <CommandButton key={id} id={id} />)}</div>}
      <div>{ORDER.map((id) => <CommandButton key={id} id={id} hide={!id.startsWith('order')} />)}</div>
      <div>{MORE.map((id) => <CommandButton key={id} id={id} hide={id !== 'delete'} />)}</div>
    </div>
  );
}
