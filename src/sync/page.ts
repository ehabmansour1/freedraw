/** What happens to the page around a board, as far as saving has to know. */

export interface PageEvents {
  pointer(down: boolean): void;
  /** Somebody moves or types. */
  active(): void;
  /** The window has the focus again. */
  arrive(): void;
  online(): void;
  /** Hidden or closed. Nothing after this is certain to run, and when it is `closing`, only what happens at once. */
  leave(closing: boolean): void;
  comeBack(): void;
  /** False: something would be lost, so the browser asks before it closes the page. */
  mayClose(): boolean;
}

export function watchPage(on: PageEvents, signal: AbortSignal) {
  const early = { signal, capture: true, passive: true };
  window.addEventListener('pointerdown', () => on.pointer(true), early);
  window.addEventListener('pointerup', () => on.pointer(false), { signal });
  window.addEventListener('pointercancel', () => on.pointer(false), { signal });
  for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) window.addEventListener(type, () => on.active(), early);
  window.addEventListener('focus', () => on.arrive(), { signal });
  window.addEventListener('online', () => on.online(), { signal });
  document.addEventListener('visibilitychange', () => (document.hidden ? on.leave(false) : on.comeBack()), { signal });
  window.addEventListener('pagehide', () => on.leave(true), { signal });
  window.addEventListener('pageshow', (e) => e.persisted && on.comeBack(), { signal });
  window.addEventListener('beforeunload', (e) => {
    if (!on.mayClose()) e.preventDefault();
  }, { signal });
}
