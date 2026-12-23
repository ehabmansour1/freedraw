import { fontStack, isolate, textDir } from '@/engine/text';
import type { Pt } from '@/engine/types';
import { aroundEl } from '../tools/select/box';
import { getEl, isMirrored, type EditorState, type Peer } from '../store';

/** Cursors and selections of the other people on the board. */

const NAME = 18;
/** Share of the way a cursor travels per 16 ms towards the place that was reported last. */
const EASE = 0.28;
const ARRIVED = 0.3;

/** Black or white, whichever can be read on a colour. */
function inkOn(color: string): string {
  const v = Number.parseInt(color.slice(1), 16);
  const [r, g, b] = [v >> 16, (v >> 8) & 255, v & 255];
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1e1e1e' : '#ffffff';
}

export class PeersLayer {
  /** Where every cursor is drawn now, in BASE space. */
  private readonly shown = new Map<string, Pt>();
  private time = 0;

  /** Paints in CSS pixels. Returns true while a cursor is still on its way. */
  paint(c: CanvasRenderingContext2D, s: EditorState, px: (v: number) => number, still: boolean): boolean {
    const now = performance.now();
    // After a pause the first step is an ordinary one, not a jump over the whole pause.
    const steps = Math.min(4, (now - this.time) / 16);
    this.time = now;
    let moving = false;
    const here = new Set(s.peers.map((p) => p.id));
    for (const id of this.shown.keys()) if (!here.has(id)) this.shown.delete(id);
    for (const peer of s.peers) {
      this.paintSelection(c, s, peer, px);
      if (!peer.cursor) {
        this.shown.delete(peer.id);
        continue;
      }
      const from = this.shown.get(peer.id) ?? peer.cursor;
      const k = still ? 1 : 1 - (1 - EASE) ** steps;
      let at = { x: from.x + (peer.cursor.x - from.x) * k, y: from.y + (peer.cursor.y - from.y) * k };
      if (Math.hypot(at.x - peer.cursor.x, at.y - peer.cursor.y) < px(ARRIVED)) at = peer.cursor;
      else moving = true;
      this.shown.set(peer.id, at);
      paintCursor(c, s, peer, at);
    }
    return moving;
  }

  private paintSelection(c: CanvasRenderingContext2D, s: EditorState, peer: Peer, px: (v: number) => number) {
    const list = peer.selection.flatMap((id) => getEl(s, id) ?? []);
    if (!list.length) return;
    const { x, y, z } = s.camera;
    c.save();
    c.scale(z, z);
    c.translate(-x, -y);
    c.strokeStyle = peer.color;
    c.lineWidth = px(1.75);
    c.stroke(new Path2D(list.map((el) => aroundEl(s, el, px(4))).join(' ')));
    c.restore();
  }
}

function paintCursor(c: CanvasRenderingContext2D, s: EditorState, peer: Peer, at: Pt) {
  const { x, y, z } = s.camera;
  const sx = ((isMirrored(s) ? -at.x : at.x) - x) * z;
  const sy = (at.y - y) * z;
  if (sx < -200 || sy < -40 || sx > s.viewport.w + 200 || sy > s.viewport.h + 40) return;
  c.save();
  c.translate(sx, sy);
  c.fillStyle = peer.color;
  c.strokeStyle = '#ffffff';
  c.lineWidth = 1.5;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(4.2, 15.5);
  c.lineTo(8, 9.4);
  c.lineTo(15, 8);
  c.closePath();
  c.stroke();
  c.fill();
  const name = peer.name.length > NAME ? `${peer.name.slice(0, NAME - 1)}…` : peer.name;
  if (name) {
    const dir = textDir(name, s.viewLang);
    c.font = `600 12px ${fontStack('sans', s.viewLang, 'body')}`;
    c.direction = dir;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const w = c.measureText(name).width + 14;
    c.beginPath();
    c.roundRect(12, 14, w, 21, 7);
    c.fill();
    c.fillStyle = inkOn(peer.color);
    c.fillText(isolate(name, dir), 12 + w / 2, 25);
  }
  c.restore();
}
