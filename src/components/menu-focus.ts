/** DOM helpers of the menu: which items belong to a level, and moving between levels. */
import { show, triggerOf } from './anchor';

/** Menus that should take the focus to their first item once they are open. */
export const entering = new WeakSet<HTMLElement>();

export const isOpen = (el: HTMLElement) => el.matches(':popover-open');
export const menuOf = (el: Element) => el.closest<HTMLElement>('[role="menu"]');
export const focusItem = (el: HTMLElement | undefined) => el?.focus();

/** Enabled items of this level, without those of its submenus. */
export const itemsOf = (panel: HTMLElement) =>
  [...panel.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')].filter((el) => menuOf(el) === panel);

/** The submenu an item opens: it always follows its item. */
export const subOf = (item: HTMLElement) =>
  item.getAttribute('aria-haspopup') === 'menu' ? (item.nextElementSibling as HTMLElement) : null;

export function openSub(panel: HTMLElement) {
  const trigger = itemsOf(panel).find((el) => el.getAttribute('aria-expanded') === 'true');
  const sub = trigger && subOf(trigger);
  return trigger && sub ? { trigger, panel: sub } : null;
}

/** Opens the submenu of an item, or a previewed one, and moves into it. */
export function enter(item: HTMLElement) {
  const sub = subOf(item);
  if (!sub) return;
  if (isOpen(sub)) return focusItem(itemsOf(sub)[0]);
  entering.add(sub);
  show(sub, item);
}

export function closeLevel(panel: HTMLElement, closeAll?: () => void) {
  if (closeAll) return closeAll();
  triggerOf(panel)?.focus({ preventScroll: true });
  panel.hidePopover();
}

interface Point {
  x: number;
  y: number;
}
const SLACK = 6;

/**
 * True while the pointer, coming from `from`, is inside the triangle between
 * that point and the near edge of the submenu. The items it crosses on the way
 * must not close the submenu.
 */
export function headsFor(sub: HTMLElement, from: Point, at: Point): boolean {
  const r = sub.getBoundingClientRect();
  if (from.x > r.left && from.x < r.right) return false;
  const near = from.x <= r.left ? r.left : r.right;
  const apex = { x: from.x + (near > from.x ? -SLACK : SLACK), y: from.y };
  const top = { x: near, y: r.top - SLACK };
  const bottom = { x: near, y: r.bottom + SLACK };
  const turn = (a: Point, b: Point) => (b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x);
  const d = [turn(apex, top), turn(top, bottom), turn(bottom, apex)];
  return d.every((v) => v >= 0) || d.every((v) => v <= 0);
}
