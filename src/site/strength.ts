export const MIN_PASSWORD = 8;

/** 0: too short, 1: easy to guess, 2: good, 3: strong. A hint, never a reason to refuse. */
export type Strength = 0 | 1 | 2 | 3;

/** Beginnings of the passwords that are tried first. */
const COMMON = /^(?:pass|qwer|asdf|zxcv|abc|admin|welcome|letmein|iloveyou|0?1234|1111|0000|1q2w|سبحان|محمد|الله)/i;

/** Length counts most: four plain words beat eight characters with a sign in them. */
export function strengthOf(password: string): Strength {
  if (password.length < MIN_PASSWORD) return 0;
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\p{Lo}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((kind) => kind.test(password)).length;
  const letters = new Set(password).size;
  // "aaaaaaaa1" and "12121212" are long, but hold little.
  const score = Math.min(password.length, letters * 1.6) + (kinds - 1) * 2;
  if (COMMON.test(password) || letters < 5 || score < 11) return 1;
  return score < 17 ? 2 : 3;
}
