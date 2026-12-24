import { create } from 'zustand';
import type { Panel } from './commands/types';

interface Panels {
  open: Panel | null;
  show(panel: Panel): void;
  hide(): void;
}

/** Which panel or dialog is open. One at a time, so commands never stack them. */
export const usePanels = create<Panels>()((set) => ({
  open: null,
  show: (open) => set({ open }),
  hide: () => set({ open: null }),
}));

/**
 * The palette or the search was asked for, but its file is still on the way.
 * What is typed now is meant for it, not for the tools of the board.
 */
export function isComing(): boolean {
  const { open } = usePanels.getState();
  // The popovers of the bars are always in the page, also while they are closed.
  return (open === 'palette' || open === 'search') && !document.querySelector('[role=dialog]:not([popover]), dialog[open]');
}
