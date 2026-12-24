import type { DocSettings, El } from '@/engine/types';
import { equal, mergeEl, mergeSettings, mergeValue } from './merge';
import { newPushId, type Pending, type Slice } from './slice';
import type { Copy, RejectCode, SyncRequest, SyncResponse } from './types';

/**
 * The client half of the sync protocol, without storage, network or clock. The
 * device copy is a replica of the server's board plus unsent changes, and each
 * unsent change remembers the server copy it was made from.
 */

export const newNonce = () => (Math.random() * 2 ** 31) | 0;

const sameCopy = (a: Copy | null | undefined, b: Copy | null | undefined) =>
  a?.version === b?.version && a?.nonce === b?.nonce;

/** Merges two copies. What has to be sent gets a stamp of its own above both. */
export function combine(base: El | null, local: El, remote: El): El {
  const merged = mergeEl(base, local, remote);
  if (merged === remote) return remote;
  const version = Math.max(local.version, remote.version) + 1;
  return { ...merged, version, nonce: newNonce(), updated: Math.max(local.updated, remote.updated) };
}

/* ------------------------------------------------------------ local changes */

export interface Edit {
  el: El;
  /** Copy the editor was showing before, undefined for a new element. */
  seen: El | undefined;
}

export interface MetaEdit {
  title?: { to: string; seen: string };
  settings?: { to: DocSettings; seen: DocSettings };
}

/**
 * Takes over what was edited. Another tab or the network may have changed the
 * same element since the editor last looked; then the two are merged. Returns
 * the copies that are stored now, in the order of the edits.
 */
export function commitEdits(s: Slice, edits: Edit[], meta: MetaEdit, now: number): El[] {
  const stored = edits.map(({ el, seen }) => {
    const current = s.els.get(el.id);
    const next = !current || sameCopy(current, seen) ? el : combine(seen ?? null, el, current);
    if (current && sameCopy(next, current)) return current;
    if (!s.pending.has(el.id)) s.setPending(el.id, { base: current ?? null, sent: null, refused: null });
    s.setEl(next);
    return next;
  });
  if (edits.length) s.setBoard({ updatedAt: now });

  const { title, settings } = s.board;
  if (meta.title && meta.title.to !== title) {
    s.setBoard({ title: meta.title.to, titleBase: settled(s.board.titleBase ?? title, meta.title.to), updatedAt: now });
  }
  if (meta.settings) {
    const to = mergeSettings(meta.settings.seen, meta.settings.to, settings);
    if (!equal(to, settings)) {
      s.setBoard({ settings: to, settingsBase: settled(s.board.settingsBase ?? settings, to), updatedAt: now });
    }
  }
  return stored;
}

/** No base is needed once the local value is the server's again. */
const settled = <T>(base: T, local: T): T | null => (equal(base, local) ? null : base);

/* ------------------------------------------------------------------ sending */

export interface Chunk {
  bytes: number;
  elements: number;
}
export const CHUNK: Chunk = { bytes: 1_000_000, elements: 500 };

/** A new element that was deleted before the server ever saw it. */
const neverMattered = (el: El, p: Pending) => el.deleted && !p.base && !p.sent;
const isRefused = (el: El, p: Pending) => p.refused !== null && p.refused.nonce === el.nonce;

/** Is there anything the server would take? Needs an 'unsent' slice. */
export function hasWork(s: Slice): boolean {
  if (s.board.sending || s.board.titleBase !== null || s.board.settingsBase !== null) return true;
  for (const [id, p] of s.pending) {
    const el = s.els.get(id);
    if (el && !isRefused(el, p) && !neverMattered(el, p)) return true;
  }
  return false;
}

export type PushPart = Pick<SyncRequest, 'push' | 'elements' | 'title' | 'settings' | 'was'>;

/**
 * The next push, or null when everything is sent. While an earlier one has no
 * answer the same push comes back: only its answer tells which of these copies
 * the server took, and thereby what later changes are based on.
 */
export function nextPush(s: Slice, chunk: Chunk = CHUNK): PushPart | null {
  if (!s.board.sending) choose(s, chunk);
  const { sending } = s.board;
  if (!sending) return null;
  const elements = sending.ids.flatMap((id) => {
    const p = s.pending.get(id);
    if (!p?.sent) return [];
    return [{ el: p.sent, base: p.base && { version: p.base.version, nonce: p.base.nonce } }];
  });
  const { push, title, settings } = sending;
  return {
    push,
    ...(elements.length > 0 && { elements }),
    ...(title !== undefined && { title }),
    ...(settings && { settings }),
    was: { title: s.board.titleBase ?? undefined, settings: s.board.settingsBase ?? undefined },
  };
}

function choose(s: Slice, chunk: Chunk) {
  const ids: string[] = [];
  let bytes = 0;
  for (const [id, p] of s.pending) {
    const el = s.els.get(id);
    if (!el || neverMattered(el, p)) {
      s.setPending(id, null);
      continue;
    }
    if (isRefused(el, p)) continue;
    bytes += JSON.stringify(el).length;
    if (ids.length && (bytes > chunk.bytes || ids.length >= chunk.elements)) break;
    s.setPending(id, { ...p, sent: el, refused: null });
    ids.push(id);
  }
  const { title, titleBase, settings, settingsBase } = s.board;
  if (!ids.length && titleBase === null && settingsBase === null) return;
  s.setBoard({
    sending: {
      push: newPushId(), ids,
      ...(titleBase !== null && { title }),
      ...(settingsBase !== null && { settings }),
    },
  });
}

