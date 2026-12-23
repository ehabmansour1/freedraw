import type { Lang, Scene, ShapeEl } from '@/engine/types';
import { needs, Sheet } from './draw';
import type { Diagram, DiagramNode } from './types';

/** Mind map: the idea in the middle, its branches on both sides, each with a colour of its own. */

const COLORS: [fill: string, stroke: string][] = [
  ['#a5d8ff', '#1971c2'], ['#b2f2bb', '#2f9e44'], ['#ffec99', '#f08c00'], ['#fcc2d7', '#c2255c'], ['#d0bfff', '#6741d9'], ['#ffc9c9', '#e03131'],
];
const WIDTHS = [120, 150, 190, 230, 270];
const GAP = { along: 74, leaf: 16, branch: 34, trees: 80 };

interface Twig {
  el: ShapeEl;
  children: Twig[];
  /** Height the twig needs together with everything on it. */
  room: number;
}

export function drawTree(diagram: Diagram, lang: Lang): Scene {
  const sheet = new Sheet();
  const children = new Map<string, DiagramNode[]>();
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  const inner = new Set<string>();
  for (const e of diagram.edges) {
    children.set(e.from, [...(children.get(e.from) ?? []), byId.get(e.to)!]);
    inner.add(e.to);
  }

  const measure = (node: DiagramNode, depth: number, color: number): Twig => {
    const [fill, stroke] = COLORS[color % COLORS.length];
    const look = depth === 0
      ? { fontSize: 30, fill: '#ffec99', fillStyle: 'hachure' as const }
      : depth === 1
        ? { fontSize: 25, fill, stroke, fillStyle: 'solid' as const, strokeWidth: 2 }
        : { fontSize: 20, stroke, strokeWidth: 1.5 };
    const el = sheet.step(node, look);
    const line = depth === 0 ? 130 : depth === 1 ? 62 : 54;
    for (const w of depth ? WIDTHS : [220, 260, 310, 360]) {
      el.w = w;
      el.h = Math.ceil(Math.max(line, needs(el)));
      if (needs(el) <= line) break;
    }
    const below = (children.get(node.id) ?? []).map((c, i) => measure(c, depth + 1, depth ? color : i));
    const gap = depth ? GAP.leaf : GAP.branch;
    const own = below.reduce((s, c) => s + c.room + gap, -gap);
    return { el, children: below, room: Math.max(el.h, own) };
  };

  const place = (twig: Twig, x: number, y: number, side: 1 | -1) => {
    const el = sheet.put({ ...twig.el, x: side > 0 ? x : x - twig.el.w, y: y - twig.el.h / 2 });
    grow(el, twig.children, side, x + side * (twig.el.w + GAP.along), y, GAP.leaf);
    return el;
  };

  /** Draws the branches on one side of a box, spread evenly around its middle. */
  const grow = (from: ShapeEl, twigs: Twig[], side: 1 | -1, x: number, middle: number, gap: number) => {
    let y = middle - (twigs.reduce((s, t) => s + t.room + gap, -gap)) / 2;
    for (const t of twigs) {
      const at = y + t.room / 2;
      const el = place(t, x, at, side);
      const root = from.kind === 'ellipse';
      const bow = Math.sign(at - middle) * Math.min(26, Math.abs(at - middle) * 0.14);
      sheet.line(from, el, root ? [0.5, 0.5] : [side > 0 ? 1 : 0, 0.5], [side > 0 ? 0 : 1, 0.5], 'plain', { ar: '', en: '' }, {
        bend: -side * bow, stroke: el.stroke, strokeWidth: root ? 2.8 : 1.8,
      });
      y += t.room + gap;
    }
  };

  let top = 0;
  for (const node of diagram.nodes) {
    if (inner.has(node.id)) continue;
    const tree = measure(node, 0, 0);
    // Branches go on in the reading direction first; the rest starts on the other side.
    const half = tree.children.length > 2 ? tree.children.reduce((s, c) => s + c.room, 0) / 2 : Infinity;
    let sum = 0;
    const split = tree.children.findIndex((c) => (sum += c.room) - c.room / 2 > half);
    const near = split < 0 ? tree.children : tree.children.slice(0, split);
    const far = split < 0 ? [] : tree.children.slice(split);
    const room = Math.max(tree.el.h, ...[near, far].map((g) => g.reduce((s, t) => s + t.room + GAP.branch, -GAP.branch)));
    const y = top + room / 2;
    const el = sheet.put({ ...tree.el, x: -tree.el.w / 2, y: y - tree.el.h / 2 });
    grow(el, near, 1, tree.el.w / 2 + GAP.along + 20, y, GAP.branch);
    grow(el, far, -1, -(tree.el.w / 2 + GAP.along + 20), y, GAP.branch);
    top += room + GAP.trees;
  }
  return sheet.scene(diagram, lang);
}
