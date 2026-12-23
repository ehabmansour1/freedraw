/**
 * Keeps a popover next to the element it belongs to. CSS anchor positioning
 * does the work (see anchor.module.css); browsers without it get the same
 * placement from script.
 */

/** Logical sides: start is the right-hand side in Arabic. */
export type Side = 'top' | 'bottom' | 'start' | 'end';
export type Align = 'start' | 'center' | 'end';

const GAP = 6;
const EDGE = 8;
let names = 0;

/** The control whose popovertarget is this popover. */
export const triggerOf = (pop: HTMLElement) =>
  document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(pop.id)}"]`);

/** showPopover accepts a source in current browsers; the DOM types do not know it yet. */
export const show = (pop: HTMLElement, source: HTMLElement) =>
  (pop as { showPopover(options?: { source: HTMLElement }): void }).showPopover({ source });

/** Ties the popover to its anchor. Call before it shows; the returned function lets go. */
export function anchorTo(pop: HTMLElement, anchor: HTMLElement): () => void {
  if (CSS.supports('position-area: block-end span-inline-end')) {
    let name = anchor.style.getPropertyValue('anchor-name');
    if (!name) anchor.style.setProperty('anchor-name', (name = `--fd-${++names}`));
    pop.style.setProperty('position-anchor', name);
    return () => {};
  }
  const move = () => place(pop, anchor);
  const watch = new ResizeObserver(move);
  watch.observe(pop);
  window.addEventListener('resize', move);
  document.addEventListener('scroll', move, { capture: true, passive: true });
  return () => {
    watch.disconnect();
    window.removeEventListener('resize', move);
    document.removeEventListener('scroll', move, true);
  };
}

/** First choice if it fits, then the other side, then whatever keeps it on screen. */
function fit(first: number, second: number, size: number, limit: number) {
  const fits = (v: number) => v >= EDGE && v + size <= limit - EDGE;
  const v = fits(first) ? first : fits(second) ? second : first;
  return Math.max(EDGE, Math.min(v, limit - EDGE - size));
}

function place(pop: HTMLElement, anchor: HTMLElement) {
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const rtl = getComputedStyle(pop).direction === 'rtl';
  const { side = 'bottom', align = 'start' } = pop.dataset;

  let x: [number, number];
  let y: [number, number];
  if (side === 'top' || side === 'bottom') {
    const below = a.bottom + GAP;
    const above = a.top - GAP - h;
    y = side === 'bottom' ? [below, above] : [above, below];
    const centred = a.left + (a.width - w) / 2;
    x = [a.left, a.right - w];
    if ((align === 'start') === rtl) x.reverse();
    if (align === 'center') x = [centred, centred];
  } else {
    const before = a.left - GAP - w;
    const after = a.right + GAP;
    x = (side === 'end') === rtl ? [before, after] : [after, before];
    const centred = a.top + (a.height - h) / 2;
    y = align === 'center' ? [centred, centred] : [a.top, a.bottom - h];
    if (align === 'end') y.reverse();
  }
  pop.style.left = `${fit(x[0], x[1], w, document.documentElement.clientWidth)}px`;
  pop.style.top = `${fit(y[0], y[1], h, window.innerHeight)}px`;
}
