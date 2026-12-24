'use client';

import { FolderOpen, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type DragEvent } from 'react';
import { Button, LinkButton, toast } from '@/components';
import { pick } from '@/engine/theme';
import type { Bi } from '@/engine/types';
import { useI18n } from '@/i18n';
import { isInstalled } from '@/pwa/install';
import { MessagePage } from '@/pwa/MessagePage';
import { clearShared, readShared, type Shared } from '@/pwa/shared';
import { keepStorage } from '@/pwa/storage';
import { boardFromFile, boardFromShare, detailOf, isPicture, problemOf, type Problem } from './to-board';
import s from './open.module.css';

/** Installed apps on Chromium get the files that the system wants opened. Not in the DOM types yet. */
interface LaunchQueue {
  setConsumer(consumer: (params: { files?: readonly FileSystemFileHandle[] }) => void): void;
}

const launchQueue = () => ('launchQueue' in window ? (window.launchQueue as LaunchQueue) : null);

interface Failed {
  at: 'failed';
  name: string;
  problem: Problem;
  /** Says more than the kind of problem does. */
  detail?: Bi;
}
const failed = (name: string, error: unknown): Failed => ({ at: 'failed', name, problem: problemOf(error), detail: detailOf(error) });

type State = { at: 'idle' } | { at: 'asking'; shared: Shared } | { at: 'opening' } | Failed | { at: 'nothing' };

/**
 * Where files come in: opened from the desktop, shared by another app, dropped
 * here or picked. Every file becomes a board of its own.
 */
export function OpenPage() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ at: 'idle' });
  const [over, setOver] = useState(false);
  /** False once the person has gone on to another page: a file that took long must not take them away from it. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  /** replace: going back should not open the file a second time. */
  const show = (id: string) => {
    if (here.current) router.replace(`/d/${id}`);
    else toast(t('أضفنا اللوحة إلى لوحاتك', 'The board was added to your boards'), { tone: 'ok' });
  };

  /** False when a file could not be opened. */
  async function open(files: readonly File[]): Promise<boolean> {
    if (!files.length) return false;
    setState({ at: 'opening' });
    let last = '';
    for (const file of files) {
      try {
        last = await boardFromFile(file);
      } catch (error) {
        setState(failed(file.name, error));
        return false;
      }
    }
    void keepStorage();
    if (files.length === 1) show(last);
    else {
      toast(t('فُتحت الملفات كلها', 'All files are open'), { tone: 'ok' });
      if (here.current) router.replace('/boards');
    }
    return true;
  }

  async function openShared(shared: Shared) {
    // Pictures share one board. Anything else is a board of its own, one for each file.
    if (shared.files.length > 1 && !shared.files.every(isPicture)) {
      if (await open(shared.files)) await clearShared();
      return;
    }
    setState({ at: 'opening' });
    try {
      // From the document: this may run before React has switched the prerendered Arabic page to English.
      const id = await boardFromShare(shared, document.documentElement.lang === 'en' ? 'en' : 'ar');
      if (!id) return setState({ at: 'nothing' });
      await clearShared();
      void keepStorage();
      show(id);
    } catch (error) {
      setState(failed(shared.files[0]?.name ?? '', error));
    }
  }

  /** Apps share with the installed app. In a tab of the browser any page can have sent this, so the person decides. */
  async function takeShared() {
    setState({ at: 'opening' });
    // Nothing can be read where the browser blocks storage.
    const shared = await readShared().catch(() => null);
    if (!shared) setState({ at: 'nothing' });
    else if (isInstalled()) await openShared(shared);
    else setState({ at: 'asking', shared });
  }

  function decline() {
    void clearShared();
    router.replace('/boards');
  }

  const start = useEffectEvent(() => {
    if (new URLSearchParams(location.search).has('shared')) void takeShared();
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
    if (state.at !== 'opening') void open([...e.dataTransfer.files]);
  }

  const reason = ({ name, problem, detail }: Failed) => {
    // The name stands apart, so that a Latin one does not turn the sentence around.
    if (detail) return `\u2068${name}\u2069: ${pick(detail, lang)}`;
    return {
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
    }[problem];
  };

  const busy = state.at === 'opening';
  const [title, text] = {
    idle: [
      t('افتح ملف لوحة', 'Open a board file'),
      t(
        'اختر ملف freedraw أو Excalidraw أو PDF أو صورة من جهازك، أو أفلته في أي مكان هنا.',
        'Choose a freedraw, Excalidraw or PDF file or a picture, or drop it anywhere here.',
      ),
    ],
    asking: [
      t('هل نفتح ما وصل؟', 'Open what arrived?'),
      t('أرسلته صفحة أو تطبيق آخر. لن نحفظ شيئًا قبل موافقتك.', 'Another page or app sent this. Nothing is saved until you agree.'),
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
        {state.at === 'asking' ? (
          <>
            <Arrived shared={state.shared} />
            <Button variant="primary" size="l" icon={<Plus />} onClick={() => void openShared(state.shared)}>
              {t('افتحها لوحةً جديدة', 'Open it as a new board')}
            </Button>
            <Button size="l" onClick={decline}>
              {t('تجاهلها', 'Ignore it')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" size="l" icon={<FolderOpen />} busy={busy} onClick={() => input.current?.click()}>
              {t('اختيار ملف', 'Choose a file')}
            </Button>
            <LinkButton href="/boards" size="l">
              {t('لوحاتي', 'My boards')}
            </LinkButton>
          </>
        )}
      </MessagePage>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".freedraw,.excalidraw,.json,.html,.svg,.pdf,image/png,image/jpeg,image/webp"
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

/** What another page or app sent, in its own words. */
function Arrived({ shared }: { shared: Shared }) {
  return (
    <ul className={s.arrived}>
      {[shared.title, shared.text, shared.url, ...shared.files.map((file) => file.name)].filter(Boolean).map((line, i) => (
        <li key={i} dir="auto">
          {line}
        </li>
      ))}
    </ul>
  );
}
