import type { Changed } from './tab';
import type { NetState } from './status';

/** What the tabs of this browser tell each other. Nothing here is needed for safety: the device database is the truth. */
export type Message =
  /** Rows of this board changed in the device database. */
  | { type: 'changed'; key: string; changed: Changed }
  /** How the one tab that talks to the server is doing. */
  | { type: 'net'; key: string; net: NetState }
  /** A tab opened and wants to know how it is doing. */
  | { type: 'ask'; key: string }
  /** A guest board went to an account, maybe under a new id. */
  | { type: 'moved'; key: string; to: { key: string; scope: string; id: string } }
  /** The board has a new small picture. */
  | { type: 'picture'; key: string }
  /** Boards came, went or changed their place in the list. */
  | { type: 'list' };

type Listener = (message: Message) => void;

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;

export function listen(fn: Listener): () => void {
  if (!channel && 'BroadcastChannel' in globalThis) {
    channel = new BroadcastChannel('freedraw');
    channel.onmessage = (e: MessageEvent<Message>) => listeners.forEach((listener) => listener(e.data));
  }
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Tells the other tabs and everybody in this one, except the listener that speaks. */
export function tell(message: Message, speaker?: Listener) {
  const post = channel ?? ('BroadcastChannel' in globalThis ? new BroadcastChannel('freedraw') : null);
  post?.postMessage(message);
  if (post !== channel) post?.close();
  for (const listener of [...listeners]) if (listener !== speaker) listener(message);
}
