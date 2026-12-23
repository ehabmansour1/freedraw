import type { El, Lang, Pt, Scene, ShapeEl } from '@/engine/types';
import { type LineOptions, labelSize, needs, Sheet } from './draw';
import { arrange, type LayerEdge, type Layers } from './layers';
import { drawTree } from './tree';
import type { Diagram, DiagramEdge } from './types';

export interface LayoutOptions {
  /** Base language of the scene: Arabic runs from right to left, English from left to right. */
  lang: Lang;
}

const STEP_WIDTHS = [170, 210, 250, 290];
const DIAMOND_WIDTHS = [210, 250, 290, 340];
const STEP_HEIGHT = 76;
/** Free distance between two ranks, before labels ask for more. */
const RANK_GAP = { side: 92, down: 66 };
const STRIP_GAP = 64;
const LANE = { pad: 26, title: 52, between: 22 };

/** Gives a step the smallest box in which its words look good. */
function fit(el: ShapeEl): ShapeEl {
  const diamond = el.kind === 'diamond';
  const widths = diamond ? DIAMOND_WIDTHS : STEP_WIDTHS;
  for (const w of widths) {
    el.w = w;
    const h = needs(el);
    // Wide enough when the words fill about two lines.
    const good = diamond ? h <= w * 0.62 : h <= 104;
    el.h = Math.ceil(Math.max(h, diamond ? w * 0.52 : STEP_HEIGHT) / 2) * 2;
    if (good) break;
  }
  return el;
}

/** Steps that no arrow connects are separate drawings, put next to each other. */
function components(diagram: Diagram): number[] {
  const { nodes, edges } = diagram;
  const parent = nodes.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  for (const e of edges) parent[root(index.get(e.to)!)] = root(index.get(e.from)!);
  const seen = new Map<number, number>();
  return nodes.map((_, i) => {
    const r = root(i);
    if (!seen.has(r)) seen.set(r, seen.size);
    return seen.get(r)!;
  });
}

class Flow {
  private readonly sheet = new Sheet();
  private readonly side: boolean;
  private readonly index: Map<string, number>;
  private readonly boxes: ShapeEl[];
  private readonly strips: number[];
  private readonly stripCount: number;
  private readonly labels: { w: number; h: number }[];
  private readonly layers: Layers;
  /** Start and size of every rank along the reading direction. */
  private readonly ranks: { from: number; size: number }[] = [];
  /** Where every strip begins across it. */
  private readonly offsets: number[] = [];

  /** Arrows between two lanes turn at right angles in the gap between two ranks. */
  private readonly crossing: number[] = [];

  constructor(private readonly diagram: Diagram) {
    const { nodes, edges, lanes } = diagram;
    this.side = diagram.direction === 'side';
    this.index = new Map(nodes.map((n, i) => [n.id, i]));
    this.boxes = nodes.map((n) => fit(this.sheet.step(n)));
    // Steps outside every lane come first, in a strip of their own.
    const loose = nodes.some((n) => !n.lane) ? 1 : 0;
    const laneIndex = new Map(lanes.map((l, i) => [l.id, i + loose]));
    this.strips = lanes.length ? nodes.map((n) => (n.lane ? laneIndex.get(n.lane)! : 0)) : components(diagram);
    this.stripCount = Math.max(-1, ...this.strips) + 1;
    this.labels = edges.map((e) => labelSize(e.label));
    const across = (el: ShapeEl) => (this.side ? el.h : el.w);
    this.layers = arrange(
      nodes.map((_, i) => ({ strip: this.strips[i], size: across(this.boxes[i]) })),
      edges.map((e, i): LayerEdge => ({
        from: this.index.get(e.from)!, to: this.index.get(e.to)!, weak: e.kind === 'return', size: Math.max(44, (this.side ? this.labels[i].h : this.labels[i].w) + 16),
      })),
      this.stripCount,
      this.side ? 36 : 44,
    );
    this.stretch();
    edges.forEach((e, i) => {
      const route = this.layers.routes[i];
      if (route && !route.back && !route.stops.length && this.strips[this.index.get(e.from)!] !== this.strips[this.index.get(e.to)!]) this.crossing.push(i);
    });
    this.measureRanks();
  }

