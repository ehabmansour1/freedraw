import type { Pt } from '@/engine/types';
import { noteNetwork } from '@/pwa/online';
import { sessionEnded } from './account';
import type { Round } from './link';
import { keepLock } from './locks';
import { HELLO_EVERY, nextPoll, pushDelay, retryDelay } from './pace';
import { picturesIn, sendPictures } from './pictures';
import { VANISHED, type Remote, type Stopped } from './remote';
import { hasWork } from './replica';
import type { NetState } from './status';
import type { Changed } from './tab';
import type { Peer, Presence } from './types';
import { MemoryVault, type Vault } from './vault';

/**
 * Talks to the server about one open board: when to send, when to ask, when to
 * wait. Of all tabs that show the board only one speaks, the first visible one.
 */

export interface Ears {
  key(): string;
  /** Name of this browser on the board, which also gives its colour. */
  client(): string;
  vault(): Vault;
  net(): NetState;
  setNet(patch: Partial<NetState>): void;
  selection(): string[];
  /** The board is being presented here. */
  presenting(): boolean;
  /** The answer changed rows on the device. */
  received(changed: Changed | null): Promise<void>;
  /** The server has everything there is here. */
  settled(): void;
  /** The device copy was taken away under our hands. */
  vanished(): Promise<void>;
  /** Writing to the device failed. */
  failed(error: unknown): Promise<void>;
}

const COLORS = ['#e03131', '#2f9e44', '#1971c2', '#f08c00', '#6741d9', '#c2255c', '#0c8599', '#5c940d'];
const colorOf = (client: string) => COLORS[Array.from(client).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];

export function samePeers(a: Peer[], b: Peer[]) {
  const look = (list: Peer[]) => JSON.stringify(list.map(({ id, name, color, cursor, selection, look, turns }) => [id, name, color, cursor, selection, look, turns]));
  return a === b || look(a) === look(b);
}

export class Speaker {
  /** Set while it is the turn of this tab. */
  private letGo: (() => void) | null = null;
  private waiting: AbortController | null = null;
  private running: Promise<void> | null = null;
  private next: { ask: boolean } | null = null;
  private timer?: ReturnType<typeof setTimeout>;

  /** Counts everything new to send, to see whether something came in during a request. */
  private edits = 0;
  /** Time of the oldest change no request has taken along yet, 0 for none. */
  private firstUnsent = 0;
  /** Pictures a full board has no room for. Sent again only when somebody asks for it. */
  private readonly unplaced = new Set<string>();
  /** How many of them are still on the board. */
  private missed = 0;
  private failures = 0;
  private local = 0;
  private heard = 0;
  private awake = Date.now();
  private hello = 0;
  private cursor: Pt | null = null;
  private pointing = false;

  constructor(
    public remote: Remote,
    public name: string,
    private readonly ears: Ears,
  ) {}

  get leads() {
    return this.letGo !== null;
  }

  /** Asks for the turn. It comes at once, or when the tab that has it is hidden or closed. */
  lead() {
    if (this.letGo || this.waiting) return;
    if (this.ears.vault() instanceof MemoryVault) {
      // No other tab can speak for what is only in this page, and this one not for the device copy.
      this.letGo = () => undefined;
      return void this.run(true);
    }
    if (document.hidden) return;
    const waiting = (this.waiting = new AbortController());
    keepLock(this.ears.key(), waiting.signal, () => new Promise<void>((resolve) => {
      this.waiting = null;
      this.letGo = resolve;
      void this.run(true);
    }));
  }

  yield() {
    clearTimeout(this.timer);
    this.waiting?.abort();
    this.waiting = null;
    this.letGo?.();
    this.letGo = null;
  }

  /* ------------------------------------------------------------------ when */

  /** There is something new to send, from this tab or from another one. */
  sendSoon(mine: boolean) {
    this.edits++;
    if (mine) this.local = Date.now();
    this.firstUnsent ||= Date.now();
    if (!this.ears.net().unsent) this.ears.setNet({ unsent: true });
    if (!this.failures && !this.running) this.sendLater();
  }

  private sendLater() {
    const { shareMode, peers } = this.ears.net();
    this.runIn(pushDelay({ now: Date.now(), shareMode, others: peers.length, first: this.firstUnsent }), false);
    // A device that cannot store it says so when the change itself is stored.
    if (this.letGo) void this.remote.link.prepare().catch(() => undefined);
  }

  /** The page closes at this very moment: what waits is sent without looking at the device again. */
  farewell() {
    if (this.letGo && !this.ears.net().stop) this.remote.link.farewell();
  }

  /** Whatever stopped or paused us may be over. */
  again(): Promise<void> {
    this.failures = 0;
    this.unplaced.clear();
    const { stop } = this.ears.net();
    // Looking never stopped; whether writing is allowed again comes with the answer.
    if (stop && stop !== 'read_only') this.ears.setNet({ stop: null });
    this.lead();
    return this.run(true);
  }

  /** The person is at the page. Asking starts again if it had fallen asleep, or at once when they just came. */
  wake(arrived: boolean) {
    const now = Date.now();
    if (!arrived && now - this.awake < 3_000) return;
    const asleep = this.poll() === null;
    this.awake = now;
    if (arrived || (asleep && this.poll() !== null)) void this.run(true);
  }

  point(p: Pt | null) {
    this.cursor = p && { x: Math.round(p.x), y: Math.round(p.y) };
    this.pointing = true;
  }

  selected() {
    this.pointing = true;
  }

  rename(name: string) {
    this.name = name;
    this.hello = 0;
    void this.run(true);
  }

