/** Work that can wait a moment, one piece at a time, so that taps and scrolling are answered in between. */

/** On a page that never rests the work still has to be done. */
const LONGEST_WAIT = 400;

const waiting = new Set<() => void>();
let asked = false;

function ask() {
  if (asked || !waiting.size) return;
  asked = true;
  // Safari has no idle callback: there every piece is a task of its own, with room for a frame before it.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(next, { timeout: LONGEST_WAIT });
  else setTimeout(next, 16);
}

function next() {
  asked = false;
  const [work] = waiting;
  waiting.delete(work);
  // Asked for first, so that a failure stops nobody else.
  ask();
  work?.();
}

/** Runs the work when the browser has nothing better to do, after everything that asked before. Returns how to withdraw it. */
export function inTurn(work: () => void): () => void {
  // Its own function: the same work may be waiting twice.
  const mine = () => work();
  waiting.add(mine);
  ask();
  return () => void waiting.delete(mine);
}

export const myTurn = (): Promise<void> => new Promise((resolve) => void inTurn(resolve));
