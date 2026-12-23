/** Chrome and Edge can pass Escape on to the page while it is full screen; a long press still leaves. */
interface KeyLock {
  lock?(codes: string[]): Promise<void>;
  unlock?(): void;
}

const keyLock = (): KeyLock => (navigator as Navigator & { keyboard?: KeyLock }).keyboard ?? {};

/** The last presentation that asked for the screen. */
let owner: symbol | null = null;

/**
 * Gives the whole screen to an element. iPhones cannot do that for a page, so
 * there the element only covers the page (`cover` is a class for it). `onLeave`
 * is told when the reader leaves full screen with the browser's own means.
 */
export function takeScreen(root: HTMLElement, cover: string, onLeave: () => void): () => void {
  const me = Symbol();
  owner = me;
  let native = false;
  root.classList.add(cover);
  if (document.fullscreenEnabled) {
    root.requestFullscreen({ navigationUI: 'hide' }).then(
      () => {
        native = true;
        void keyLock().lock?.(['Escape']).catch(() => {});
      },
      () => {
        /* Not allowed without a click, or inside a frame: covering the page has to do. */
      },
    );
  }
  const onChange = () => {
    if (!native || document.fullscreenElement) return;
    native = false;
    onLeave();
  };
  document.addEventListener('fullscreenchange', onChange);

  return () => {
    document.removeEventListener('fullscreenchange', onChange);
    // A moment later, because in development React mounts everything twice in a row.
    setTimeout(() => {
      if (owner !== me) return;
      owner = null;
      root.classList.remove(cover);
      keyLock().unlock?.();
      if (document.fullscreenElement === root) void document.exitFullscreen();
    });
  };
}
