/** Messages and questions from anywhere in the app. <Toaster/> shows them. */

export type Tone = 'info' | 'ok' | 'error';

export interface ToastOptions {
  action?: { label: string; run: () => void };
  tone?: Tone;
  /** Time on screen. Errors stay until they are dismissed. */
  ms?: number;
}

export interface Toast extends ToastOptions {
  id: number;
  message: string;
}

export interface Question {
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
  /** Red button, and the focus starts on Cancel. */
  danger?: boolean;
  /** The focus starts on Cancel, for a question that may meet an Enter meant for something else. */
  careful?: boolean;
}

interface Pending extends Question {
  id: number;
  answer: (yes: boolean) => void;
}

interface State {
  toasts: readonly Toast[];
  questions: readonly Pending[];
}

const MAX = 3;
const EMPTY: State = { toasts: [], questions: [] };
let state = EMPTY;
let next = 1;
const listeners = new Set<() => void>();

const change = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};

export const messages = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get: () => state,
  server: () => EMPTY,
};

export const dismiss = (id: number) => change({ toasts: state.toasts.filter((x) => x.id !== id) });

/** Shows a short message. Returns a function that removes it early. */
export function toast(message: string, options: ToastOptions = {}): () => void {
  const id = next++;
  // The same message again replaces the old one instead of piling up.
  const others = state.toasts.filter((x) => x.message !== message);
  change({ toasts: [...others, { id, message, ...options }].slice(-MAX) });
  return () => dismiss(id);
}

/** Asks before something important. Resolves to false when the person backs out. */
export function confirmDialog(question: Question): Promise<boolean> {
  return new Promise((resolve) => {
    const id = next++;
    const answer = (yes: boolean) => {
      change({ questions: state.questions.filter((q) => q.id !== id) });
      resolve(yes);
    };
    change({ questions: [...state.questions, { ...question, id, answer }] });
  });
}
