import { api, type Refusal } from './api';
import { Link } from './link';
import { boardPath, sendPictures, type Address } from './pictures';
import type { DrawingMeta, SyncRequest, SyncResponse } from './types';
import type { Vault } from './vault';

/** One board on the server, seen from one copy of it on this device. */

/** The device copy disappeared, for example because another tab moved it to an account. */
export const VANISHED = 'vanished';
export type Stopped = Refusal | typeof VANISHED;

export class Remote {
  readonly link: Link;
  /** The page is closing: requests have to outlive it. */
  leaving = false;

  constructor(
    private vault: Vault,
    readonly at: Address,
    signal?: AbortSignal,
  ) {
    const send = (body: SyncRequest) => api<SyncResponse>('POST', `${boardPath(at)}/sync`, { body, token: at.token, leaving: this.leaving, signal });
    this.link = new Link(vault, send, signal);
  }

  use(vault: Vault) {
    this.vault = this.link.vault = vault;
  }

  /** Makes sure the server has the board. Repeating it is harmless. */
  async create(): Promise<Stopped | null> {
    const board = await this.vault.update([], (s) => s.board);
    if (!board) return VANISHED;
    if (board.remote) return null;
    const { title, titleBase, settings, settingsBase } = board;
    const answer = await api<{ item: DrawingMeta }>('POST', '/api/drawings', {
      body: { id: this.at.id, title: titleBase ?? title, settings: settingsBase ?? settings },
    });
    if (!answer.ok) return answer;
    await this.vault.update([], (s) => s.setBoard({ remote: true, role: 'owner' }));
    return null;
  }

  /** Sends and fetches until both sides have the same. Returns what stopped it, or null. */
  async finish(ask: boolean): Promise<Stopped | null> {
    const refused = await this.create();
    if (refused) return refused;
    for (;;) {
      const round = await this.link.round(ask);
      if (round.kind === 'gone') return VANISHED;
      if (round.kind === 'idle' || (round.kind === 'done' && !round.more)) break;
      if (round.kind === 'refused' && !round.again) return round.refusal;
    }
    return sendPictures(this.vault, this.at);
  }
}
