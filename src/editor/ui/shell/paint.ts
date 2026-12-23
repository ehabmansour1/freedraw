import type { El, FillStyle } from '@/engine/types';
import { setStyle } from '../../actions';
import type { Editor } from '../../store';
import { applies, painted, type Look } from './style-values';

/**
 * Colours from the style panel. A status paints a box over its own colours, so
 * a colour somebody picks takes the place of the status, or it would not show.
 */

function repaint(editor: Editor, change: (el: El, look: Look | null) => Partial<El>) {
  const { patch, selection } = editor.getState();
  patch(selection, (el) => {
    if (el.locked || !applies('fill', el.type)) return null;
    const next = change(el, painted(el));
    return (Object.keys(next) as (keyof El)[]).some((k) => next[k] !== el[k]) ? next : null;
  });
}

/** A colour needs a pattern to show in. Hachure is the one of this board. */
const shown = (style: FillStyle): FillStyle => (style === 'none' ? 'hachure' : style);

export function paintFill(editor: Editor, fill: string) {
  const { selection, brush } = editor.getState();
  if (!selection.length) return setStyle(editor, { fill, fillStyle: shown(brush.fillStyle) });
  repaint(editor, (el, look) => ({ ...(look && { status: null }), fill, fillStyle: shown(look?.fillStyle ?? el.fillStyle) }));
}

export function paintPattern(editor: Editor, fillStyle: FillStyle) {
  if (!editor.getState().selection.length) return setStyle(editor, { fillStyle });
  // A box keeps its status under another pattern. Elsewhere the colour stays and the status goes.
  const keeps = (el: El) => el.type === 'shape' && el.status !== 'plain' && fillStyle !== 'none';
  repaint(editor, (el, look) => ({ ...(look && !keeps(el) && { status: null, ...look }), fillStyle }));
}

export function paintStroke(editor: Editor, stroke: string) {
  const { begin, end } = editor.getState();
  begin();
  repaint(editor, (_el, look) => (look?.stroke ? { status: null, ...look } : {}));
  setStyle(editor, { stroke });
  end();
}
