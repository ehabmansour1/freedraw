import { createEditor, newId, newSeed, type Editor } from '@/editor/store';
import type { DocSettings, El, Scene } from '@/engine/types';
import { equal, mergeEl, mergeSettings } from '@/sync/merge';
import type { Copy, Push, RejectedElement, SyncResponse } from '@/sync/types';
import { openBoard, type Board } from '../access';
import { openStudio } from '../draw/studio';
import { HttpError } from '../errors';
import { syncBoard } from '../sync';
import { syncSchema, type SyncInput } from '../validate';
import { keepBefore } from './keep';
import { appear, boxOfItems } from './live';
import { explain, PartSaved, Problem } from './problem';
import { redrawThumb } from './thumb';
import type { Work } from './work';

/**
 * A board opened for an AI app. It is the same editor that runs in the browser,
 * only without a screen, and it saves like a browser does: what others changed
 * meanwhile is merged and not overwritten.
 */
export interface Desk {
  board: Board;
  editor: Editor;
  /** The elements as they were loaded. */
  before: Record<string, El>;
  /** The same, and still the same after saving. */
  loaded: Readonly<Record<string, El>>;
  /** Up to where the changes of others are known. */
  rev: number;
  /** The revision that saving led to. */
  saved?: number;
}

/** One answer holds about 3 MB, so the largest boards take some twenty. */
const MAX_PAGES = 40;

async function readAll(work: Work, id: string): Promise<{ elements: Record<string, El>; rev: number; title: string; settings: DocSettings }> {
  const elements: Record<string, El> = {};
  let cursor: Pick<SyncInput, 'since' | 'after'> = { since: 0 };
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = JSON.parse(await syncBoard(id, work.who, { client: work.client, ...cursor })) as SyncResponse;
    for (const el of answer.elements) elements[el.id] = el;
    if (!answer.more) return { elements, rev: answer.rev, title: answer.title, settings: answer.settings };
    cursor = { since: answer.rev, after: answer.after };
  }
  throw new Problem('This board is too large to be opened here.');
}

/** The trash closes a board: nothing changes in it, and nothing gets out. */
export function notInTrash({ trashedAt }: Pick<Board, 'trashedAt'>) {
  if (trashedAt !== null) throw new HttpError(409, 'trashed');
}

const sceneOf = (title: string, settings: DocSettings, elements: El[]): Scene => ({ format: 'freedraw', v: 1, title, settings, elements, files: {} });

/** Opens a board to look at it. */
export async function openDesk(work: Work, id: string): Promise<Desk> {
  const [{ board }, { elements, rev, title, settings }] = await Promise.all([openBoard(id, work.who, 'owner'), readAll(work, id), openStudio()]);
  // The person may write a title at this moment. Only what differs from these is a change of the app.
  return { board: { ...board, title, settings }, editor: createEditor(sceneOf(title, settings, Object.values(elements))), before: elements, loaded: { ...elements }, rev };
}

/** The desk of a board that was just made: everything of `scene` still has to be saved. */
export async function freshDesk(work: Work, id: string, scene: Scene): Promise<Desk> {
  const { board } = await openBoard(id, work.who, 'owner');
  return { board, editor: createEditor(sceneOf(board.title, board.settings, scene.elements)), before: {}, loaded: {}, rev: board.rev };
}

/**
 * Opens a board, lets `change` work on it and saves what came out. Nothing is
 * saved when `change` throws.
 */
export async function changeBoard<T>(work: Work, id: string, change: (editor: Editor, desk: Desk) => T | Promise<T>): Promise<T> {
  const desk = await openDesk(work, id);
  notInTrash(desk.board);
  const result = await change(desk.editor, desk);
  await saveDesk(work, desk);
  const s = desk.editor.getState();
  const touched = Object.values(s.base).filter((el) => !el.deleted && el !== desk.loaded[el.id]).map((el) => el.id);
  appear(work, id, { ids: touched, box: boxOfItems(s, touched) });
  return result;
}

/* ------------------------------------------------------------------ saving */

const copyOf = (el: El | undefined): Copy | null => (el ? { version: el.version, nonce: el.nonce } : null);

/** So much goes to the database at once. */
const MAX_BATCH = 400;
const MAX_BATCH_LENGTH = 700_000;

function batches(pushes: Push[]): Push[][] {
  const out: Push[][] = [];
  let length = Infinity;
  for (const push of pushes) {
    const own = JSON.stringify(push.el).length;
    if (length + own > MAX_BATCH_LENGTH || out[out.length - 1].length >= MAX_BATCH) {
      out.push([]);
      length = 0;
    }
    out[out.length - 1].push(push);
    length += own;
  }
  return out;
}

/** Someone who draws at the same place at the same moment may get in between a few times. */
const TRIES = 5;

/** So many items changed at once are worth a version, too. */
const MANY = 10;

type Meta = Pick<SyncInput, 'title' | 'settings' | 'was'>;