  private poll() {
    const { role, shareMode, assisted, peers } = this.ears.net();
    const { heard, local, awake, pointing } = this;
    const helped = peers.some((p) => p.id.startsWith('ai-')) || (assisted && this.ears.presenting());
    return nextPoll({ now: Date.now(), role, shareMode, assisted, helped, others: peers.length, pointing: pointing && shareMode !== 'off', heard, local, awake });
  }

  private runIn(ms: number, ask: boolean) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(ask), ms);
  }

  /* ------------------------------------------------------------------ what */

  /** One exchange at a time. Asked for during another one, it follows right behind. */
  run(ask: boolean): Promise<void> {
    const { stop } = this.ears.net();
    if (!this.letGo || (stop && stop !== 'read_only')) return Promise.resolve();
    if (this.running) {
      this.next = { ask: ask || !!this.next?.ask };
      return this.running;
    }
    clearTimeout(this.timer);
    this.running = this.exchange(ask)
      .catch((error: unknown) => this.ears.failed(error).then(() => this.runIn(0, true)))
      .then(() => {
        this.running = null;
        const { next } = this;
        this.next = null;
        if (next) return this.run(next.ask);
      });
    return this.running;
  }

  private async exchange(ask: boolean) {
    const { remote } = this;
    const before = this.edits;
    this.firstUnsent = 0;
    const refused = await remote.create();
    if (refused) return this.refused(refused);
    for (let question = ask; ; question = false) {
      const round = await remote.link.round(question, this.presence());
      if (round.kind === 'gone') return this.refused(VANISHED);
      if (round.kind === 'refused') {
        if (round.again) continue;
        return this.refused(round.refusal);
      }
      this.ears.setNet({ refused: { ...round.refused, limit: round.refused.limit + this.missed } });
      if (round.kind === 'idle') break;
      noteNetwork(true);
      await this.took(round);
      if (!round.more) break;
    }
    // Changes of somebody who may only look now stay here, and they have to know.
    const { role } = this.ears.net();
    if (role === 'view') this.ears.setNet({ stop: (await this.ears.vault().update('unsent', hasWork)) ? 'read_only' : null });
    const left = await sendPictures(this.ears.vault(), remote.at, this.unplaced);
    await this.countMissed();
    if (left) return this.refused(left);
    this.succeeded(before);
  }

  /** A picture that was deleted again is not missed. */
  private async countMissed() {
    const { unplaced, missed } = this;
    const shown = unplaced.size ? await this.ears.vault().update('all', (s) => picturesIn(s.els.values())) : [];
    this.missed = (shown ?? []).filter((id) => unplaced.has(id)).length;
    const { refused } = this.ears.net();
    if (this.missed !== missed) this.ears.setNet({ refused: { ...refused, limit: refused.limit - missed + this.missed } });
  }

  private async took({ answer, changed }: Extract<Round, { kind: 'done' }>) {
    if (!answer) return;
    const { role, shareMode, assisted = false, peers } = answer;
    const net = this.ears.net();
    const own = new Set(answer.accepted?.elements);
    if (answer.elements.some((el) => !own.has(el.id)) || !samePeers(peers, net.peers)) this.heard = Date.now();
    this.ears.setNet({ role, shareMode, assisted, stop: role === 'view' ? net.stop : null });
    await this.ears.received(changed.ids.length || changed.meta ? changed : null);
    // An app may turn to a slide it has just drawn, so the drawing has to be there before the turn.
    this.ears.setNet({ peers });
  }

  private succeeded(before: number) {
    this.failures = 0;
    const calm = before === this.edits;
    const { refused, stop } = this.ears.net();
    this.ears.setNet({ reach: 'ok', unsent: !calm || refused.invalid + refused.limit > 0 || stop === 'read_only' });
    if (!calm) return this.sendLater();
    this.ears.settled();
    this.rest();
  }

  /** Until it is time to ask again, if anybody needs to know. */
  private rest() {
    const wait = this.poll();
    if (wait !== null && !document.hidden) this.runIn(wait, true);
  }

  private async refused(why: Stopped) {
    if (why === VANISHED) return this.ears.vanished();
    const { status, code } = why;
    noteNetwork(status !== 0);
    if (status === 401) {
      sessionEnded();
      return this.ears.setNet({ stop: 'signed_out' });
    }
    if (status === 404) return this.ears.setNet({ stop: 'gone' });
    if (code === 'limit') return this.ears.setNet({ stop: 'no_room' });
    if (code === 'read_only') {
      // Looking is still allowed. Sending starts again when the link lets us.
      await this.ears.vault().update([], (s) => s.setBoard({ role: 'view' }));
      this.ears.setNet({ role: 'view', reach: 'ok', stop: this.ears.net().unsent ? 'read_only' : null });
      return this.rest();
    }
    this.failures++;
    const busy = status === 429;
    // One stumble of the server is no news.
    const reach = status === 0 ? 'offline' : busy ? 'busy' : this.failures > 2 ? 'server' : this.ears.net().reach;
    this.ears.setNet({ reach });
    if (!document.hidden) this.runIn(retryDelay(this.failures + (busy ? 3 : 0)), true);
  }

  /** Who and where we are, when there is somebody to see it or it is time to say hello. */
  private presence(): Presence | undefined {
    const { role, shareMode, peers } = this.ears.net();
    if (shareMode === 'off' || role === 'view' || !this.name) return undefined;
    const now = Date.now();
    if (now - this.hello < HELLO_EVERY && !(peers.length && this.pointing)) return undefined;
    this.hello = now;
    this.pointing = false;
    return { name: this.name.slice(0, 80), color: colorOf(this.ears.client()), cursor: this.cursor, selection: this.ears.selection().slice(0, 50) };
  }
}
