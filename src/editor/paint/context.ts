import type { RenderCtx } from '@/engine/render';
import { els, getEl, type EditorState } from '../store';

/** What the renderer needs to know about the board as it is seen now. */
export const renderCtx = (s: EditorState): RenderCtx => ({
  lang: s.viewLang,
  theme: s.theme,
  statusNames: s.settings.statusNames,
  resolve: (id) => getEl(s, id),
  all: () => els(s),
  hide: s.editing,
});