  /** Boxes of a rank share their size along the reading direction, which keeps slanted arrows clear of them. */
  private stretch() {
    const { rank } = this.layers;
    const size: number[] = [];
    this.boxes.forEach((el, i) => (size[rank[i]] = Math.max(size[rank[i]] ?? 0, this.side ? el.w : el.h)));
    this.boxes.forEach((el, i) => {
      if (this.side) el.w = size[rank[i]];
      else el.h = size[rank[i]];
    });
    size.forEach((s) => this.ranks.push({ from: 0, size: s }));
  }

  private measureRanks() {
    const gaps = this.ranks.map(() => (this.side ? RANK_GAP.side : RANK_GAP.down));
    this.diagram.edges.forEach((e, i) => {
      const [a, b] = [this.layers.rank[this.index.get(e.from)!], this.layers.rank[this.index.get(e.to)!]];
      const label = this.labels[i];
      if (a !== b && label.w) gaps[a < b ? a : b] = Math.max(gaps[a < b ? a : b], this.side ? label.w + 62 : label.h + 58);
    });
    let at = 0;
    this.ranks.forEach((r, i) => {
      r.from = at;
      at += r.size + gaps[i];
    });
  }

  private point(along: number, across: number): Pt {
    return this.side ? { x: along, y: across } : { x: across, y: along };
  }

  private lanes(): (string | null)[] {
    const { lanes } = this.diagram;
    const loose = this.stripCount - lanes.length;
    const last = this.ranks[this.ranks.length - 1];
    const length = last.from + last.size;
    let at = 0;
    return this.layers.strips.map(({ to }, s) => {
      const lane = lanes.length ? lanes[s - loose] : undefined;
      if (!lane) {
        this.offsets.push(at);
        at += to + STRIP_GAP;
        return null;
      }
      const el = this.sheet.frame({ x: 0, y: 0, w: 0, h: 0 }, lane.title);
      if (this.side) {
        Object.assign(el, { x: -LANE.pad, y: at, w: length + LANE.pad * 2, h: LANE.title + to + LANE.pad });
        this.offsets.push(at + LANE.title);
        at += el.h + LANE.between;
      } else {
        const title = labelSize(lane.title).w * 1.6 + 40;
        const w = Math.max(to, title) + LANE.pad * 2;
        Object.assign(el, { x: at, y: -LANE.title, w, h: LANE.title + length + LANE.pad });
        this.offsets.push(at + (w - to) / 2);
        at += w + LANE.between;
      }
      return el.id;
    });
  }

  draw(lang: Lang): Scene {
    const frames = this.lanes();
    const { rank, at } = this.layers;
    const placed = this.boxes.map((el, i) => {
      const along = this.ranks[rank[i]].from;
      const across = this.offsets[this.strips[i]] + at[i] - (this.side ? el.h : el.w) / 2;
      const p = this.point(along, across);
      return this.sheet.put({ ...el, x: Math.round(p.x), y: Math.round(p.y), frame: frames[this.strips[i]] });
    });
    this.diagram.edges.forEach((e, i) => this.arrow(e, i, placed));
    return this.sheet.scene(this.diagram, lang);
  }

  /** Keeps arrows apart that turn in the same gap. */
  private shift(i: number): number {
    const rankOf = (k: number) => this.layers.rank[this.index.get(this.diagram.edges[k].from)!];
    const same = this.crossing.filter((k) => rankOf(k) === rankOf(i));
    return (same.indexOf(i) - (same.length - 1) / 2) * 16;
  }

  /** Centre of a placed box across the reading direction, or its edge on one side. */
  private across = (el: El, side: -1 | 0 | 1) => (this.side ? el.y + (el.h * (side + 1)) / 2 : el.x + (el.w * (side + 1)) / 2);

  /**
   * Points that lead an arrow through a rank: straight from one side to the other.
   * After a steep way it becomes level a little before the boxes, so that the curve does not swing into them.
   */
  private through(stops: { rank: number; across: number }[], k: number, enter: number, leave: number): Pt[] {
    const { across } = stops[k];
    const steep = (other?: { across: number }) => !!other && Math.abs(other.across - across) > 110;
    const out = Math.sign(leave - enter) * 20;
    return [
      ...(steep(stops[k - 1]) ? [this.point(enter - out, across)] : []), this.point(enter, across),
      this.point(leave, across), ...(steep(stops[k + 1]) ? [this.point(leave + out, across)] : []),
    ];
  }

