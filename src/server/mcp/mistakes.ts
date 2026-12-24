import type { z } from 'zod';

/** Tells an AI app what is wrong with the values it gave, so that it gets them right the next time. */

type Issue = z.core.$ZodIssue;

/** Of the ways a value may be written, the one that was meant is where the mistake lies deepest. */
function meant(issue: Issue): Issue {
  if (issue.code !== 'invalid_union' || !issue.errors.length) return issue;
  const inner = issue.errors.flatMap((branch) => (branch[0] ? [meant(branch[0])] : []));
  const other = (i: Issue) => i.code === 'invalid_type' && !i.path.length;
  const score = (i: Issue) => (other(i) ? 0 : i.path.length ? 3 : i.code === 'custom' || i.code === 'unrecognized_keys' ? 2 : 1);
  const best = inner.reduce((a, b) => (score(b) > score(a) ? b : a), inner[0]);
  if (!best) return issue;
  const kinds = [...new Set(inner.map((i) => (i.code === 'invalid_type' ? i.expected : null)))];
  if (inner.every(other)) return { ...best, path: issue.path, message: `expected ${kinds.join(' or ')}` } as Issue;
  return { ...best, path: [...issue.path, ...best.path] } as Issue;
}

const at = (value: unknown, key: PropertyKey): unknown => (value && typeof value === 'object' ? (value as Record<PropertyKey, unknown>)[key] : undefined);

function line(issue: Issue, input: unknown): string {
  const { path, message } = meant(issue);
  let where = '';
  let value = input;
  for (const key of path) {
    where += typeof key === 'number' ? `[${key}]` : `${where && '.'}${String(key)}`;
    value = at(value, key);
    const name = at(value, 'id') ?? at(value, 'ref');
    if (typeof key === 'number' && typeof name === 'string') where += ` ("${name.slice(0, 40)}")`;
  }
  const said = message.replace(/^Invalid (?:input|option): /, '');
  return where ? `${where}: ${said}` : said;
}

const MOST = 3;

export function mistakes(error: z.ZodError, input: unknown, changes: boolean): string {
  const lines = error.issues.slice(0, MOST).map((issue) => line(issue, input));
  const more = error.issues.length - lines.length;
  return [...lines, ...(more > 0 ? [`and ${more} more`] : []), ...(changes ? ['Nothing was changed.'] : [])].map((s) => s.replace(/\.?$/, '.')).join(' ');
}
