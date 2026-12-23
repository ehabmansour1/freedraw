import type { DocSettings, El, LineEl, PenEl } from '@/engine/types';
import { mergeOrder } from './merge-list';
import { mergeTable } from './merge-table';

/**
 * Three-way merge. `base` is the copy both sides started from, `local` is this
 * side, `remote` the other one. What only one side changed is always kept; when
 * both changed the same thing the local value wins. Pure, and used at every
 * place where two copies meet: tab and device, device and server.
 */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Compares JSON values. The order of keys does not matter, undefined equals a missing key. */
export function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b) || a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return Object.keys({ ...a, ...b }).every((key) => equal(a[key], b[key]));
}

/** Merges values; objects key by key, everything else, arrays too, as one piece. */
export function mergeValue<T>(base: T | undefined, local: T, remote: T): T {
  if (equal(local, remote) || equal(remote, base)) return local;
  if (equal(local, base)) return remote;
  // Without a common copy, an empty field is no reason to drop a filled one.
  if (base === undefined && (local === '' || local === null)) return remote;
  if (!isObject(local) || !isObject(remote)) return local;
  const from: Json = isObject(base) ? base : {};
  const out: Json = {};
  for (const key of Object.keys({ ...remote, ...local })) {
    const value = mergeValue(from[key], local[key], remote[key]);
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

export const mergeSettings = (base: DocSettings, local: DocSettings, remote: DocSettings): DocSettings =>
  mergeValue(base, local, remote);

/* ----------------------------------------------------------------- elements */

/** Written by the store and the server, and no part of the drawing. */
const STAMPS = new Set(['id', 'version', 'nonce', 'updated', 'deleted']);
/** A half of one binding and a half of another would point nowhere. */
const WHOLE = new Set(['start', 'end']);

const fieldsOf = (el: El): Json => el as unknown as Json;
const names = (...els: El[]) => [...new Set(els.flatMap((el) => Object.keys(el)))].filter((k) => !STAMPS.has(k));

const sameDrawing = (a: El, b: El) => a === b || names(a, b).every((k) => equal(fieldsOf(a)[k], fieldsOf(b)[k]));

/** Nothing a person could see differs. */
export const sameContent = (a: El, b: El) => a.deleted === b.deleted && sameDrawing(a, b);

/** Editing beats deleting: an element only goes when nobody else touched it meanwhile. */
function mergeDeleted(base: El | null, local: El, remote: El): boolean {
  if (local.deleted === remote.deleted) return local.deleted;
  const alive = local.deleted ? remote : local;
  return base !== null && !base.deleted && sameDrawing(base, alive);
}

const hasPoints = (el: El): el is LineEl | PenEl => el.type === 'line' || el.type === 'pen';

/**
 * Points are relative to (x, y). When one side changed the points and the other
 * only moved the element, the move is added to the new points instead of mixing
 * one origin with the other's points.
 */
function moveWithPoints(base: El, local: El, remote: El): { x: number; y: number } | null {
  if (!hasPoints(base) || !hasPoints(local) || !hasPoints(remote)) return null;
  const mine = !equal(base.pts, local.pts);
  if (mine === !equal(base.pts, remote.pts)) return null;
  const [drawn, moved] = mine ? [local, remote] : [remote, local];
  return { x: drawn.x + moved.x - base.x, y: drawn.y + moved.y - base.y };
}

/**
 * The element both sides agree on. Returns `remote` or `local` itself when it
 * looks the same as one of them, so callers can tell whether anything is left
 * to send. A new object still carries the stamps of `local`; the caller renews them.
 */
export function mergeEl(base: El | null, local: El, remote: El): El {
  // An id never changes its type, so one of them is damaged or unrelated.
  if (local.type !== remote.type) return local.deleted && !remote.deleted ? remote : local;
  const from = base?.type === local.type ? base : null;
  const out: Json = { ...fieldsOf(local) };
  for (const key of names(local, remote)) {
    const [b, l, r] = [from ? fieldsOf(from)[key] : undefined, fieldsOf(local)[key], fieldsOf(remote)[key]];
    out[key] = WHOLE.has(key) ? (from && equal(l, b) ? r : l) : mergeValue(b, l, r);
  }
  if (from) Object.assign(out, moveWithPoints(from, local, remote));
  if (local.type === 'timeline' && remote.type === 'timeline') {
    out.items = mergeItems(from?.type === 'timeline' ? from.items : [], local.items, remote.items);
  }
  if (local.type === 'table' && remote.type === 'table') {
    Object.assign(out, mergeTable(from?.type === 'table' ? from : null, local, remote, mergeValue));
  }
  out.deleted = mergeDeleted(from, local, remote);
  const merged = out as unknown as El;
  if (sameContent(merged, remote)) return remote;
  return sameContent(merged, local) ? local : merged;
}

/** Milestones are matched by id, so two people can add one each. */
function mergeItems<T extends { id: string }>(base: T[], local: T[], remote: T[]): T[] {
  const maps = [base, local, remote].map((list) => new Map(list.map((item) => [item.id, item])));
  const [b, l, r] = maps;
  const edited = (side: Map<string, T>, id: string) => !equal(side.get(id), b.get(id));
  const order = mergeOrder([...b.keys()], [...l.keys()], [...r.keys()], (id) => edited(l, id), (id) => edited(r, id));
  return order.map((id) => {
    const [mine, theirs] = [l.get(id), r.get(id)];
    return mine && theirs ? mergeValue(b.get(id), mine, theirs) : (mine ?? theirs)!;
  });
}
