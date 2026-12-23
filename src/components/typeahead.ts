import { normalizeSearch } from '@/engine/text';

/** What the same key types on the other keyboard layout (Arabic 101 and QWERTY). */
const LATIN = "qwertyuiop[]asdfghjkl;'zxcvnm,./`";
const ARABIC = 'ضصثقفغعهخحجدشسيبلاتنمكطئءؤرىةوزظذ';

const otherLayout = (s: string) =>
  Array.from(s, (c) => ARABIC[LATIN.indexOf(c)] ?? LATIN[ARABIC.indexOf(c)] ?? c).join('');

/**
 * Index of the label that starts with `typed`, looking after `from` and going
 * round, or -1. The Arabic article is optional, spelling variants count as one
 * letter, and a forgotten keyboard switch is forgiven.
 */
export function findLabel(labels: string[], typed: string, from: number): number {
  const names = labels.map(normalizeSearch);
  for (const q of [typed, otherLayout(typed.toLowerCase())].map(normalizeSearch)) {
    if (!q) continue;
    for (let i = 0; i < names.length; i++) {
      const at = (from + i) % names.length;
      if (names[at].startsWith(q) || names[at].replace(/^ال/, '').startsWith(q)) return at;
    }
  }
  return -1;
}
