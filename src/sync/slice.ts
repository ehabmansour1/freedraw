import { DEFAULT_SETTINGS } from '@/editor/store';
import type { DocSettings, El } from '@/engine/types';
import type { RejectCode, Role, ShareMode } from './types';

export const newPushId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

/** What this device keeps of a board, and the part of it one transaction works on. */

/** Version of the records below. Raise it together with a step in upgradeBoard(). */
export const SCHEMA = 1;

/** A push on its way. It is repeated unchanged until an answer arrives. */
export interface Sending {
  push: string;
  ids: string[];
  title?: string;
  settings?: DocSettings;
}

export interface StoredBoard {
  /** `scope/id`. Two accounts on one device have different scopes. */
  key: string;
  scope: string;
  id: string;
  /** SCHEMA at the time of writing. */
  v: number;

  title: string;
  settings: DocSettings;
  /** Last server copy while the local one differs, otherwise null. */
  titleBase: string | null;
  settingsBase: DocSettings | null;

  /** Name of this browser towards the server. */
  client: string;
  /** Everything up to this revision has been received. */
  since: number;
  /** The connection whose answers count, see link.ts. */
  link: string;
  sending: Sending | null;
  /** The server has this board. Never true for a guest board. */
  remote: boolean;
  role: Role;

  /** Visible elements. */
  count: number;
  /** Elements waiting to be sent. */
  unsent: number;
  createdAt: number;
  updatedAt: number;
  starred: boolean;
  trashedAt: number | null;
  shareMode: ShareMode;
  shareToken: string | null;
  /** Thumbnail on the server, 0 for none. */
  thumbRev: number;
  /** What the server's list said last. It may know of newer changes than this device has received. */
  listed: { rev: number; count: number; updatedAt: number } | null;
  /** Changes made in the board list that the server has not confirmed. */
  todo: { starred?: true; trashed?: true; deleted?: true };
  /** Where a guest board is moving to. Kept, so that an interrupted move goes on instead of starting twice. */
  claim: { user: string; id: string } | null;
}

export const newBoard = (scope: string, id: string, known: Partial<StoredBoard>): StoredBoard => ({
  key: `${scope}/${id}`, scope, id, v: SCHEMA, title: '', settings: DEFAULT_SETTINGS, titleBase: null, settingsBase: null,
  client: newPushId(), since: 0, link: '', sending: null, remote: false, role: 'owner', count: 0, unsent: 0,
  createdAt: Date.now(), updatedAt: Date.now(), starred: false, trashedAt: null, shareMode: 'off', shareToken: null,
  thumbRev: 0, listed: null, todo: {}, claim: null, ...known,
});

/** Something waits for the server. Rows the server refused count too: they are on this device only. */
export const isUnsent = (b: StoredBoard) =>
  !b.remote || b.unsent > 0 || b.sending !== null || b.titleBase !== null || b.settingsBase !== null;

const hasTodo = ({ todo }: StoredBoard) => !!(todo.starred || todo.trashed || todo.deleted);

/** The server lacks something about this board, be it only a star. */
export const isPending = (b: StoredBoard) => isUnsent(b) || hasTodo(b);

/** The elements are here, not just the line in the list. With unsent work it was drawn on here, even if the server never answered. */
export const isLoaded = (b: StoredBoard) => !b.remote || b.since > 0 || b.unsent > 0;

/**
 * A guest board on its way to the account can be here twice: the account knows
 * its name as soon as the server does, but the drawing only at the end.
 */
export const fuller = (own: StoredBoard | undefined, guest: StoredBoard | undefined) =>
  own && (isLoaded(own) || !guest || !isLoaded(guest)) ? own : guest;

/** An element the server does not have yet in this form. */
export interface Pending {
  /** Last copy received from the server: the base of the next merge. null: never seen there. */
  base: El | null;
  /** Copy in the push that is on its way. */
  sent: El | null;
  /** The server refused this copy; it is not sent again until the element changes. */
  refused: { nonce: number; code: RejectCode } | null;
}

/** Rows a transaction needs: some elements, everything unsent with its elements, or the whole board. */
export type Need = readonly string[] | 'unsent' | 'all';

/**
 * Loaded rows of one board. The pure functions of replica.ts read and change
 * them here, and the vault writes what was touched, all in one transaction.
 */
export class Slice {
  readonly touchedEls = new Set<string>();
  readonly touchedPending = new Set<string>();
  touchedBoard = false;

  constructor(
    public board: StoredBoard,
    readonly els: Map<string, El>,
    readonly pending: Map<string, Pending>,
  ) {}

  setBoard(patch: Partial<StoredBoard>) {
    // Most answers bring nothing new, and then nothing has to be written.
    const keys = Object.keys(patch) as (keyof StoredBoard)[];
    if (keys.every((key) => Object.is(this.board[key], patch[key]))) return;
    this.board = { ...this.board, ...patch };
    this.touchedBoard = true;
  }

  setEl(el: El) {
    this.tally(el.id, el);
    this.els.set(el.id, el);
    this.touchedEls.add(el.id);
  }

  dropEl(id: string) {
    this.tally(id, undefined);
    this.els.delete(id);
    this.touchedEls.add(id);
  }

  setPending(id: string, next: Pending | null) {
    const change = Number(next !== null) - Number(this.pending.has(id));
    if (next) this.pending.set(id, next);
    else this.pending.delete(id);
    this.touchedPending.add(id);
    if (change) this.setBoard({ unsent: this.board.unsent + change });
  }

  private tally(id: string, next: El | undefined) {
    const alive = (el: El | undefined) => Number(el !== undefined && !el.deleted);
    const change = alive(next) - alive(this.els.get(id));
    if (change) this.setBoard({ count: this.board.count + change });
  }
}
