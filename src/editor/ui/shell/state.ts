import { create } from 'zustand';

/** What the frame around the canvas has open. Panels and dialogs of the app are in editor/panels.ts. */
interface ShellState {
  dialog: 'link' | 'badge' | null;
  /** The board title is being typed. */
  renaming: boolean;
  /** Style sheet on phones. */
  sheet: boolean;
}

export const useShell = create<ShellState>()(() => ({ dialog: null, renaming: false, sheet: false }));
