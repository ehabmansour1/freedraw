import type { Refusal, Reply } from './api';
import { retryDelay } from './pace';
import { cancelPush, CHUNK, hasWork, idsIn, nextPush, refusedIn, refuseSent, retryRefused, settle, sweep, type Chunk, type PushPart } from './replica';
import { newPushId, type Slice } from './slice';
import type { Changed } from './tab';
import type { Presence, RejectCode, SyncRequest, SyncResponse } from './types';
import type { Vault } from './vault';

/** One request at a time between the device copy of a board and the server. */

export type Refused = Record<RejectCode, number>;

export type Send = (request: SyncRequest) => Promise<Reply<SyncResponse>>;

/** `refused`: how many elements stay here because the server does not take them. */
export type Round =
  /** Nothing to send, so nothing was asked. */
  | { kind: 'idle'; refused: Refused }
  /** `more`: another round is needed right away. */
  | { kind: 'done'; more: boolean; changed: Changed; answer: SyncResponse | null; refused: Refused }
  /** `again`: a smaller push, or the rest of it, may pass. */
  | { kind: 'refused'; refusal: Refusal; again: boolean }
  /** The board is not on this device any more. */
  | { kind: 'gone' };

/** What a browser still takes along from a page that closes, see KEEPALIVE_BYTES in api.ts. */
const PARTING: Chunk = { bytes: 25_000, elements: 200 };

/** Two pages that ask for the same board at the same time make each other's answers late. */
const LATE_IN_A_ROW = 5;
/** After that it is no better than a server that does not answer. */
const CROWDED: Refusal = { ok: false, status: 503, code: null };

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => resolve(), { once: true });
  });

export class Link {
  /**
   * A closing page can still get an answer while the next one is already
   * asking. Taken over out of order, the older answer would put old copies over
   * new ones and move the cursor past rows that nobody received. So each
   * connection signs the board, and only the last one to sign may write.
   */
  private readonly name = newPushId();
  /** Position inside an answer that comes in pieces. */
  private cursor: { since: number; after: string } | null = null;
  /** Ids received since the server asked to start over. */
  private mentioned: Set<string> | null = null;
  private chunk: Chunk = CHUNK;
  /** Answers in a row that came after somebody else had signed. */
  private late = 0;
  private busy = false;
  /** A push that is chosen and stored, but has not been sent. */
  private ready: { name: string; request: SyncRequest } | null = null;

  /** `signal`: nobody waits for the board any more. */
  constructor(
    public vault: Vault,
    private readonly send: Send,
    private readonly signal?: AbortSignal,
  ) {}

  /**
   * Chooses the next push without sending it. A page that closes has no time
   * to read the device: what goes out then has to be here, and on the device
   * it has to say already that it may have been sent.
   */
  async prepare(): Promise<void> {
    await this.vault.update('unsent', (s) => {
      if (this.busy || !s.board.remote || s.board.role === 'view') return;
      this.takeBack(s);
      // An earlier one without an answer goes first, and it is not known what became of it.
      if (s.board.sending) return;
      const { client, since } = s.board;
      const push = nextPush(s, PARTING);
      if (push?.push) this.ready = { name: push.push, request: { client, since, ...push } };
    });
  }

  /** The page closes now. Nobody waits for the answer; the next visit repeats the push and learns what became of it. */
  farewell(): void {
    if (this.ready && !this.busy) void this.send(this.ready.request);
    this.ready = null;
  }

  /** What was prepared and never sent can be chosen anew, together with later changes. */
  private takeBack(s: Slice) {
    if (this.ready && s.board.sending?.push === this.ready.name) cancelPush(s);
    this.ready = null;
  }

  /** `ask` also makes a request when there is nothing to send. */
  async round(ask: boolean, presence?: Presence): Promise<Round> {
    this.busy = true;
    try {
      return await this.exchange(ask, presence);
    } finally {
      this.busy = false;
    }
  }

  private async exchange(ask: boolean, presence?: Presence): Promise<Round> {
    const start = await this.vault.update('unsent', (s) => {
      this.takeBack(s);
      if (s.board.link !== this.name) this.cursor = this.mentioned = null;
      s.setBoard({ link: this.name });
      return {
        client: s.board.client,
        since: s.board.since,
        role: s.board.role,
        push: s.board.role === 'view' ? null : nextPush(s, this.chunk),
        refused: refusedIn(s),
      };
    });
    if (!start) return { kind: 'gone' };
    const { client, since, push } = start;
    if (!push && !this.cursor && !ask) return { kind: 'idle', refused: start.refused };

    const reply = await this.send({ client, since, ...this.cursor, ...push, ...(presence && { presence }) });
    if (!reply.ok) return this.refused(reply, push);

    const answer = reply.data;
    if (answer.reset) this.mentioned = new Set();
    for (const el of [...answer.elements, ...(answer.conflicts ?? [])]) this.mentioned?.add(el.id);
    const complete = !answer.more && this.mentioned;
    const changed = await this.vault.update(complete ? 'all' : idsIn(push, answer), (s): Changed | 'late' => {
      const { title, settings, link } = s.board;
      if (link !== this.name) return 'late';
      settle(s, push, answer);
      if (complete) sweep(s, complete);
      return { ids: [...s.touchedEls], meta: s.board.title !== title || s.board.settings !== settings };
    });
    if (!changed) return { kind: 'gone' };
    if (changed === 'late') {
      if (++this.late > LATE_IN_A_ROW) return { kind: 'refused', refusal: CROWDED, again: false };
      // Asked again at once every time, the two would take the turn from each other without end.
      if (this.late > 1) await pause(retryDelay(this.late - 1), this.signal);
      return { kind: 'done', more: true, changed: { ids: [], meta: false }, answer: null, refused: start.refused };
    }
    this.late = 0;
    if (complete) this.mentioned = null;
    this.cursor = answer.more && answer.after ? { since: answer.rev, after: answer.after } : null;

    const freed = push?.elements?.some(({ el, base }) => el.deleted && base);
    // A link that allowed only looking may let us write now, and there may be something from before.
    const mayWrite = start.role === 'view' && answer.role !== 'view';
    const left = push || mayWrite
      ? await this.vault.update('unsent', (s) => {
          if (freed) retryRefused(s);
          return { work: hasWork(s), refused: refusedIn(s) };
        })
      : null;
    return { kind: 'done', more: !!answer.more || !!left?.work, changed, answer, refused: left?.refused ?? start.refused };
  }

  private async refused(refusal: Refusal, push: PushPart | null): Promise<Round> {
    // Without an answer, or with an error of the server, the push may have been stored.
    if (refusal.status < 400 || refusal.status >= 500) return { kind: 'refused', refusal, again: false };
    const sent = push?.elements ?? [];
    // The hosting has a limit of its own and says so without our code.
    const again = refusal.status === 413 && refusal.code !== 'limit' && sent.length > 0;
    await this.vault.update('unsent', (s) => {
      if (s.board.link !== this.name) return;
      if (again && sent.length === 1) refuseSent(s, sent[0].el.id);
      cancelPush(s);
    });
    if (again && sent.length > 1) this.chunk = { bytes: this.chunk.bytes / 2, elements: Math.ceil(sent.length / 2) };
    return { kind: 'refused', refusal, again };
  }
}
