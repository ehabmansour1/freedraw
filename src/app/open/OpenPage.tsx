'use client';

import { FolderOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type DragEvent } from 'react';
import { Button, LinkButton, toast } from '@/components';
import { useI18n } from '@/i18n';
import { MessagePage } from '@/pwa/MessagePage';
import { clearShared, readShared } from '@/pwa/shared';
import { keepStorage } from '@/pwa/storage';
import { boardFromFile, boardFromShare, problemOf, type Problem } from './to-board';
import s from './open.module.css';

/** Installed apps on Chromium get the files that the system wants opened. Not in the DOM types yet. */
interface LaunchQueue {
  setConsumer(consumer: (params: { files?: readonly FileSystemFileHandle[] }) => void): void;
}

const launchQueue = () => ('launchQueue' in window ? (window.launchQueue as LaunchQueue) : null);

type State = { at: 'idle' } | { at: 'opening' } | { at: 'failed'; name: string; problem: Problem } | { at: 'nothing' };

/**
 * Where files come in: opened from the desktop, shared by another app, dropped
 * here or picked. Every file becomes a board of its own.
 */
export function OpenPage() {
  const { t } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ at: 'idle' });
  const [over, setOver] = useState(false);

  /** replace: going back should not open the file a second time. */
  const show = (id: string) => router.replace(`/d/${id}`);

  async function open(files: readonly File[]) {
    if (!files.length) return;
    setState({ at: 'opening' });
    let last = '';
    for (const file of files) {
      try {
        last = await boardFromFile(file);
      } catch (error) {
        return setState({ at: 'failed', name: file.name, problem: problemOf(error) });
      }
    }
    void keepStorage();
    if (files.length === 1) return show(last);
    toast(t('فُتحت الملفات كلها', 'All files are open'), { tone: 'ok' });
    router.replace('/boards');
  }

  async function openShared() {
    setState({ at: 'opening' });
    let name = '';
    try {
      const shared = await readShared();
      name = shared?.files[0]?.name ?? '';
      // From the document: this runs before React has switched the prerendered Arabic page to English.
      const id = shared && (await boardFromShare(shared, document.documentElement.lang === 'en' ? 'en' : 'ar'));
      if (!id) return setState({ at: 'nothing' });
      await clearShared();
      void keepStorage();
      show(id);
    } catch (error) {
      setState({ at: 'failed', name, problem: problemOf(error) });
    }
  }

  const start = useEffectEvent(() => {
    if (new URLSearchParams(location.search).has('shared')) void openShared();
    launchQueue()?.setConsumer(({ files }) => {
      if (files?.length) void Promise.all(files.map((handle) => handle.getFile())).then(open);
    });
  });
  const started = useRef(false);
  useEffect(() => {
    // Development runs effects twice, and what was shared can be opened only once.
    if (started.current) return;
    started.current = true;
    start();
  }, []);

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void open([...e.dataTransfer.files]);
  }

  const reason = ({ name, problem }: { name: string; problem: Problem }) =>
    ({
      unsupported: t(`لا نعرف نوع الملف «${name}»، أو أنه تالف.`, `“${name}” is of a kind we do not know, or it is damaged.`),
      empty: t(`لا يوجد رسم في الملف «${name}».`, `There is no drawing in “${name}”.`),
      newer: t(
        `حُفظ الملف «${name}» بنسخة أحدث من رسم حُر. حدّث الصفحة ثم أعد المحاولة.`,
        `“${name}” was saved by a newer version of freedraw. Reload the page and try again.`,
      ),
      too_large: t(`الملف «${name}» أكبر مما نستطيع فتحه.`, `“${name}” is larger than we can open.`),
      storage: t(
        `لم نستطع حفظ «${name}» على هذا الجهاز. قد تكون مساحة التخزين ممتلئة.`,
        `“${name}” could not be saved on this device. The storage may be full.`,
      ),
    })[problem];

  const busy = state.at === 'opening';
  const [title, text] = {
    idle: [
      t('افتح ملف لوحة', 'Open a board file'),
      t(
        'اختر ملف freedraw أو Excalidraw أو صورة من جهازك، أو أفلته في أي مكان هنا.',
        'Choose a freedraw or Excalidraw file or a picture, or drop it anywhere here.',
      ),
    ],
    opening: [t('نفتح الملف', 'Opening the file'), t('ستظهر اللوحة بعد لحظة.', 'The board will appear in a moment.')],
    failed: [
      t('تعذّر فتح الملف', 'The file cannot be opened'),
      state.at === 'failed' ? reason({ ...state, name: state.name || t('ما شاركته', 'What you shared') }) : '',
    ],
    nothing: [
      t('لم يصل شيء', 'Nothing arrived'),
      t('أعد المشاركة من التطبيق الآخر، أو اختر الملف من هنا.', 'Share it again from the other app, or choose the file here.'),
    ],
  }[state.at];

  return (
    <div
      className={over ? s.over : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={drop}
    >
      <MessagePage live art={state.at === 'failed' ? 'tangled' : 'file'} title={title} text={text}>
        <Button variant="primary" size="l" icon={<FolderOpen />} busy={busy} onClick={() => input.current?.click()}>
          {t('اختيار ملف', 'Choose a file')}
        </Button>
        <LinkButton href="/boards" size="l">
          {t('لوحاتي', 'My boards')}
        </LinkButton>
      </MessagePage>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".freedraw,.excalidraw,.json,.html,.svg,image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // Lets the same file be chosen again after an error.
          e.target.value = '';
          void open(files);
        }}
      />
    </div>
  );
}
