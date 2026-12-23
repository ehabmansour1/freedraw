import type { ReactNode } from 'react';
import s from './Switch.module.css';

export interface SwitchProps {
  label: string;
  /** One line under the label. */
  hint?: string;
  icon?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Switch({ label, hint, icon, checked, onChange, disabled }: SwitchProps) {
  return (
    <label className={s.row}>
      {icon && <span className={s.icon}>{icon}</span>}
      <span className={s.text}>
        {label}
        {hint && <span className={s.hint}>{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className={s.input}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