export async function saveDesk(work: Work, desk: Desk, keep?: 'always'): Promise<void> {
  const { base, title, settings } = desk.editor.getState();
  const { board, before } = desk;
  // Made and thrown away on this desk: nobody ever needs to hear of it.
  const all = Object.values(base).filter((el) => el !== before[el.id] && (before[el.id] || !el.deleted));
  // What goes makes room for what comes.
  const changed = [...all.filter((el) => el.deleted), ...all.filter((el) => !el.deleted)];
  const meta = {
    ...(title !== board.title && { title }),
    ...(!equal(settings, board.settings) && { settings }),
  };
  const hasMeta = Object.keys(meta).length > 0;
  if (!changed.length && !hasMeta) return;
  const much = changed.some((el) => el.deleted) || changed.filter((el) => before[el.id]).length >= MANY;
  await keepBefore(work, board, keep ?? (much ? 'sometimes' : 'if-theirs'));

  const parts = batches(changed.map((el) => ({ el, base: copyOf(before[el.id]) })));
  const refused: RejectedElement[] = [];
  let stored = 0;
  try {
    refused.push(...(await push(work, desk, parts[0] ?? [], { ...meta, was: { title: board.title, settings: board.settings } })));
    stored += parts[0]?.length ?? 0;
    for (const part of parts.slice(1)) {
      refused.push(...(await push(work, desk, part)));
      stored += part.length;
    }
  } catch (error) {
    if (!stored) throw error;
    throw new PartSaved(`Only ${stored} of ${changed.length} changes were saved. ${explain(error, 'save')} Read the board before you go on, or things are drawn twice.`, { cause: error });
  } finally {
    const { saved } = desk;
    if (stored || hasMeta) work.later(() => redrawThumb(work, board.id, saved));
  }
  if (refused.length) throw refusal(refused);
}

function refusal(refused: RejectedElement[]): Problem {
  const full = refused.filter((r) => r.code === 'limit').map((r) => r.id);
  const wrong = refused.filter((r) => r.code === 'invalid').map((r) => r.id);
  const why = [
    full.length && `There is no room left for ${full.length} items: ${full.slice(0, 20).join(', ')}. A board holds 5,000 items, and one item 3 MB.`,
    wrong.length && `Not valid: ${wrong.slice(0, 20).join(', ')}.`,
  ].filter(Boolean).join(' ');
  return new PartSaved(`Only a part was saved. ${why}`, { cause: new Problem(why) });
}

/** The title or the settings that did not get in, because somebody else had changed them. Both changes count, so they are sent once more. */
function lostMeta({ title, settings, was }: Meta, now: SyncResponse): Meta {
  const mine = settings && !now.accepted?.settings ? mergeSettings(was?.settings ?? settings, settings, now.settings) : now.settings;
  const lost = { ...(title !== undefined && !now.accepted?.title && { title }), ...(!equal(mine, now.settings) && { settings: mine }) };
  return Object.keys(lost).length ? { ...lost, was: { title: now.title, settings: now.settings } } : {};
}

async function push(work: Work, desk: Desk, pushes: Push[], meta: Meta = {}): Promise<RejectedElement[]> {
  const refused: RejectedElement[] = [];
  let left = pushes;
  let more = meta;
  for (let tries = 0; tries < TRIES; tries++) {
    const input = syncSchema.parse({ client: work.client, since: desk.rev, push: newId(), elements: left, ...more });
    const answer = JSON.parse(await syncBoard(desk.board.id, work.who, input)) as SyncResponse;
    more = lostMeta(more, answer);
    // The answer to a very large change is cut, and then tells less than the board has reached.
    desk.saved = answer.more ? undefined : answer.rev;
    refused.push(...(answer.rejected ?? []));
    const done = new Set([...(answer.accepted?.elements ?? []), ...(answer.rejected ?? []).map((r) => r.id)]);
    const theirs = new Map([...answer.elements, ...(answer.conflicts ?? [])].map((el) => [el.id, el]));
    left = left.flatMap(({ el: mine }): Push[] => {
      if (done.has(mine.id)) return [];
      const other = theirs.get(mine.id);
      // The answer was full; the same question again brings the rest.
      if (!other) return [{ el: mine, base: copyOf(desk.before[mine.id]) }];
      const merged = mergeEl(desk.before[mine.id] ?? null, mine, other);
      desk.before[mine.id] = other;
      if (merged === other) return [];
      const el = { ...merged, version: Math.max(mine.version, other.version) + 1, nonce: newSeed(), updated: Date.now() } as El;
      return [{ el, base: copyOf(other) }];
    });
    if (!left.length && !Object.keys(more).length) return refused;
    // Where both changed the same, this app wins in the end. What the other one had goes into the history before that.
    await keepBefore(work, desk.board, 'if-theirs');
  }
  throw new Problem('Others are changing the same items right now. Read the board again, then try once more.');
}
