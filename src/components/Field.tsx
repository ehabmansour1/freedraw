'use client';

import { CircleAlert, Eye, EyeOff, Search, X } from 'lucide-react';
import { useId, useRef, useState, type ComponentPropsWithoutRef, type Ref } from 'react';
import { useI18n } from '@/i18n';
import { cx } from './cx';
import { Kbd } from './Kbd';
import s from './Field.module.css';

/** Values that are written left to right, also in an Arabic form. */
const LTR_TYPES = new Set(['email', 'password', 'url', 'tel', 'number']);

export interface FieldProps extends Omit<ComponentPropsWithoutRef<'input'>, 'size'> {
  label: string;
  /** Always visible help, like the rules for a password. */
  hint?: string;
  /** Says what is wrong and how to fix it. */
  error?: string | null;
  ref?: Ref<HTMLInputElement>;
}

/** Text input with its label. A password gets a button that shows what was typed. */
export function Field({ label, hint, error, type = 'text', id, dir, className, 'aria-describedby': describedBy, ...rest }: FieldProps) {
  const { t } = useI18n();
  const own = useId();
  const inputId = id ?? own;
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  const ltr = LTR_TYPES.has(type);

  return (
    <div className={cx(s.field, className)}>
      <label htmlFor={inputId}>{label}</label>
      <div className={cx(s.box, error && s.wrong)}>
        <input
          id={inputId}
          type={password && visible ? 'text' : type}
          dir={dir ?? (ltr ? 'ltr' : 'auto')}
          aria-invalid={error ? true : undefined}
          aria-describedby={cx(hint && `${inputId}-hint`, error && `${inputId}-error`, describedBy) || undefined}
          {...(ltr && { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false })}
          // :placeholder-shown, which the style sheet needs, wants a placeholder.
          placeholder=" "
          className={s.input}
          {...rest}
        />
        {password && (
          <button
            type="button"
            className={s.inside}
            aria-pressed={visible}
            aria-label={t('إظهار كلمة المرور', 'Show password')}
            aria-controls={inputId}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${inputId}-hint`} className={s.hint}>
          {hint}
        </p>
      )}
      <div aria-live="polite">
        {error && (
          <p id={`${inputId}-error`} className={s.error}>
            <CircleAlert aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export interface SearchFieldProps extends Omit<ComponentPropsWithoutRef<'input'>, 'onChange' | 'value' | 'type' | 'size'> {
  /** Accessible name; also the placeholder unless one is given. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Key that brings the focus here, shown while the field is empty. */
  shortcut?: string;
  ref?: Ref<HTMLInputElement>;
}

export function SearchField({ label, value, onChange, shortcut, className, ref, ...rest }: SearchFieldProps) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className={cx(s.box, s.search, className)}>
      <Search className={s.lens} aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        dir="auto"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        {...rest}
        value={value}
        className={s.input}
        onChange={(e) => onChange(e.target.value)}
      />
      {value ? (
        <button
          type="button"
          className={s.inside}
          aria-label={t('مسح البحث', 'Clear search')}
          onClick={() => {
            onChange('');
            box.current?.querySelector('input')?.focus();
          }}
        >
          <X aria-hidden="true" />
        </button>
      ) : (
        shortcut && (
          <span className={s.shortcut} aria-hidden="true">
            <Kbd keys={shortcut} />
          </span>
        )
      )}
    </div>
  );
}
