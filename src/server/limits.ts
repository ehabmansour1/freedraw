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

/** Searchable text kept on a board row. */
export const MAX_SEARCH = 200_000;

/**
 * How far a pushed version may run ahead. Versions rise with every pointer move,
 * so hours offline add up; anything higher is lowered to this.
 */
export const MAX_VERSION_JUMP = 1_000_000;

/** Elements in one answer. Functions may send 4.5 MB, and a push of 4 MB must fit in an answer too. */
export const PAGE_BYTES = 3_000_000;

/**
 * What the last push of a browser achieved is remembered this long: a device
 * that lost the answer may stay in a drawer for months. It is one small row.
 */
export const RECEIPT_TTL = 365 * DAY;

export const PRESENCE_TTL = 20_000;
export const MAX_PEERS = 50;

export const SNAPSHOT_EVERY = 10 * MINUTE;
export const KEEP_SNAPSHOTS = 40;
export const MAX_NAMED_VERSIONS = 100;

export const TOMBSTONE_TTL = 30 * DAY;
export const TRASH_TTL = 30 * DAY;

/** Pictures nobody uses are kept this long, in case an undo or a slow push needs them. */
export const UNUSED_IMAGE_TTL = DAY;
