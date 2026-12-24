import { normalizeSearch } from '@/engine/text';
import { bi } from '@/engine/theme';
import type { Bi, StatusKey } from '@/engine/types';

/** Reading the words of a diagram: languages, questions, answers and statuses. */

const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
export const isArabic = (s: string) => ARABIC.test(s);

/** Does the line read from right to left? Its first letter decides. */
export const readsRtl = (s: string) => isArabic(/\p{L}/u.exec(s)?.[0] ?? '');

/** Titles longer than this are cut; a step is a few words. */
export const LONGEST = 300;

const whole = (s: string) => s.replace(/\s+/g, ' ').replace(/^["“”«]\s*(.*?)\s*["“”»]$/, '$1').replace(/[\s.,،؛;]+$/, '').trim();

export const tidy = (s: string) => whole(s).slice(0, LONGEST);

/** Would a part of this be cut? */
export const isTooLong = (s: string) => s.split('|').some((side) => whole(side).length > LONGEST);

/** Two mentions with the same key are the same step: spelling variants, vowel marks and a question mark do not matter. */
export const keyOf = (s: string) => normalizeSearch(tidy(s)).replace(/\s*[؟?]+$/, '').trim();

/** "عربي | English" in either order, or a text in one language. */
export function bilingual(s: string): Bi {
  const [first, ...rest] = s.split('|').map(tidy).filter(Boolean);
  if (!first) return bi();
  if (!rest.length) return isArabic(first) ? bi(first) : bi('', first);
  const second = rest.join(' ');
  return !isArabic(first) && isArabic(second) ? bi(second, first) : bi(first, second);
}

export const isQuestion = (s: string) => /[؟?]\s*(?:\||$)/.test(s);

/** نعم, لا, yes, no, or both languages, نعم | Yes: the ways out of a question. */
const ANSWER = '(?:نعم|لا|yes|no)';
/** "yes: Approval" is a short way to write "yes -> Approval". */
export const SHORT_ANSWER = new RegExp(`^(${ANSWER}(?:\\s*\\|\\s*${ANSWER})?)\\s*[:：]\\s*(?=\\S)`, 'i');

export function answerOf(s: string): 'yes' | 'no' | null {
  const parts = s.split('|').map(tidy).filter(Boolean);
  if (!parts.length || !parts.every((part) => new RegExp(`^${ANSWER}$`, 'i').test(part))) return null;
  return /^(?:نعم|yes)$/i.test(parts[0]) ? 'yes' : 'no';
}
export const isAnswer = (s: string) => answerOf(s) !== null;

/** Where a process begins or ends. */
export const isTerminal = (s: string) => /^(?:(?:ال)?(?:بداية|نهاية)|start|end)$/i.test(tidy(s));

/** A label that says the arrow goes back. */
export const saysReturn = (s: string) => /^(?:[إا]رجاع|returns?|returned)(?=\s|$)/i.test(tidy(s));

const STATUS_WORDS: Record<StatusKey, string[]> = {
  done: ['منجز', 'تم', 'مكتمل', 'انتهى', 'done', 'complete', 'completed', 'finished'],
  ready: ['جاهز', 'ready'],
  progress: ['قيد العمل', 'قيد التنفيذ', 'جار', 'جاري', 'بدأ', 'in progress', 'progress', 'doing', 'started', 'wip'],
  blocked: ['بانتظار', 'بانتظار رد', 'بانتظار الرد', 'في الانتظار', 'انتظار', 'متوقف', 'معلق', 'waiting', 'pending', 'blocked', 'on hold'],
  rule: ['قاعدة', 'قاعدة عمل', 'rule'],
  plain: ['عادي', 'plain'],
};
const STATUS_OF = new Map((Object.keys(STATUS_WORDS) as StatusKey[]).flatMap((k) => STATUS_WORDS[k].map((w) => [keyOf(w), k] as const)));

/** Takes the [status] off the end of a step. `unknown` is a word in brackets that is not a status. */
export function splitStatus(s: string): { text: string; status: StatusKey | null; unknown: string | null } {
  const m = /^(.*?)\s*\[([^[\]]*)\]\s*$/.exec(s);
  if (!m || !m[1].trim()) return { text: s, status: null, unknown: null };
  const status = STATUS_OF.get(keyOf(m[2])) ?? null;
  return { text: m[1], status, unknown: status || !m[2].trim() ? null : tidy(m[2]) };
}
