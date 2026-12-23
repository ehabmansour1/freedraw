'use client';

import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components';
import { useI18n } from '@/i18n';
import s from './Outline.module.css';

interface TitleProps {
  title: string;
  /** Shown instead of an empty title. */
  fallback: string;
  onOpen: () => void;
  /** Left out for readers. */
  onRename?: (title: string) => void;
}

/** Name of a slide or heading: press to go there, press the pencil or F2 to rename. */
export function Title({ title, fallback, onOpen, onRename }: TitleProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null && onRename) {
    const save = () => {
      setDraft(null);
      if (draft.trim() !== title) onRename(draft.trim());
    };
    return (
      <input
        className={s.input}
        dir="auto"
        value={draft}
        aria-label={t('العنوان', 'Title')}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') save();
          else if (e.key === 'Escape') setDraft(null);
          else return;
          e.stopPropagation();
        }}
      />
    );
  }
  return (
    <>
      <button
        type="button"
        className={s.title}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'F2' && onRename) setDraft(title);
        }}
      >
        <span dir="auto">{title || fallback}</span>
      </button>
      {onRename && (
        <IconButton label={t('تغيير العنوان', 'Rename')} icon={<Pencil />} className={s.small} onClick={() => setDraft(title)} />
      )}
    </>
  );
}
