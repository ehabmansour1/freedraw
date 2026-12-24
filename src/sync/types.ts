/**
 * What travels between the browser and the server. Both sides import this file,
 * so it holds types only.
 */
import type { Cue, Peer } from '@/editor/store';
import type { DocSettings, El, Pt } from '@/engine/types';

export type { Peer };

export type Role = 'owner' | 'edit' | 'view';
export type ShareMode = 'off' | 'view' | 'edit';

/** One board in a list. All times are epoch milliseconds of the server clock. */
export interface DrawingMeta {
  id: string;
  title: string;
  /** Goes up by one with each accepted push. */
  rev: number;
  starred: boolean;
  shareMode: ShareMode;
  /** Set while the board is shared. Only the owner sees it. */
  shareToken: string | null;
  /** Elements that are not deleted. */
  count: number;
  /** `rev` the saved thumbnail shows, 0 when there is none. Use as `/thumb?v=`. */
  thumbRev: number;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
}

export interface CreateRequest {
  id: string;
  title: string;
  settings: DocSettings;
}

export interface PatchRequest {
  title?: string;
  starred?: boolean;
  trashed?: boolean;
}

export interface ShareRequest {
  mode: ShareMode;
  /** Makes a new link; the old one stops working. */
  rotate?: boolean;
}

export interface Presence extends Cue {
  name: string;
  color: string;
  /** Base-space cursor. */
  cursor: Pt | null;
  selection: string[];
}

/** Names one stored copy of an element. */
export interface Copy {
  version: number;
  nonce: number;
}

/** One pushed element and the server copy it was made from, null for a new one. */
export interface Push {
  el: El;
  base: Copy | null;
}

export interface SyncRequest {
  /** Random id of this browser on this board. */
  client: string;
  /** Last `rev` this client has seen completely, 0 for never. */
  since: number;
  /** The rest of a cut answer: elements of `since` that come after this id. */
  after?: string;
  /**
   * Names this push. A push whose answer got lost is repeated with the same
   * name and content, and the answer still says what was stored the first time.
   */
  push?: string;
  elements?: Push[];
  title?: string;
  settings?: DocSettings;
  /** The title and settings the pushed ones were made from. */
  was?: { title?: string; settings?: DocSettings };
  presence?: Presence;
}

/**
 * invalid: breaks the element rules and will not be accepted as it is.
 * limit: the board or its owner's account has no room for it, by number or by bytes.
 */
export type RejectCode = 'invalid' | 'limit';

export interface RejectedElement {
  id: string;
  code: RejectCode;
}

/** What a push achieved, now or when it arrived for the first time. */
export interface Accepted {
  elements: string[];
  title?: true;
  settings?: true;
}

export interface SyncResponse {
  /** Next `since`. */
  rev: number;
  /** The answer was cut at about 3 MB: ask again with `since: rev` and this `after`. */
  more?: true;
  after?: string;
  /** The cursor was too old: this is the whole board from the start, forget everything else. */
  reset?: true;
  /** Rows changed after the cursor, tombstones and this client's own rows included. */
  elements: El[];
  accepted?: Accepted;
  /** Current copies of pushed elements that somebody else changed first. Merge and push again. */
  conflicts?: El[];
  /** Pushed elements that cannot be stored. The rest of the push was. */
  rejected?: RejectedElement[];
  title: string;
  settings: DocSettings;
  role: Role;
  shareMode: ShareMode;
  /** An AI app is connected to the account of the owner, who alone is told: then a private board can change by itself. */
  assisted?: true;
  /** Others on the board in the last 20 seconds. Always empty for viewers. */
  peers: Peer[];
}

export interface VersionMeta {
  id: string;
  /** null: made automatically. */
  name: string | null;
  rev: number;
  count: number;
  /** When the board looked like this. */
  createdAt: number;
}

export interface VersionContent {
  elements: El[];
  settings: DocSettings;
  title: string;
}

export interface ShareInfo {
  id: string;
  title: string;
  role: 'edit' | 'view';
  /** Display name, never the email address. */
  ownerName: string;
}

/** Which optional ways to sign in are set up. */
export interface PublicConfig {
  google: boolean;
  reset: boolean;
}

/** Who an AI app says it is, and what is known about where it runs. */
export interface AppInfo {
  /** Its own words: anything may stand here. */
  name: string;
  /** The site behind it, null when none is known. */
  site: string | null;
  /** It runs on the device of the person, where any program can use any name. */
  local: boolean;
}

/** An AI app that may work on the boards of an account. */
export interface Connection extends AppInfo {
  id: string;
  canEdit: boolean;
  createdAt: number;
  /** null: not since it was connected. */
  usedAt: number | null;
}

/**
 * Body of every failed request: `{ error }`.
 *
 * unauthorized 401: no session and no share token, so sign in again.
 * not_found    404: the board does not exist, or is closed to this caller.
 * read_only    403: a viewer tried to write.
 * forbidden    403: the write came from another site.
 * conflict     409: the board id belongs to someone else.
 * not_trashed  409: only boards in the trash can be deleted for good.
 * too_large    413: the body, picture or thumbnail is too big.
 * limit        413: the board or the account is full; nothing was stored.
 * busy         429: too many requests from this person or through this link; wait a minute.
 */
export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'read_only'
  | 'not_found'
  | 'conflict'
  | 'not_trashed'
  | 'trashed'
  | 'too_large'
  | 'limit'
  | 'unsupported'
  | 'busy'
  | 'server';

export interface ApiError {
  error: ApiErrorCode;
}
