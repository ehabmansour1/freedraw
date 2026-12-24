import { useId, type ReactNode } from 'react';
import s from './account.module.css';

/** One subject of the account: its name on the reading side, what can be done beside it. `anchor` lets a link lead to it. */
export function Section({ title, anchor, children }: { title: string; anchor?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section id={anchor} className={s.section} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className={s.content}>{children}</div>
    </section>
  );
}
