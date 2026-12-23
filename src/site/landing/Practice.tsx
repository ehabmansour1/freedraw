'use client';

import { Check, Pencil, RotateCcw, Undo2 } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { cx } from '@/components/cx';
import { IconButton } from '@/components/IconButton';
import { INK, themed } from '@/engine/theme';
import { baseline, SCRIPT_BASE, SCRIPT_GUIDES, SCRIPT_ROW } from '@/engine/render/paper';
import type { El } from '@/engine/types';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { Drawn } from './Drawn';
import { reedWord, shapeHint } from './drawings';
import type { Nib } from './ink';
import { useCoarse } from './media';
import { usePad } from './use-pad';
import s from './pieces.module.css';

const PEN: Nib = { mode: 'pen', color: INK, width: 4 };
const REED: Nib = { mode: 'reed', color: INK, width: 6 };
const NOTHING: El[] = [];

/** Rough strokes become clean shapes when the pen rests. */
export function ShapePad() {
  const { t, lang } = useI18n();
  const hint = useMemo(() => shapeHint(lang), [lang]);
  const left = lang === 'ar' ? -340 : 0;
  return (
    <SmallPad
      label={t('ورقة لتجربة الأشكال', 'Paper for trying shapes')}
      box={[left, 0, 340, 274]}
      nib={PEN}
      hold
      first={hint}
      paper="grid"
    />
  );
}

/** The flat nib on the ruled sheet of a calligraphy copybook. */
export function ReedPad() {
  const { t } = useI18n();
  const word = useMemo(() => reedWord(1.5, 254, 62), []);
  return <SmallPad label={t('ورقة لتجربة قلم القصبة', 'Paper for trying the reed pen')} box={[0, 0, 520, 300]} nib={REED} first={word} paper="script" />;
}

interface SmallPadProps {
  label: string;
  box: [x: number, y: number, w: number, h: number];
  nib: Nib;
  hold?: boolean;
  first?: El[];
  paper: 'grid' | 'script';
}

function SmallPad({ label, box, nib, hold, first = NOTHING, paper }: SmallPadProps) {
  const { t, lang } = useI18n();
  const svg = useRef<SVGSVGElement>(null);
  const coarse = useCoarse();
  const [fingers, setFingers] = useState(false);
  const pad = usePad({ svg, first, nib, hold, touch: fingers });
  const armed = !coarse || fingers;
  return (
    <div className={s.pad}>
      <svg ref={svg} viewBox={box.join(' ')} className={cx(s.sheet, armed && s.armed)} role="img" aria-label={label} {...pad.handlers}>
        {/* Catches the pointer everywhere, not only on lines. */}
        <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="transparent" />
        <Ruling paper={paper} box={box} />
        <Drawn els={pad.els} lang={lang} />
      </svg>
      <div className={s.under}>
        {armed ? (
          <>
            <IconButton label={t('تراجع', 'Undo')} icon={<Undo2 />} disabled={!pad.touched} onClick={pad.undo} />
            <IconButton label={t('ورقة جديدة', 'New sheet')} icon={<RotateCcw />} disabled={!pad.touched} onClick={pad.clear} />
            {coarse && <IconButton label={t('إنهاء الرسم', 'Stop drawing')} icon={<Check />} onClick={() => setFingers(false)} />}
          </>
        ) : (
          <Button variant="ghost" icon={<Pencil />} onClick={() => setFingers(true)}>
            {t('جرّب بإصبعك', 'Try with your finger')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The papers of the editor, as lines of an SVG. */
function Ruling({ paper, box: [x, y, w, h] }: { paper: 'grid' | 'script'; box: [number, number, number, number] }) {
  const { theme } = useTheme();
  const id = useId();
  if (paper === 'grid') {
    return (
      <>
        <pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="var(--dot)" />
        </pattern>
        <rect x={x} y={y} width={w} height={h} fill={`url(#${id})`} />
      </>
    );
  }
  const base = baseline(theme);
  const rows = Array.from({ length: Math.floor((h + 12) / SCRIPT_ROW) }, (_, i) => y + 6 + i * SCRIPT_ROW);
  const line = (at: number) => `M${x} ${at}H${x + w}`;
  return (
    <>
      <path d={rows.flatMap((row) => SCRIPT_GUIDES.map((g) => line(row + g))).join('')} stroke={themed('#e9ecef', theme)} strokeDasharray="5 5" />
      <path d={rows.map((row) => line(row + SCRIPT_BASE)).join('')} stroke={base.color} strokeOpacity={base.alpha} strokeWidth="1.6" />
    </>
  );
}
