'use client';

import { Copy, Download, ExternalLink, Pencil, RotateCcw, Star, StarOff, Trash2, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { confirmDialog, toast, type MenuItem } from '@/components';
import { useI18n } from '@/i18n';
import { deleteBoard, duplicateBoard, loadScene, restoreBoard, starBoard, trashBoard, type BoardItem } from '@/sync/boards';
import { BOARDS, BOARDS_OBJECT, counted } from '@/site/count';

export const boardPath = (id: string) => `/d/${id}`;

/** What can be done with one board or several. Each action says how it went. */
export function useBoardActions(o: { rename: (id: string) => void; share: (board: BoardItem) => void }) {
  const { t, lang } = useI18n();
  const router = useRouter();

  const nameOf = (b: BoardItem) => b.title || t('لوحة بلا عنوان', 'Untitled board');
  const several = (list: BoardItem[], noun = BOARDS) => (list.length === 1 ? `«${nameOf(list[0])}»` : counted(list.length, lang, noun));

  /** Runs an action on every board. False when at least one of them failed. */
  const each = async (list: BoardItem[], action: (id: string) => Promise<unknown>) => {
    const results = await Promise.allSettled(list.map((b) => action(b.id)));
    const failed = results.some((r) => r.status === 'rejected');
    if (failed) toast(t('لم يكتمل ذلك. حاول مرة أخرى.', 'That did not finish. Try again.'), { tone: 'error' });
    return !failed;
  };

  const star = (list: BoardItem[], on: boolean) => each(list, (id) => starBoard(id, on));

  const restore = async (list: BoardItem[]) => {
    if (await each(list, restoreBoard)) toast(t(`عادت ${several(list)} إلى لوحاتك`, `${several(list)} restored`));
  };

  const trash = async (list: BoardItem[]) => {
    if (!(await each(list, trashBoard))) return;
    toast(t(`نُقلت ${several(list)} إلى المهملات`, `${several(list)} moved to the trash`), {
      action: { label: t('تراجع', 'Undo'), run: () => void each(list, restoreBoard) },
    });
  };

  const remove = async (list: BoardItem[]) => {
    const sure = await confirmDialog({
      title: t(`حذف ${several(list, BOARDS_OBJECT)} نهائيًا؟`, `Delete ${several(list)} for good?`),
      text: t('لا يمكن استعادتها بعد ذلك، وتتوقف روابط مشاركتها.', 'This cannot be undone, and share links stop working.'),
      confirm: t('حذف نهائي', 'Delete for good'),
      danger: true,
    });
    if (sure && (await each(list, deleteBoard))) toast(t(`حُذفت ${several(list)}`, `${several(list)} deleted`));
  };

  const duplicate = async (list: BoardItem[]) => {
    if (await each(list, duplicateBoard)) toast(t(`نُسخت ${several(list)}`, `${several(list)} duplicated`), { tone: 'ok' });
  };

  const download = async (list: BoardItem[]) => {
    const files = await import('@/export');
    await each(list, async (id) => {
      const scene = await loadScene(id);
      if (!scene) throw new Error('board not found');
      files.download(files.exportFile(scene), nameOf(list.find((b) => b.id === id)!));
    });
  };

  const menu = (b: BoardItem, select: () => void): MenuItem[] => {
    const choose: MenuItem = { id: 'select', label: t('تحديد', 'Select'), onSelect: select };
    if (b.trashedAt) {
      return [
        { id: 'restore', label: t('استعادة', 'Restore'), icon: <RotateCcw />, onSelect: () => void restore([b]) },
        choose,
        { separator: true },
        { id: 'delete', label: t('حذف نهائي', 'Delete for good'), icon: <Trash2 />, danger: true, onSelect: () => void remove([b]) },
      ];
    }
    return [
      { id: 'open', label: t('فتح', 'Open'), icon: <ExternalLink />, onSelect: () => router.push(boardPath(b.id)) },
      { id: 'rename', label: t('تغيير الاسم', 'Rename'), icon: <Pencil />, shortcut: 'F2', onSelect: () => o.rename(b.id) },
      b.starred
        ? { id: 'star', label: t('إزالة من المفضلة', 'Remove from favourites'), icon: <StarOff />, onSelect: () => void star([b], false) }
        : { id: 'star', label: t('إضافة إلى المفضلة', 'Add to favourites'), icon: <Star />, onSelect: () => void star([b], true) },
      { id: 'share', label: t('مشاركة', 'Share'), icon: <Users />, onSelect: () => o.share(b) },
      { id: 'duplicate', label: t('إنشاء نسخة', 'Duplicate'), icon: <Copy />, onSelect: () => void duplicate([b]) },
      { id: 'download', label: t('تنزيل', 'Download'), icon: <Download />, onSelect: () => void download([b]) },
      choose,
      { separator: true },
      { id: 'trash', label: t('نقل إلى المهملات', 'Move to the trash'), icon: <Trash2 />, shortcut: 'Delete', danger: true, onSelect: () => void trash([b]) },
    ];
  };

  return { nameOf, star, restore, trash, remove, download, menu };
}

export type BoardActions = ReturnType<typeof useBoardActions>;
