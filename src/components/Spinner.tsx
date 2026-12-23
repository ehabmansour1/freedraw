import { cx } from './cx';
import s from './Spinner.module.css';

/** Hand-drawn loop. `label` is announced; leave it out next to text that already says it. */
export function Spinner({ label, size = 20, className }: { label?: string; size?: number; className?: string }) {
  return (
    <svg
      className={cx(s.spinner, className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d="M12.4 3.2C17.6 3 21 7 20.8 12.1c-.2 5-4 8.8-8.9 8.7C6.8 20.7 3 16.9 3.2 11.8 3.4 8.3 5.2 5.7 8 4.3" />
    </svg>
  );
}
