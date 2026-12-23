'use client';

import type { ReactNode } from 'react';
import { Island, Kbd } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor } from '../../context';
import type { Tool } from '../../store';
import { CommandButton } from './use-command';
import s from './Hint.module.css';

type T = ReturnType<typeof useI18n>['t'];

/** One sentence for each tool: what to do next, never more. */
const TIPS: Record<Exclude<Tool, 'select'>, [ar: string, en: string]> = {
  hand: ['اسحب لتحريك اللوحة', 'Drag to move the board'],
  lasso: ['ارسم حول العناصر لتحديدها', 'Draw around things to select them'],
  shape: ['اسحب لترسم الشكل، ومع Shift تتساوى أضلاعه', 'Drag to draw. Hold Shift for equal sides'],
  line: ['اسحب من عنصر إلى آخر ليرتبطا', 'Drag from one element to another to connect them'],
  pen: ['ارسم أو اكتب كما على الورق', 'Draw or write as on paper'],
  text: ['انقر حيث تريد أن تكتب', 'Click where you want to write'],
  note: ['انقر حيث تريد الملاحظة', 'Click where you want the note'],
  frame: ['اسحب حول العناصر لتجمعها في إطار', 'Drag around things to frame them'],
  eraser: ['مرّر الممحاة على ما تريد مسحه', 'Rub over what you want to erase'],
  laser: ['أشر إلى ما تشرحه، ويختفي الأثر وحده', 'Point at what you explain. The trace fades by itself'],
};

function selectTip(t: T, count: number): ReactNode {
  const mod = <Kbd keys="Mod" />;
  if (count === 1) return <>{t('نقرتان لتعديل النص، و', 'Double-click to edit the text, ')}{mod}{t(' مع سهم لإضافة عنصر متصل', ' and an arrow key to add a connected element')}</>;
  if (count) return t('اسحب لتحريك المحدد معًا', 'Drag to move the selection together');
  return <>{t('مرّر لتحريك اللوحة، ومع ', 'Scroll to move the board, with ')}{mod}{t(' للتكبير', ' to zoom')}</>;
}

export function Hint({ className }: { className?: string }) {
  const { t } = useI18n();
  const { tool, count, readOnly } = useEditor((st) => ({ tool: st.tool, count: st.selection.length, readOnly: st.mode !== 'edit' }));
  return (
    <Island className={className}>
      <CommandButton id="help" side="top" />
      <p className={s.tip}>{tool === 'select' || readOnly ? selectTip(t, readOnly ? 0 : count) : t(...TIPS[tool])}</p>
    </Island>
  );
}
