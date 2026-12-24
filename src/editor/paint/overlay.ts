import { paintOps, type ImageSource } from '@/engine/canvas';
import { opsFor } from '@/engine/render';
import { tuneText } from '@/engine/text';
import { paperColor } from '@/engine/theme';
import type { El, LineEl, Op } from '@/engine/types';
import { linesAt, thicker } from '../tools/follow';
import { aroundEl, outlineOps } from '../tools/select/box';
import { linkOps } from '../tools/links';
import { accent, boxPath } from '../tools/marks';
import type { Overlay } from '../tools/types';
import { els, getEl, type EditorState } from '../store';
import { renderCtx } from './context';
import { PeersLayer } from './peers';

/** Everything on top of the board that is not part of it. */

const FOUND = '#fcc419';

export interface OverlayView {
  state: EditorState;
  dpr: number;
  images: ImageSource;
  px(v: number): number;
  /** What the current tool shows. */
  tool: Overlay | null;
  /** The select tool draws the selection itself, with handles. */
  ownSelection: boolean;
  still: boolean;
  /** The element whose lines are drawn thicker. */
  follow: string | null;
}

export class OverlayLayer {
  private readonly peers = new PeersLayer();
  /** The lines that were looked for last, so that moving the board does not go through all of its elements again. */
  private path: { list: El[]; id: string; lines: LineEl[] } | null = null;

  private linesOf(s: EditorState, id: string): LineEl[] {
    const list = els(s);
    if (this.path?.list !== list || this.path.id !== id) this.path = { list, id, lines: linesAt(list, id) };
    return this.path.lines;
  }

  /** Returns true when something on it is still moving. */
  paint(c: CanvasRenderingContext2D, { state: s, dpr, images, px, tool, ownSelection, still, follow }: OverlayView): boolean {
    const { camera } = s;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    const scale = camera.z * dpr;
    c.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
    tuneText(c);
    if (follow) {
      const ctx = renderCtx(s);
      for (const line of this.linesOf(s, follow)) paintOps(c, thicker(opsFor(line, ctx)), images, { alpha: line.opacity / 100, detail: scale });
    }
    const marks: Op[] = [
      ...foundOps(s, px),
      ...linkOps(s, s.theme, paperColor(s.theme), px),
      ...(ownSelection ? [] : outlineOps(s, px)),
      ...marqueeOps(s, px),
    ];
    paintOps(c, marks, images, { detail: scale });
    if (tool) paintOps(c, tool.ops, images, { detail: scale });
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return this.peers.paint(c, s, px, still);
  }
}

function foundOps(s: EditorState, px: (v: number) => number): Op[] {
  return s.found.ids.flatMap((id, i): Op[] => {
    const el = getEl(s, id);
    if (!el) return [];
    const active = i === s.found.active;
    const line = el.type === 'line';
    const d = aroundEl(s, el, px(active ? 7 : 4));
    return [
      { t: 'path', d, fill: line ? undefined : FOUND, stroke: line ? FOUND : undefined, sw: px(9), alpha: active ? 0.32 : 0.2, cap: 'round' },
      ...(active ? [{ t: 'path' as const, d, stroke: accent(s.theme), sw: px(2.5), cap: 'round' as const }] : []),
    ];
  });
}

function marqueeOps(s: EditorState, px: (v: number) => number): Op[] {
  if (!s.marquee) return [];
  const color = accent(s.theme);
  const d = boxPath(s.marquee);
  return [{ t: 'path', d, fill: color, alpha: 0.08 }, { t: 'path', d, stroke: color, sw: px(1), alpha: 0.8 }];
}
