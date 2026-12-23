'use client';

import { PenTool, X } from 'lucide-react';
import { Button, IconButton, Island, Segmented } from '@/components';
import { useI18n } from '@/i18n';
import { usePasteChoice, type PasteKind } from '../../clipboard';
import { useEditor } from '../../context';
import { usePenMode } from '../../pointer/pen-mode';
import s from './Chips.module.css';

const KINDS: Record<PasteKind, [ar: string, en: string]> = {
  table: ['جدول', 'Table'],
  notes: ['ملاحظات', 'Notes'],
  text: ['نص', 'Text'],
};

/** Short questions above the tools: what should the pasted words become, and is the stylus still in use. */
export function Chips({ className }: { className?: string }) {
  const { t } = useI18n();
  const choice = usePasteChoice();
  const pen = usePenMode();
  const canEdit = useEditor((st) => st.mode === 'edit');
  if (!canEdit || !(choice || pen.on)) return null;
  return (
    <div className={className}>
      {choice && (
        <Island className={s.chip} role="group" aria-label={t('طريقة اللصق', 'How to paste')}>
          <span className={s.label}>{t('اللصق كـ', 'Paste as')}</span>
          <Segmented
            label={t('اللصق كـ', 'Paste as')}
            value={choice.current}
            options={choice.options.map((value) => ({ value, label: t(...KINDS[value]) }))}
            onChange={choice.pick}
          />
          <IconButton label={t('تم', 'Done')} icon={<X />} onClick={choice.dismiss} side="top" />
        </Island>
      )}
      {!choice && pen.on && (
        <Island className={s.chip}>
          <PenTool className={s.icon} aria-hidden="true" />
          <span className={s.label}>{t('القلم يرسم والإصبع يحرّك اللوحة', 'The pen draws, a finger moves the board')}</span>
          <Button variant="ghost" onClick={() => pen.set(false)}>{t('الرسم بالإصبع', 'Draw with a finger')}</Button>
        </Island>
      )}
    </div>
  );
}
