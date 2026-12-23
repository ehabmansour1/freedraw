import { create } from 'zustand';
import type { Editor } from '../store';

export type PasteKind = 'table' | 'notes' | 'text';

/** Pasted words can become several things. The best guess is on the board already; this offers the others. */
export interface PasteChoice {
  options: PasteKind[];
  current: PasteKind;
  /** Replaces what was pasted. */
  pick(kind: PasteKind): void;
  dismiss(): void;
}

const useStore = create<{ choice: PasteChoice | null }>()(() => ({ choice: null }));

/** The open question, or null. The interface shows it as a small chip. */
export const usePasteChoice = (): PasteChoice | null => useStore((s) => s.choice);

let forget = () => {};

/**
 * Pastes one way and offers the others until the board changes again. `place`
 * has to be exactly one undo step, so that another choice can take it back.
 */
export function offer(editor: Editor, options: PasteKind[], current: PasteKind, place: (kind: PasteKind) => void) {
  forget();
  place(current);
  const { base } = editor.getState();
  const stop = editor.subscribe((s) => {
    if (s.base !== base || !s.selection.length) dismiss();
  });
  const dismiss = () => {
    stop();
    forget = () => {};
    useStore.setState({ choice: null });
  };
  forget = dismiss;
  useStore.setState({
    choice: {
      options,
      current,
      dismiss,
      pick(kind) {
        dismiss();
        if (kind !== current) editor.getState().undo();
        else return;
        offer(editor, options, kind, place);
      },
    },
  });
}
