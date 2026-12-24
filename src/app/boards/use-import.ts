'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from '@/components';
import { pick } from '@/engine/theme';
import { useI18n } from '@/i18n';
import { createBoard } from '@/sync/boards';
import { BOARDS_OBJECT, counted } from '@/site/count';
import type { ImportProblem } from '@/export';
import { boardPath } from './use-board-actions';

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

/** Makes a board out of every file that is chosen or dropped anywhere on the page. */
export function useImport(): { dropping: boolean; busy: boolean; take: (files: Iterable<File>) => Promise<void> } {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [dropping, setDropping] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Entering a child also leaves its parent, so the page counts. */
  const depth = useRef(0);
  /** False once the person has gone on to another page: a file that took long must not take them away from it. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const why: Record<ImportProblem, string> = {
    unsupported: t('لا نعرف هذا النوع. جرّب ملف ‎.freedraw أو Excalidraw أو PDF أو صورة.', 'This kind of file is not known. Try a .freedraw, Excalidraw or PDF file or a picture.'),
    empty: t('الملف سليم لكنه فارغ.', 'The file is fine but there is nothing in it.'),
    newer: t('أُنشئ الملف بإصدار أحدث. حدّث الصفحة وحاول مرة أخرى.', 'The file was made with a newer version. Reload the page and try again.'),
    too_large: t('الملف أكبر من أن نفتحه هنا.', 'The file is too large to open here.'),
  };

  const take = async (files: Iterable<File>) => {
    const list = [...files];
    if (!list.length || busy) return;
    setBusy(true);
    const { importAny, ImportError } = await import('@/export');
    const made: string[] = [];
    for (const file of list) {
      try {
        const scene = await importAny(file);
        made.push(await createBoard({ scene, title: scene.title || file.name.replace(/\.[^.]+$/, ''), lang: scene.settings.baseLang }));
      } catch (error) {
        const reason = error instanceof ImportError ? (error.detail ? pick(error.detail, lang) : why[error.problem]) : t('تعذّرت قراءة الملف.', 'The file could not be read.');
        // Isolated, so that a Latin file name does not turn the sentence around.
        toast(`\u2068${file.name}\u2069: ${reason}`, { tone: 'error' });
      }
    }
    setBusy(false);
    if (list.length === 1 && made.length && here.current) return router.push(boardPath(made[0]));
    if (made.length) toast(t(`أضفنا ${counted(made.length, 'ar', BOARDS_OBJECT)}`, `Added ${counted(made.length, 'en', BOARDS_OBJECT)}`), { tone: 'ok' });
  };
  const drop = useEffectEvent((files: File[]) => void take(files));

  useEffect(() => {
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDropping(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Without this the browser opens the file instead.
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
    };
    const leave = (e: DragEvent) => {
      if (hasFiles(e) && --depth.current <= 0) setDropping(false);
    };
    const end = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDropping(false);
      drop([...e.dataTransfer!.files]);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', end);
    };
  }, []);

  return { dropping, busy, take };
}