/** The server said no without storing anything, so the next push may look different. */
export function cancelPush(s: Slice) {
  for (const id of s.board.sending?.ids ?? []) {
    const p = s.pending.get(id);
    if (p) s.setPending(id, { ...p, sent: null });
  }
  s.setBoard({ sending: null });
}

/** Even alone this element of the push is too much for one request. It stays here, and the others go on. */
export function refuseSent(s: Slice, id: string) {
  const p = s.pending.get(id);
  if (p?.sent) s.setPending(id, { ...p, refused: { nonce: p.sent.nonce, code: 'invalid' } });
}

/** How many elements stay on this device because the server does not take them. */
export function refusedIn(s: Slice): Record<RejectCode, number> {
  const count = { invalid: 0, limit: 0 };
  for (const [id, p] of s.pending) {
    const el = s.els.get(id);
    if (el && p.refused && isRefused(el, p)) count[p.refused.code]++;
  }
  return count;
}

/** Elements a full board refused fit again after something was deleted. */
export function retryRefused(s: Slice) {
  for (const [id, p] of s.pending) if (p.refused?.code === 'limit') s.setPending(id, { ...p, refused: null });
}

/* ---------------------------------------------------------------- receiving */

/** Rows an answer can touch. */
export const idsIn = (sent: PushPart | null, r: SyncResponse): string[] => [
  ...new Set([...(sent?.elements ?? []), ...[...r.elements, ...(r.conflicts ?? [])].map((el) => ({ el }))].map(({ el }) => el.id)),
];

/** Takes over an answer: first what became of the push, then what others changed. */
export function settle(s: Slice, sent: PushPart | null, r: SyncResponse) {
  if (sent && s.board.sending?.push === sent.push) acknowledge(s, r);
  for (const el of [...r.elements, ...(r.conflicts ?? [])]) receive(s, el);
  receiveMeta(s, r);
  if (!r.more) s.setBoard({ since: r.rev });
  s.setBoard({ role: r.role, shareMode: r.shareMode });
}

function acknowledge(s: Slice, r: SyncResponse) {
  const { sending } = s.board;
  if (!sending) return;
  const stored = new Set(r.accepted?.elements);
  const refused = new Map(r.rejected?.map(({ id, code }) => [id, code]));
  const conflicts = new Set(r.conflicts?.map((el) => el.id));
  for (const id of sending.ids) {
    const p = s.pending.get(id);
    if (!p?.sent) continue;
    const code = refused.get(id);
    if (stored.has(id)) {
      // Later changes were made on top of the stored copy.
      if (sameCopy(s.els.get(id), p.sent)) s.setPending(id, null);
      else s.setPending(id, { base: p.sent, sent: null, refused: null });
    } else {
      // Ids are random, so a new element can only be there already because an
      // earlier try arrived. The server's copy was made from the one we sent.
      const base = p.base ?? (conflicts.has(id) ? p.sent : null);
      s.setPending(id, { base, sent: null, refused: code ? { nonce: p.sent.nonce, code } : null });
    }
  }
  const { title, settings } = s.board;
  s.setBoard({
    sending: null,
    ...(r.accepted?.title && sending.title !== undefined && { titleBase: settled(sending.title, title) }),
    ...(r.accepted?.settings && sending.settings && { settingsBase: settled(sending.settings, settings) }),
  });
}

/**
 * Viewers are not told what a deleted element said. What this device knows
 * stands in for it, so that no merge meets an element with half its fields.
 */
const whole = (remote: El, known: El | null | undefined): El =>
  remote.deleted && known?.type === remote.type ? ({ ...known, ...remote } as El) : remote;

/** One row of the server, which is always the newest copy there is. */
function receive(s: Slice, row: El) {
  const local = s.els.get(row.id);
  const p = s.pending.get(row.id);
  const remote = whole(row, p?.base ?? local);
  if (!p) {
    if (!sameCopy(local, remote)) s.setEl(remote);
    return;
  }
  if (!local || sameCopy(p.base, remote)) return;
  const merged = combine(p.base, local, remote);
  s.setEl(merged);
  s.setPending(remote.id, merged === remote ? null : { base: remote, sent: null, refused: null });
}

function receiveMeta(s: Slice, r: SyncResponse) {
  const { title, titleBase, settings, settingsBase } = s.board;
  if (r.title !== (titleBase ?? title)) {
    const merged = titleBase === null ? r.title : mergeValue(titleBase, title, r.title);
    s.setBoard({ title: merged, titleBase: settled(r.title, merged) });
  }
  if (!equal(r.settings, settingsBase ?? settings)) {
    const merged = settingsBase === null ? r.settings : mergeSettings(settingsBase, settings, r.settings);
    s.setBoard({ settings: merged, settingsBase: settled(r.settings, merged) });
  }
}

/**
 * End of a complete read: what the server did not mention is gone there, and
 * goes here too unless it has unsent changes. Needs an 'all' slice.
 */
export function sweep(s: Slice, mentioned: ReadonlySet<string>) {
  for (const id of [...s.els.keys()]) if (!mentioned.has(id) && !s.pending.has(id)) s.dropEl(id);
}

/** Makes everything unsent again, for a board that starts over on another account. */
export function startOver(s: Slice) {
  s.setBoard({ since: 0, sending: null, titleBase: null, settingsBase: null, remote: false });
  for (const id of s.els.keys()) s.setPending(id, { base: null, sent: null, refused: null });
}
