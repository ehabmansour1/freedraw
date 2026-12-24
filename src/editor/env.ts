import type { Lang } from '@/engine/types';

export type Role = 'owner' | 'edit' | 'view';

/** What the page around the editor provides. Missing actions hide their buttons. */
export interface EditorEnv {
  boardId: string;
  role: Role;
  shareToken?: string;
  user?: { name: string } | null;
  /** Interface language, for messages created outside React. */
  lang: Lang;
  /** Back to the list of boards. */
  home?: () => void;
  openShare?: () => void;
  openHistory?: () => void;
  /** Copies the board into the visitor's own boards and opens it. */
  duplicate?: () => void;
  newBoard?: () => void;
  /** How an AI app gets to the boards of this account. */
  connectAi?: () => void;
  signIn?: () => void;
  /** Sends what is not saved yet, for Ctrl+S: SyncHandle.flush. */
  save?: () => Promise<void>;
}
