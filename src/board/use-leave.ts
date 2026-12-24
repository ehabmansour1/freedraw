import { useRouter } from 'next/navigation';
import { useCallback, useRef } from 'react';
import { confirmDialog, toast } from '@/components';
import type { Editor } from '@/editor/store';
import { useI18n } from '@/i18n';
import { counted } from '@/site/count';
import { createBoard } from '@/sync/boards';
import { copyTitle } from '@/sync/copy-title';
import type { SyncHandle } from '@/sync/session';
import { PICTURES } from './nouns';
import { wholeScene } from './whole-scene';

/** Ways from an open board to another page. */

/** Goes to another page, and asks first when the drawing would not survive that. */
export function useLeave(handle: SyncHandle): (path: string) => Promise<void> {
  const { t } = useI18n();
  const router = useRouter();
  return useCallback(async (path) => {
    const sure =
      handle.mayClose() ||
      (await confirmDialog({
        title: t('هل تغادر اللوحة؟', 'Leave the board?'),
        text: t('ما رسمته موجود في هذه الصفحة فقط، ويضيع حين تُغلق. نزّل نسخة منه أولًا.', 'What you drew exists on this page only and is lost when the page is closed. Download a copy first.'),
        confirm: t('غادر دون نسخة', 'Leave without a copy'),
        cancel: t('ابقَ في اللوحة', 'Stay on the board'),
        danger: true,
      }));
    if (sure) router.push(path);
  }, [handle, router, t]);
}

/** Copies the board into one's own boards, with all its pictures, and opens the copy. */
export function useCopy(editor: Editor, boardId: string, shareToken?: string): () => Promise<void> {
  const { t } = useI18n();
  const router = useRouter();
  const busy = useRef(false);
  return useCallback(async () => {
    // Pictures can take a while on a slow line, and a second press would make a second copy.
    if (busy.current) return;
    busy.current = true;
    const patience = setTimeout(() => toast(t('ننسخ اللوحة مع صورها', 'Copying the board with its pictures')), 800);
    try {
      const { scene, missing } = await wholeScene(editor, { boardId, shareToken });
      router.push(`/d/${await createBoard({ title: copyTitle(scene.title), scene })}`);
      if (missing) {
        toast(t(`أُضيفت نسخة إلى لوحاتك، وتنقصها ${counted(missing, 'ar', PICTURES)} من صورها.`, `A copy was added to your boards, but ${counted(missing, 'en', PICTURES)} could not be fetched.`), { tone: 'error' });
      } else toast(t('أُضيفت نسخة إلى لوحاتك', 'A copy was added to your boards'), { tone: 'ok' });
    } catch {
      toast(t('تعذّر إنشاء النسخة. حاول مرة أخرى.', 'The copy could not be made. Try again.'), { tone: 'error' });
    }
    clearTimeout(patience);
    busy.current = false;
  }, [editor, boardId, shareToken, router, t]);
}
