/** Open modal dialogs, the top one last. The toaster shows its messages inside the top one,
 *  because everything outside a modal dialog is inert and cannot be clicked or announced. */
let stack: readonly HTMLDialogElement[] = [];
const listeners = new Set<() => void>();

const change = (next: readonly HTMLDialogElement[]) => {
  stack = next;
  listeners.forEach((fn) => fn());
};

export const pushModal = (el: HTMLDialogElement) => change([...stack, el]);
export const dropModal = (el: HTMLDialogElement) => change(stack.filter((d) => d !== el));
/** While one is open, keys belong to it. When its focused control goes away they arrive at the page. */
export const topModal = () => stack.at(-1) ?? null;
export function onModals(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
