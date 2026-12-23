import type { Scene } from '@/engine/types';
import type { Remote } from './remote';
import { sendThumb, storeThumb } from './thumbs';

/** Decides when a board gets a new picture for the list and for link previews. */

const WAIT = 4_000;
const SEND_EVERY = 20_000;

export interface Sitter {
  key(): string;
  scene(): Scene;
  /** False while somebody draws, or when the picture is another tab's business. */
  ready(): boolean;
  /** Where to send it, null while the server does not have the drawing itself. */
  remote(): Remote | null;
  /** `rev`: the server has it under this number. */
  done(rev?: number): void;
}

export class Portrait {
  private due = false;
  private timer?: ReturnType<typeof setTimeout>;
  private sentAt = 0;

  constructor(private readonly o: Sitter) {}

  /** The board looks different now. */
  touch() {
    this.due = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.make(), WAIT);
  }

  /** `last`: the page is closing, so nothing can wait. */
  async make(last = false) {
    clearTimeout(this.timer);
    if (this.due && this.o.ready()) {
      this.due = false;
      try {
        await storeThumb(this.o.key(), this.o.scene());
        this.o.done();
      } catch {
        // Without a picture the list shows a drawn placeholder.
      }
    }
    await this.send(last);
  }

  async send(last = false) {
    const remote = this.o.remote();
    if (!remote || this.due) return;
    const wait = this.sentAt + SEND_EVERY - Date.now();
    if (wait > 0 && !last) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.make(), wait);
      return;
    }
    const rev = await sendThumb(this.o.key(), remote.at).catch(() => null);
    if (typeof rev !== 'number') return;
    this.sentAt = Date.now();
    this.o.done(rev);
  }

  stop() {
    clearTimeout(this.timer);
  }
}
