import type { ReactNode } from 'react';
import s from './EmptyState.module.css';

export interface EmptyStateProps {
  title: string;
  text?: string;
  /** Usually one Button or LinkButton. */
  action?: ReactNode;
}

/** What a list shows before it has anything: a blank sheet, a line and the next step. */
export function EmptyState({ title, text, action }: EmptyStateProps) {
  return (
    <div className={s.empty}>
      <svg viewBox="0 0 150 104" className={s.art} aria-hidden="true">
        <g transform="rotate(-4 66 56)">
          <path className={s.sheet} d="M27.5 17.2 C52 15.8 82 17.6 107 16.3 C107.8 41 106.3 66 107.4 92.6 C80 93.9 54 91.9 27 93.2 C28.2 67 26.4 42 27.5 17.2 Z" />
          <path className={s.line} d="M26.3 18.4 C53 16.3 80 18.2 108.2 15.9 M106.6 15.2 C107.5 40 106 67 107.9 93.6 M108.3 92.1 C80 94.4 53 91.5 26.1 93.8 M27.9 94.3 C26.9 68 28.6 42 26.9 16.1" />
          <path className={s.dash} d="M40 36.5 C55 35.6 70 37.3 86 36.2 M40.5 50 C58 49.2 76 50.7 94 49.6" />
        </g>
        <path className={s.stroke} d="M44 74 C52 62 58 62 57 71 C56 80 62 80 68 71 C74 62 79 63 78 71 C77 79 84 78 91 72" />
        <path className={s.pen} d="M91.5 72.2 L96.7 61.9 L126.6 31.3 C129.2 28.9 134.5 33.9 132 36.8 L102.2 67.4 Z M96.7 61.9 L102.2 67.4 M121.3 36.7 L126.8 42.2" />
      </svg>
      <h2 className={s.title}>{title}</h2>
      {text && <p className={s.text}>{text}</p>}
      {action && <div className={s.action}>{action}</div>}
    </div>
  );
}
