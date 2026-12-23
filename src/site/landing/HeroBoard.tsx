'use client';

import { Check, Eraser, Pencil, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@/components/Button';
import { cx } from '@/components/cx';
import { IconButton } from '@/components/IconButton';
import { Island } from '@/components/Island';
import { Segmented } from '@/components/Segmented';
import { toast } from '@/components/toast';
import { themed } from '@/engine/theme';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { createBoard } from '@/sync/boards';
import { Drawn } from './Drawn';
import { heroHint, heroSketch } from './drawings';
import { sceneOfPage } from './ink';
import { useCoarse, useWideHero } from './media';
import { usePad } from './use-pad';
import s from './HeroBoard.module.css';

const INKS = ['#1e1e1e', '#1971c2', '#e03131', '#2f9e44'];
const WIDTH = 4;

/** The home page is a sheet of paper: the engine draws on it once, and then it belongs to the visitor. */
export function HeroBoard() {
  const { t, lang } = useI18n();
  const { theme } = useTheme();
  const router = useRouter();
  const wide = useWideHero();
  const coarse = useCoarse();
  const svg = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState(INKS[1]);
  const [fingers, setFingers] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = useMemo(() => heroSketch(lang, wide), [lang, wide]);
  const hint = useMemo(() => (wide ? heroHint(lang) : []), [lang, wide]);
  const pad = usePad({ svg, first, nib: tool === 'eraser' ? 'eraser' : { mode: 'pen', color: tool, width: WIDTH }, hold: true, touch: fingers });
  const drawnByUs = useMemo(() => new Set([...first, ...hint].map((e) => e.id)), [first, hint]);
  const armed = !coarse || fingers;

  const goOn = async () => {
    setBusy(true);
    try {
      const id = await createBoard({ lang, scene: sceneOfPage(pad.els, lang, t('رسمتي الأولى', 'My first drawing')) });
      router.push(`/d/${id}`);
    } catch {
      setBusy(false);
      toast(t('تعذّر حفظ الرسمة على هذا الجهاز. حاول مرة أخرى.', 'The drawing could not be saved on this device. Try again.'), { tone: 'error' });
    }
  };

  const tools = [
    ...INKS.map((color, i) => ({
      value: color,
      label: [t('قلم أسود', 'Black pen'), t('قلم أزرق', 'Blue pen'), t('قلم أحمر', 'Red pen'), t('قلم أخضر', 'Green pen')][i],
      icon: <Pencil className={s.pen} style={{ '--drawn': themed(color, theme), '--picked': color } as CSSProperties} />,
    })),
    { value: 'eraser', label: t('ممحاة', 'Eraser'), icon: <Eraser /> },
  ];

  return (
    <div className={cx(s.board, armed && s.armed, tool === 'eraser' && s.erasing)} {...pad.handlers}>
      <svg ref={svg} viewBox="0 0 100 100" className={s.origin} role="img" aria-label={t('رسمة عملية: فكرة تُرسم معًا، ثم تُنفّذ', 'Sketch of a process: an idea is drawn together, then built')}>
        <Drawn els={pad.els} lang={lang} animate={drawnByUs} />
        {!pad.touched && <Drawn els={hint} lang={lang} animate={drawnByUs} step={900} />}
      </svg>
      <Island className={s.tools} role="group" aria-label={t('أدوات الرسم', 'Drawing tools')}>
        {armed ? (
          <>
            <Segmented compact label={t('القلم', 'Pen')} value={tool} onChange={setTool} options={tools} />
            <IconButton side="top" label={t('تراجع', 'Undo')} icon={<Undo2 />} disabled={!pad.touched} onClick={pad.undo} />
            {coarse && <IconButton side="top" label={t('إنهاء الرسم', 'Stop drawing')} icon={<Check />} onClick={() => setFingers(false)} />}
            {pad.touched && (
              <Button variant="primary" className={s.go} busy={busy} onClick={() => void goOn()}>
                {t('أكمل الرسم في لوحتك', 'Go on in your own board')}
              </Button>
            )}
          </>
        ) : (
          <Button variant="ghost" icon={<Pencil />} onClick={() => setFingers(true)}>
            {t('ارسم هنا بإصبعك', 'Draw here with your finger')}
          </Button>
        )}
      </Island>
    </div>
  );
}
