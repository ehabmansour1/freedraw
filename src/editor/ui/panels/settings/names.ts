import { STATUS, STATUS_KEYS } from '@/engine/theme';
import type { Bi, DocSettings, StatusKey } from '@/engine/types';

export type Names = Record<StatusKey, Bi>;

export const shownNames = (names: DocSettings['statusNames']): Names =>
  Object.fromEntries(STATUS_KEYS.map((k) => [k, names[k] ?? STATUS[k].name])) as Names;

/** What the board keeps: only names that differ from the usual ones. An empty field means the usual name. */
export function changedNames(names: Names): DocSettings['statusNames'] {
  const out: DocSettings['statusNames'] = {};
  for (const k of STATUS_KEYS) {
    const usual = STATUS[k].name;
    const name = { ar: names[k].ar.trim() || usual.ar, en: names[k].en.trim() || usual.en };
    if (name.ar !== usual.ar || name.en !== usual.en) out[k] = name;
  }
  return out;
}
