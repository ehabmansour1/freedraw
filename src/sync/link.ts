import type { Refusal, Reply } from './api';
import { cancelPush, CHUNK, hasWork, idsIn, nextPush, refusedIn, retryRefused, settle, sweep, type Chunk } from './replica';
import { newPushId } from './slice';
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
  /** `again`: a smaller push may pass. */
  | { kind: 'refused'; refusal: Refusal; again: boolean }
  /** The board is not on this device any more. */
  | { kind: 'gone' };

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

  constructor(
    public vault: Vault,
    private readonly send: Send,
  ) {}

  /** `ask` also makes a request when there is nothing to send. */
  async round(ask: boolean, presence?: Presence): Promise<Round> {
    const start = await this.vault.update('unsent', (s) => {
      if (s.board.link !== this.name) this.cursor = this.mentioned = null;
      s.setBoard({ link: this.name });
      return {
        client: s.board.client,
        since: s.board.since,
        push: s.board.role === 'view' ? null : nextPush(s, this.chunk),
        refused: refusedIn(s),
      };
    });
    if (!start) return { kind: 'gone' };
    const { client, since, push } = start;
    if (!push && !this.cursor && !ask) return { kind: 'idle', refused: start.refused };

    const reply = await this.send({ client, since, ...this.cursor, ...push, ...(presence && { presence }) });
    if (!reply.ok) return this.refused(reply);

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
    if (changed === 'late') return { kind: 'done', more: true, changed: { ids: [], meta: false }, answer: null, refused: start.refused };
    if (complete) this.mentioned = null;
    this.cursor = answer.more && answer.after ? { since: answer.rev, after: answer.after } : null;

    const freed = push?.elements?.some(({ el, base }) => el.deleted && base);
    const left = push && (await this.vault.update('unsent', (s) => {
      if (freed) retryRefused(s);
      return { work: hasWork(s), refused: refusedIn(s) };
    }));
    return { kind: 'done', more: !!answer.more || !!left?.work, changed, answer, refused: left?.refused ?? start.refused };
  }

  private async refused(refusal: Refusal): Promise<Round> {
    // Without an answer, or with an error of the server, the push may have been stored.
    if (refusal.status < 400 || refusal.status >= 500) return { kind: 'refused', refusal, again: false };
    await this.vault.update('unsent', (s) => {
      if (s.board.link === this.name) cancelPush(s);
    });
    const again = refusal.code === 'too_large' && this.chunk.elements > 1;
    if (again) this.chunk = { bytes: this.chunk.bytes / 2, elements: Math.ceil(this.chunk.elements / 2) };
    return { kind: 'refused', refusal, again };
  }
}
