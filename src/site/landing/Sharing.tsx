'use client';

import { Download } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button';
import { toast } from '@/components/toast';
import type { El } from '@/engine/types';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { InstallButton } from '@/pwa';
import { Cursor } from './Cursor';
import { Drawn } from './Drawn';
import { mirrorSketch, sharingSketches } from './drawings';
import { sceneOfPage } from './ink';
import s from './Sharing.module.css';

const VIEW = { w: 320, h: 184 };

/** Three ways a board reaches other people, each with something to try. */
export function Sharing() {
  const { t, lang } = useI18n();
  const art = useMemo(() => sharingSketches(lang), [lang]);
  return (
    <ul className={s.ways}>
      <Way
        els={art.link}
        title={t('برابط واحد', 'With one link')}
        text={t('للمشاهدة أو للتعديل. ترون مؤشرات بعضكم وأنتم ترسمون معًا.', 'To view or to edit. You see each other’s cursors while you draw together.')}
        over={
          <>
            <Cursor name={t('سلمى', 'Salma')} color="#1971c2" className={s.first} />
            <Cursor name={t('يوسف', 'Yousef')} color="#c2255c" className={s.second} />
          </>
        }
      />
      <Way
        els={art.file}
        title={t('ملف يفتح في كل مكان', 'A file that opens anywhere')}
        text={t('صفحة HTML واحدة تتحرك وتكبّر وتبدّل اللغة، بلا إنترنت ولا تطبيق.', 'One HTML page that moves, zooms and switches language, with no connection and no app.')}
        action={<ExampleFile />}
      />
      <Way
        els={art.offline}
        title={t('وبلا إنترنت', 'And offline')}
        text={t('ثبّتها على جهازك وارسم في أي مكان. تُرفع تغييراتك وحدها عند عودة الاتصال.', 'Install it and draw anywhere. Your changes are uploaded by themselves when the connection is back.')}
        action={<InstallButton />}
      />
    </ul>
  );
}

interface WayProps {
  els: El[];
  title: string;
  text: string;
  over?: ReactNode;
  action?: ReactNode;
}

function Way({ els, title, text, over, action }: WayProps) {
  const { lang } = useI18n();
  return (
    <li className={s.way}>
      <svg viewBox={`${lang === 'ar' ? -VIEW.w : 0} 0 ${VIEW.w} ${VIEW.h}`} className={s.art} aria-hidden="true">
        <Drawn els={els} lang={lang} />
        {/* Cursors move in the plain space of the picture, whatever the language. */}
        <g transform={lang === 'ar' ? `translate(${-VIEW.w} 0)` : undefined}>{over}</g>
      </svg>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </li>
  );
}

function ExampleFile() {
  const { t, lang } = useI18n();
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { download, exportHtml } = await import('@/export');
      const title = t('رحلة الطلب', 'Journey of an order');
      download(await exportHtml(sceneOfPage(mirrorSketch(lang, true), lang, title), { lang, theme }), title);
    } catch {
      toast(t('تعذّر تجهيز الملف. حاول مرة أخرى.', 'The file could not be made. Try again.'), { tone: 'error' });
    }
    setBusy(false);
  };
  return (
    <Button icon={<Download />} busy={busy} onClick={() => void save()}>
      {t('نزّل مثالًا', 'Download an example')}
    </Button>
  );
}
