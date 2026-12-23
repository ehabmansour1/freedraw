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
