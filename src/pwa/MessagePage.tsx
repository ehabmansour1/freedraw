'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components';
import { usePageTitle } from '@/site/use-page-title';
import { Art, type ArtName } from './Art';
import s from './MessagePage.module.css';

export interface MessagePageProps {
  art: ArtName;
  title: string;
  /** Name of the page in the tab of the browser; the title by default. */
  tab?: string;
  text: string;
  /** Reads changes of title and text out. */
  live?: boolean;
  /** What the person can do now: one or two buttons. */
  children: ReactNode;
}

/** A whole page with one thing to say: not found, broken, offline. */
export function MessagePage({ art, title, tab = title, text, live, children }: MessagePageProps) {
  usePageTitle(tab);
  return (
    <div className={`paper ${s.page}`}>
      <header>
        <Link href="/" className={s.home}>
          <Logo size={34} />
        </Link>
      </header>
      <main className={s.main}>
        <Art name={art} className={s.art} />
        <div aria-live={live ? 'polite' : undefined}>
          <h1 className={s.title}>{title}</h1>
          <p className={s.text}>{text}</p>
        </div>
        <div className={s.actions}>{children}</div>
      </main>
    </div>
  );
}
