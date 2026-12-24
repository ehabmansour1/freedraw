/** Only one tab of a browser may talk to the server about a board, so that nothing is sent twice. */

const name = (key: string) => `freedraw:${key}`;

/** Old browsers and plain http have no locks. The protocol copes with two speakers, it only costs more requests. */
const locks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks);

/** Waits for the turn of this tab and keeps it until the signal stops it. */
export function keepLock(key: string, signal: AbortSignal, held: () => Promise<void>): void {
  const manager = locks();
  if (!manager) return void held();
  // The turn can come in the same moment as the end of the wait. Taken then, nobody would ever give it back.
  manager.request(name(key), { signal }, async () => (signal.aborted ? undefined : held())).catch(() => {
    // Stopped while waiting.
  });
}

/** Runs `work` at once, or not at all when a tab has the board open and will do it itself. */
export async function ifFree<T>(key: string, work: () => Promise<T>): Promise<T | null> {
  const manager = locks();
  if (!manager) return work();
  return manager.request(name(key), { ifAvailable: true }, async (lock) => (lock ? work() : null)) as Promise<T | null>;
}

/** Runs `work` when nobody else is at it. The signal ends the wait, but not the work. */
export async function inTurn<T>(key: string, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const manager = locks();
  return manager ? (manager.request(name(key), { signal }, work) as Promise<T>) : work();
}
