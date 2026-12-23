'use client';

import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { cx } from './cx';
import s from './Logo.module.css';

/*
 * The letter ح of حُر, "free", written with a reed pen on dotted paper. Its
 * last stroke leaves the frame. public/logo.svg holds the same paths.
 */
const PAPER = 'M15.5 8.9H84.5Q91.6 8.9 91.6 16V84.5Q91.6 91.6 84.5 91.6H15.5Q8.3 91.6 8.3 84.5V16Q8.3 8.9 15.5 8.9Z';
const DOTS = 'M21 21h0M21 40h0M78 40h0M40 59h0M59 59h0M78 59h0';
const FRAME =
  'M91.6 45.5C92.2 35 91.2 26 91.8 15.6C91.9 10.8 89.5 8.6 85 8.7C61 9.6 37 8 14.5 8.9C10 9 8 11.3 8.1 15.8C9 39 7.6 62 8.4 84.5C8.5 89.5 10.8 91.8 15.5 91.7C38 91 62 92.4 84.5 91.5C89.3 91.3 91.7 89 91.6 84.5V83';
const LETTER =
  'M16.6 37.6C19.3 33.5 22.5 28.8 25.8 25.5C29.9 21.5 34.5 19.5 41 19.4C52 19.2 61.5 20.7 70.5 20.3C74.3 20.1 77.3 19.3 80.6 18.1C78.3 23 75.8 28 73.5 33.2C61.5 35.9 49.5 40.2 40.3 45.5C35.2 48.5 31.2 50.8 29 53.2C28.9 65.5 38.5 73.5 53.5 73.7C70 73.9 84.5 66.6 98.6 57C95.8 61.2 92.7 65.2 89.8 69.4C77 78.3 62.5 87 45.5 87C28.5 87 18.2 77.8 18.2 66C18.2 60 21.4 56 25.8 52.2C27.9 44 33.5 37 41.6 32.4C33.5 31.5 24 32 16.6 37.6Z';

export interface LogoMarkProps {
  size?: number;
  /** Leave out when the name is written next to the mark. */
  title?: string;
  className?: string;
}

export function LogoMark({ size = 28, title, className }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cx(s.mark, className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path className={s.paper} d={PAPER} />
      <path className={s.dots} d={DOTS} />
      <path className={s.frame} d={FRAME} />
      <path className={s.letter} d={LETTER} />
    </svg>
  );
}

export interface LogoProps {
  /** Height of the mark; the name scales with it. */
  size?: number;
  /** Language of the name; the page's language by default. */
  lang?: Lang;
  className?: string;
}

/** The mark with the name of the app: رسم حُر in Arabic, freedraw in English. */
export function Logo({ size = 32, lang, className }: LogoProps) {
  const i18n = useI18n();
  const name = lang ?? i18n.lang;
  return (
    <span className={cx(s.logo, className)} style={{ fontSize: size }}>
      <LogoMark size={size} />
      <span lang={name} className={s.name}>
        {name === 'ar' ? 'رسم حُر' : 'freedraw'}
      </span>
    </span>
  );
}
