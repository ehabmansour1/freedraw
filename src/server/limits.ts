/** Limits of docs/ARCHITECTURE.md, and the smaller ones that follow from them. */

const KB = 1024;
const MB = 1024 * KB;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const MAX_BODY = 4 * MB;
export const MAX_IMAGE = MB;
export const MAX_THUMB = 256 * KB;

export const MAX_BOARDS = 500;
export const MAX_ELEMENTS = 5_000;
export const MAX_IMAGES = 200;
export const MAX_TEXT = 20_000;
export const MAX_POINTS = 2_000;
export const MAX_TITLE = 200;

/**
 * What a board and all boards of an account may take, see storage.ts. Deleted
 * elements, pictures and versions count too, because they fill the database as well.
 */
export const MAX_BOARD_BYTES = 60 * MB;
export const MAX_ACCOUNT_BYTES = 250 * MB;

/**
 * Moving an element writes longer numbers, and that has to work on a full board
 * too. So elements may grow a little beyond the limits, all together up to the slack.
 */
export const NUDGE_BYTES = 256;
export const SLACK_BYTES = 4 * MB;

/** What stays on a board besides the drawing itself. */
export interface Leftovers {
  /** Newest deleted elements. */
  deletions: number;
  deletionBytes: number;
  /**
   * Automatic versions. The last one always stays, then those with what a person had before an app changed it, the newest
   * ones, and the first of every hour of the last day and of every day of the last weeks. So many changes in a short time
   * do not push out everything from before.
   */
  versions: number;
  versionBytes: number;
  newest: number;
}
export const KEEP: Leftovers = { deletions: 10_000, deletionBytes: 5 * MB, versions: 40, versionBytes: 10 * MB, newest: 10 };
/** New work matters more than old leftovers. */
export const KEEP_WHEN_FULL: Leftovers = { deletions: 500, deletionBytes: MB, versions: 5, versionBytes: 2 * MB, newest: 2 };
export const HOURLY_VERSIONS = DAY;
export const DAILY_VERSIONS = 21 * DAY;

/** Searchable text kept on a board row. */
export const MAX_SEARCH = 200_000;

/**
 * How far a pushed version may run ahead. Versions rise with every pointer move,
 * so hours offline add up; anything higher is lowered to this.
 */
export const MAX_VERSION_JUMP = 1_000_000;

/** Elements in one answer, which can have 4.5 MB in all. One that is larger than this alone is not taken. */
export const PAGE_BYTES = 3_000_000;

/**
 * What the last push of a browser achieved is remembered for so many browsers of
 * a board, however long ago: a device that lost the answer may stay in a drawer for months.
 */
export const KEEP_RECEIPTS = 200;

export const PRESENCE_TTL = 20_000;
export const MAX_PEERS = 50;

export const SNAPSHOT_EVERY = 10 * MINUTE;
export const MAX_NAMED_VERSIONS = 100;
/** AI apps cannot delete versions, so they leave some room for the person. */
export const MAX_NAMED_BY_APPS = 80;

export const TOMBSTONE_TTL = 30 * DAY;
export const TRASH_TTL = 30 * DAY;

/** Pictures nobody uses are kept this long, in case an undo or a slow push needs them. */
export const UNUSED_IMAGE_TTL = DAY;