  private arrow(e: DiagramEdge, i: number, placed: ShapeEl[]) {
    const [a, b] = [this.index.get(e.from)!, this.index.get(e.to)!];
    const [from, to] = [placed[a], placed[b]];
    const route = this.layers.routes[i];
    const look: LineOptions = { strokeStyle: e.dashed && e.kind !== 'return' ? 'dashed' : 'solid', ...(e.both ? { startHead: 'arrow' as const } : {}) };
    const port = (along: number, across: number): [number, number] => (this.side ? [along, across] : [across, along]);
    if (!route) {
      this.sheet.line(from, to, port(0.5, 0), port(0.5, 0), e.kind, e.label, { ...look, bend: 46 });
      return;
    }
    const strip = (rank: number) => this.offsets[rank === this.layers.rank[b] ? this.strips[b] : this.strips[a]];
    if (route.back) {
      const { side } = route;
      const ends: [[number, number], [number, number]] = [port(0.5, side > 0 ? 1 : 0), port(0.5, side > 0 ? 1 : 0)];
      const stops = route.stops.map((s) => ({ rank: s.rank, across: s.at + strip(s.rank) }));
      const [start, end] = [this.across(from, side), this.across(to, side)];
      // One bow under two boxes that stand level; it follows them when they are moved.
      if (stops.length === 2 && Math.abs(start - end) < 20 && Math.abs(stops[0].across - stops[1].across) < 20) {
        const depth = Math.abs((stops[0].across + stops[1].across - start - end) / 2) + 6;
        // Travelling against the reading direction, the far side of the boxes is on the left.
        this.sheet.line(from, to, ...ends, e.kind, e.label, { ...look, bend: (this.side ? -1 : 1) * side * depth });
        return;
      }
      const via = stops.flatMap((s, k) => {
        const { from: near, size } = this.ranks[s.rank];
        // It starts and arrives beside the middle of its boxes, which makes the ends steep.
        return this.through(stops, k, near + size * (k ? 1 : 0.34), near + size * (k === stops.length - 1 ? 0.66 : 0));
      });
      this.sheet.line(from, to, ...ends, e.kind, e.label, { ...look, via });
      return;
    }
    const ends: [[number, number], [number, number]] = [port(1, 0.5), port(0, 0.5)];
    if (!route.stops.length) {
      if (!this.crossing.includes(i)) this.sheet.line(from, to, ...ends, e.kind, e.label, look);
      else this.sheet.line(from, to, ...ends, e.kind, e.label, { ...look, routing: 'elbow', bend: this.shift(i) });
      return;
    }
    const [first, last] = [this.ranks[this.layers.rank[a]], this.ranks[this.layers.rank[b]]];
    const stops = [
      { rank: this.layers.rank[a], across: this.across(from, 0) }, ...route.stops.map((s) => ({ rank: s.rank, across: s.at + strip(s.rank) })),
      { rank: this.layers.rank[b], across: this.across(to, 0) },
    ];
    const via = stops.flatMap((s, k) => (k && k < stops.length - 1 ? this.through(stops, k, this.ranks[s.rank].from, this.ranks[s.rank].from + this.ranks[s.rank].size) : []));
    const all = [this.point(first.from + first.size, stops[0].across), ...via, this.point(last.from, stops[stops.length - 1].across)];
    const lengths = all.slice(1).map((p, k) => Math.hypot(p.x - all[k].x, p.y - all[k].y));
    // The label stands in the first gap, which was made wide enough for it.
    this.sheet.line(from, to, ...ends, e.kind, e.label, { ...look, via, labelAt: lengths[0] / 2 / lengths.reduce((s, v) => s + v, 0) });
  }
}

/** Places a diagram on a board of its own. The scene is written in `lang`, which decides the reading direction. */
export function layoutDiagram(diagram: Diagram, { lang }: LayoutOptions): Scene {
  if (!diagram.nodes.length) return new Sheet().scene({ ...diagram, title: null }, lang);
  return diagram.kind === 'mindmap' ? drawTree(diagram, lang) : new Flow(diagram).draw(lang);
}

