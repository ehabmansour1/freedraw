'use client';

import type { Ref } from 'react';
import { cx, Field } from '@/components';
import { useI18n } from '@/i18n';
import { MIN_PASSWORD, strengthOf } from './strength';
import s from './NewPassword.module.css';

export interface NewPasswordProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string | null;
  ref?: Ref<HTMLInputElement>;
}

/** Three strokes of the same pencil; the hand is never quite straight. */
const STROKES = ['M2 6.8 C12 4.6 22 7.4 33 5.6', 'M39 6.2 C49 7.6 59 4.4 69 6.4', 'M75 5.4 C85 7 95 5 106 6.6'];

/** Field for choosing a password, with a hint that grows with it. */
export function NewPassword({ label, value, onChange, onBlur, error, ref }: NewPasswordProps) {
  const { t } = useI18n();
  const level = strengthOf(value);
  const says = [
    t('8 أحرف على الأقل', 'At least 8 characters'),
    t('يسهل تخمينها، أطِلها قليلًا', 'Easy to guess, make it longer'),
    t('جيدة', 'Good'),
    t('قوية', 'Strong'),
  ][level];

  return (
    <div className={s.wrap}>
      <Field
        ref={ref}
        label={label}
        type="password"
        id="new-password"
        name="new-password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD}
        maxLength={128}
        value={value}
        error={error}
        aria-describedby="new-password-strength"
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
      {/* Not a live region: it would talk over every key. The field refers to it instead. */}
      <p id="new-password-strength" className={cx(s.meter, value !== '' && s[`s${level}`])}>
        <svg viewBox="0 0 108 12" className={s.strokes} aria-hidden="true">
          {STROKES.map((d, i) => (
            <path key={d} d={d} className={i < level ? s.on : undefined} />
          ))}
        </svg>
        {says}
      </p>
    </div>
  );
}
