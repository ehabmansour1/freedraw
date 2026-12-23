'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';
import { stepOf } from './roving';
import s from './Tabs.module.css';

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Only the panel of the current tab is mounted. */
  panel: ReactNode;
}

export interface TabsProps {
  /** Accessible name of the row of tabs. */
  label: string;
  tabs: readonly TabItem[];
  /** Leave out to let the component remember the tab itself. */
  value?: string;
  onChange?: (id: string) => void;
  className?: string;
}

export function Tabs({ label, tabs, value, onChange, className }: TabsProps) {
  const base = useId();
  const [own, setOwn] = useState(tabs[0].id);
  const current = tabs.find((x) => x.id === (value ?? own)) ?? tabs[0];

  const pick = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = stepOf(e, tabs.indexOf(current), tabs.length, 'row');
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    pick(tabs[next].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus();
  };

  return (
    <div className={cx(s.tabs, className)}>
      <div role="tablist" aria-label={label} className={s.list} onKeyDown={onKeyDown}>
        {tabs.map((x) => (
          <button
            key={x.id}
            id={`${base}-${x.id}`}
            type="button"
            role="tab"
            aria-selected={x === current}
            aria-controls={`${base}-panel`}
            tabIndex={x === current ? 0 : -1}
            className={s.tab}
            onClick={() => pick(x.id)}
          >
            {x.icon && <span className={s.icon}>{x.icon}</span>}
            {x.label}
          </button>
        ))}
      </div>
      <div key={current.id} id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${current.id}`} tabIndex={0} className={s.panel}>
        {current.panel}
      </div>
    </div>
  );
}
