import type { Lang } from '@/engine/types';
import { authMessage } from './auth-messages';
import { MIN_PASSWORD } from './strength';

/** The same rough rule as type="email"; the server decides. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailProblem(email: string, lang: Lang): string | null {
  if (!email.trim()) return lang === 'ar' ? 'اكتب بريدك الإلكتروني.' : 'Enter your email address.';
  return EMAIL.test(email.trim()) ? null : authMessage({ code: 'INVALID_EMAIL', status: 400 }, lang);
}

export function newPasswordProblem(password: string, lang: Lang): string | null {
  return password.length < MIN_PASSWORD ? authMessage({ code: 'PASSWORD_TOO_SHORT', status: 400 }, lang) : null;
}
