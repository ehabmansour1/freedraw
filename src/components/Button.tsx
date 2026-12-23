import Link from 'next/link';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './cx';
import { Spinner } from './Spinner';
import s from './Button.module.css';

interface Look {
  variant?: 'primary' | 'plain' | 'danger' | 'ghost';
  size?: 'm' | 'l';
  icon?: ReactNode;
}

export interface ButtonProps extends Look, ComponentPropsWithRef<'button'> {
  /** Shows a spinner and ignores clicks, but keeps the focus and the size. */
  busy?: boolean;
}

const look = (variant: Look['variant'] = 'plain', size: Look['size'] = 'm', className?: string) =>
  cx(s.button, s[variant], size === 'l' && s.large, className);

export function Button({ variant, size, busy, icon, className, children, type = 'button', onClick, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={look(variant, size, className)}
      aria-busy={busy || undefined}
      // aria-disabled instead of disabled: a disabled button would drop the keyboard focus.
      aria-disabled={busy || undefined}
      onClick={busy ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {(busy || icon) && <span className={s.icon}>{busy ? <Spinner /> : icon}</span>}
      {children}
    </button>
  );
}

export type LinkButtonProps = Look & ComponentPropsWithRef<typeof Link>;

/** A link that looks like a button. */
export function LinkButton({ variant, size, icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={look(variant, size, className)} {...rest}>
      {icon && <span className={s.icon}>{icon}</span>}
      {children}
    </Link>
  );
}
