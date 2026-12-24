'use client';

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';
import { stepOf } from './roving';
import { Tooltip } from './Tooltip';
import s from './Segmented.module.css';

export interface SegmentedProps<V extends string> {
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: string; icon?: ReactNode }[];
  /** Shows only the icons; the labels become tooltips. */
  compact?: boolean;
  /** Shows the label above the control instead of keeping it for screen readers. */
  showLabel?: boolean;
  disabled?: boolean;
}

/** One choice out of a few, all visible. */
export function Segmented<V extends string>({ label, value, onChange, options, compact, showLabel, disabled }: SegmentedProps<V>) {
  const id = useId();
  const group = useRef<HTMLDivElement>(null);

  // A dialog that opens gives the focus to its first radio, chosen or not, and a choice can also
  // change by itself. Two marked answers side by side would leave open which one counts.
  useEffect(() => {
    if (group.current?.contains(document.activeElement)) group.current.querySelector<HTMLInputElement>(':checked')?.focus({ preventScroll: true });
  }, [value]);

  // Browsers disagree on what the left arrow means in a right-to-left radio group.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const inputs = [...e.currentTarget.querySelectorAll('input')];
    const next = stepOf(e, inputs.indexOf(e.target as HTMLInputElement), inputs.length, 'both');
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    inputs[next].focus();
    onChange(options[next].value);
  };

  return (
    <div className={s.wrap}>
      <span id={id} className={showLabel ? s.label : 'sr-only'}>
        {label}
      </span>
      <div ref={group} role="radiogroup" aria-labelledby={id} className={s.group} onKeyDown={onKeyDown}>
        {options.map((o) => {
          const choice = (
            <label key={o.value} className={cx(s.option, compact && s.compact)}>
              <input
                type="radio"
                className="sr-only"
                name={id}
                value={o.value}
                checked={o.value === value}
                disabled={disabled}
                onChange={() => onChange(o.value)}
              />
              {o.icon && (
                <span className={s.icon} aria-hidden="true">
                  {o.icon}
                </span>
              )}
              <span className={compact && o.icon ? 'sr-only' : undefined}>{o.label}</span>
            </label>
          );
          return compact && o.icon ? (
            <Tooltip key={o.value} text={o.label}>
              {choice}
            </Tooltip>
          ) : (
            choice
          );
        })}
      </div>
    </div>
  );
}
