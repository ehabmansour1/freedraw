'use client';

import { Pipette } from 'lucide-react';
import { useId, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { themed } from '@/engine/theme';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { colorName } from './color-names';
import { cx } from './cx';
import { stepOf } from './roving';
import { useGesture, type Gesture } from './use-gesture';
import s from './ColorSwatches.module.css';

interface Common extends Gesture {
  label: string;
  /** Stored colours, #rrggbb. */
  colors: readonly string[];
  /** Shows each colour the way the board paints it in the current theme. */
  role?: 'ink' | 'fill';
  showLabel?: boolean;
}

/** An empty value means that several colours are selected: nothing is ticked. */
export type ColorSwatchesProps = Common &
  (
    | { allowNone: true; value: string | null; onChange: (color: string | null) => void }
    | { allowNone?: false; value: string; onChange: (color: string) => void }
  );

export function ColorSwatches(props: ColorSwatchesProps) {
  const { label, value, colors, role = 'ink', showLabel, onStart, onEnd } = props;
  const { t } = useI18n();
  const { theme } = useTheme();
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  useGesture(picker, { onStart, onEnd });

  const pick = (color: string | null) => {
    if (props.allowNone) props.onChange(color);
    else if (color !== null) props.onChange(color);
  };
  const choices: (string | null)[] = props.allowNone ? [null, ...colors] : [...colors];
  const current = value?.toLowerCase() ?? null;
  const custom = !!current && !colors.some((c) => c.toLowerCase() === current);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const radios = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    const next = stepOf(e, radios.indexOf(e.target as HTMLInputElement), radios.length, 'both');
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    radios[next].focus();
    pick(choices[next]);
  };

  return (
    <div className={s.wrap}>
      <span id={id} className={showLabel ? s.label : 'sr-only'}>
        {label}
      </span>
      <div className={s.row}>
        <div role="radiogroup" aria-labelledby={id} className={s.group} onKeyDown={onKeyDown}>
          {choices.map((c) => {
            const name = c ? colorName(c, t) : t('بلا لون', 'No colour');
            return (
              <label
                key={c ?? 'none'}
                className={cx(s.swatch, !c && s.none)}
                title={name}
                style={c ? ({ '--color': themed(c, theme, role) } as CSSProperties) : undefined}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name={id}
                  aria-label={name}
                  checked={(c?.toLowerCase() ?? null) === current}
                  onChange={() => pick(c)}
                />
              </label>
            );
          })}
        </div>
        <label
          className={cx(s.swatch, s.custom, custom && s.on)}
          title={t('لون آخر', 'Another colour')}
          style={custom ? ({ '--color': themed(current, theme, role) } as CSSProperties) : undefined}
        >
          <input
            ref={picker}
            type="color"
            className="sr-only"
            aria-label={`${label}: ${t('لون آخر', 'another colour')}`}
            value={current && /^#[0-9a-f]{6}$/.test(current) ? current : '#1971c2'}
            onChange={(e) => pick(e.target.value)}
          />
          {!custom && <Pipette aria-hidden="true" />}
        </label>
      </div>
    </div>
  );
}
