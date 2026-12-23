import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import s from './login.module.css';

/** What the server refused. The region is always there, so that screen readers notice the text arriving. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert">
      {children && (
        <p className={s.alert}>
          <CircleAlert aria-hidden="true" />
          <span>{children}</span>
        </p>
      )}
    </div>
  );
}
