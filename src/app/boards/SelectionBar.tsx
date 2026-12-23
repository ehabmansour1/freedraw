'use client';

import { Download, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { IconButton, Island, Separator } from '@/components';
import { useI18n } from '@/i18n';
import type { BoardItem } from '@/sync/boards';
import type { BoardActions } from './use-board-actions';
import s from './boards.module.css';

/** What can be done with all picked boards at once. */
export function SelectionBar({ picked, actions, onClear }: { picked: BoardItem[]; actions: BoardActions; onClear: () => void }) {
  const { t } = useI18n();
  if (!picked.length) return null;
  const run = (action: Promise<unknown>) => {
    onClear();
    void action;
  };
  const allStarred = picked.every((b) => b.starred);
  const trashed = picked[0].trashedAt !== null;
  return (
    <Island className={s.bar} role="toolbar" aria-label={t('اللوحات المحددة', 'Selected boards')}>
      <span className={s.picked} role="status">
        {t(`المحدد: ${picked.length}`, `${picked.length} selected`)}
      </span>
      <Separator />
      {trashed ? (
        <IconButton side="top" label={t('استعادة', 'Restore')} icon={<RotateCcw />} onClick={() => run(actions.restore(picked))} />
      ) : (
        <>
          <IconButton
            side="top"
            label={allStarred ? t('إزالة من المفضلة', 'Remove from favourites') : t('إضافة إلى المفضلة', 'Add to favourites')}
            icon={<Star />}
            onClick={() => run(actions.star(picked, !allStarred))}
          />
          <IconButton side="top" label={t('تنزيل', 'Download')} icon={<Download />} onClick={() => run(actions.download(picked))} />
        </>
      )}
      <IconButton
        side="top"
        label={trashed ? t('حذف نهائي', 'Delete for good') : t('نقل إلى المهملات', 'Move to the trash')}
        icon={<Trash2 />}
        onClick={() => run(trashed ? actions.remove(picked) : actions.trash(picked))}
      />
      <Separator />
      <IconButton side="top" label={t('إلغاء التحديد', 'Clear the selection')} icon={<X />} onClick={onClear} />
    </Island>
  );
}
