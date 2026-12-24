import { makeEl } from '@/editor/actions/make';
import { fitted } from '@/editor/actions/sizing';
import { frameMembers, homesOf, linesAfter, rehomed, resolver, sharedHome } from '@/editor/actions/units';
import { renderCtx } from '@/editor/paint/context';
import { els, getEl, newId, type Editor } from '@/editor/store';
import type { Resolve } from '@/engine/connect';
import { boxContains, center, elBox } from '@/engine/geometry';
import { INK, LINE_KIND } from '@/engine/theme';
import type { Box, El, FrameEl, Lang, LineEl, Pt, TimelineEl } from '@/engine/types';
import { checkFields, withContent } from './content';
import { unseen } from './edit';
import { around, besideItem, cornerFor, FRAME, inRows } from './flow';
import { growFrame, mustLieIn, saysGrown } from './frame';
import type { NewItem } from './items';
import { mainBox } from './outline';
import { APART, bendAround, bendBeside, bendSign, holdOn, lineThrough, pairOf, strokeThrough } from './path';
import { Problem } from './problem';
import { newWords } from './words';

/**
 * Puts a list of new items on the board. An AI app may give every place itself,
 * or none at all: then things are lined up in the direction of reading.
 */

const CELL = { w: 160, h: 46 };

const SIZE: Partial<Record<NewItem['type'], { w: number; h: number }>> = {
  shape: { w: 180, h: 96 }, note: { w: 190, h: 130 }, frame: { w: 960, h: 540 }, timeline: { w: 820, h: 180 }, legend: { w: 460, h: 80 },
};
/** A milestone needs this much, or its words run into the next ones. */
const MILESTONE = 140;

const PLACE = ['x', 'y', 'w', 'h', 'near', 'in', 'ref', 'type'];
const OWN: Partial<Record<NewItem['type'], string[]>> = {
  arrow: ['ref', 'type', 'in', 'from', 'to', 'points'], pen: ['ref', 'type', 'in', 'points', 'x', 'y'], frame: [...PLACE, 'contains'],
  table: [...PLACE, 'cells', 'header'], timeline: [...PLACE, 'milestones'],
};

interface Draft {
  item: NewItem;
  el: El;
  /** It has its place. In a new frame that has none yet, only its place among the others in there. */
  placed: boolean;
}

export interface Drawn {
  items: { ref?: string; el: El }[];
  /** What came out differently than it was asked for. */
  notes: string[];
  /** Frames that were there and got larger. */
  grown: string[];
}

export function drawItems(editor: Editor, items: NewItem[]): Drawn {
  return new Sheet(editor, items).draw();
}

const area = ({ w, h }: Box) => w * h;
const isFrame = (el: El): el is FrameEl => el.type === 'frame';

class Sheet {
  private readonly lang: Lang;
  private readonly drafts: Draft[] = [];
  private readonly named = new Map<string, Draft>();
  /** The arrows that have a ref, with the new frame that holds them. They are made last. */
  private readonly arrows = new Map<string, string | null>();
  private readonly notes: string[] = [];
  private readonly grown = new Set<string>();

  constructor(private readonly editor: Editor, private readonly items: NewItem[]) {
    this.lang = editor.getState().viewLang;
  }

  draw(): Drawn {
    const { editor, items } = this;
    for (const item of items) {
      if (item.ref && (this.named.has(item.ref) || this.arrows.has(item.ref))) throw new Problem(`Two items are called "${item.ref}". Every ref has to be its own.`);
      if (item.type === 'arrow') {
        if (item.ref) this.arrows.set(item.ref, null);
        continue;
      }
      if ((item.x === undefined) !== (item.y === undefined)) throw new Problem('Give both "x" and "y", or neither of them.');
      const draft = { item, el: this.make(item), placed: item.type === 'pen' || (item.x !== undefined && item.y !== undefined) };
      this.drafts.push(draft);
      if (item.ref) this.named.set(item.ref, draft);
    }
    this.adopt();
    this.measureLegends();
    this.arrange();
    this.nest();
    this.checkHomes();
    for (const draft of this.drafts) if (draft.item.type === 'frame') this.gather(draft);
    // Arrows come last, because they end where everything else is now.
    const arrows = this.apart(items.filter((item) => item.type === 'arrow').map((item) => ({ item, el: this.arrow(item) })));

    const made = new Map([...this.drafts, ...arrows].map(({ item, el }) => [item, el]));
    const list = items.map((item) => made.get(item)!);
    const s = editor.getState();
    const keys = list.length === 1 ? s.topZ() : s.topZ(list.length);
    // Frames are paper under everything, the outer ones first, and arrows run below what they connect.
    const rank = (el: El) => (el.type === 'frame' ? 0 : el.type === 'line' ? 1 : 2);
    const depth = (el: El) => (el.type === 'frame' ? homesOf(el, this.at).length : 0);
    const order = [...list].sort((a, b) => rank(a) - rank(b) || depth(a) - depth(b));
    const told = new Set(items.flatMap((item) => (item.in ? [made.get(item)!.id] : [])));
    const stacked = order.map((el, i) => ({ ...el, z: keys[i] }));
    s.begin();
    const homes = new Map(rehomed(s, stacked).map((el) => [el.id, el]));
    s.put(stacked.map((el) => (told.has(el.id) || el.frame ? el : homes.get(el.id)!)));
    const frames = order.filter(isFrame);
    const ours = new Set(list.map((el) => el.id));
    for (const { id } of frames) {
      const now = editor.getState();
      // What this call said about its own items holds.
      const comes = (el: El) => (el.type === 'line' ? !ours.has(el.id) : el.frame === id && !told.has(el.id));
      now.put(frameMembers(now, getEl(now, id) as FrameEl).filter(comes));
    }
    const full = editor.getState();
    full.put(linesAfter(full, this.drafts.flatMap(this.present)).filter((el) => !ours.has(el.id)));
    // In a frame that is on the board, a new one lies on its paper and below what is in it.
    const fresh = new Set(frames.map((el) => el.id));
    const paper = Map.groupBy(frames, (el) => homesOf(el, this.at).find((id) => !fresh.has(id)) ?? null);
    for (const [home, group] of paper) editor.getState().reorder(group.map((el) => el.id), home ? { above: home } : 'back');
    editor.getState().end();
    const after = editor.getState();
    const drawn = items.map((item) => ({ ref: item.ref, el: getEl(after, made.get(item)!.id)! }));
    const lost = items.flatMap((item, i) => unseen(drawn[i].el, item.ref ?? drawn[i].el.id, item));
    return { items: drawn, notes: [...this.notes, ...saysGrown(editor, this.grown), ...lost], grown: [...this.grown] };
  }

  /** Everything on the board and everything new, as it is now. */
  private readonly at: Resolve = (id) => this.drafts.find((d) => d.el.id === id)?.el ?? getEl(this.editor.getState(), id);

  /* ---------------------------------------------------------------- making */

  private make(item: NewItem): El {
    const size = { ...SIZE[item.type] };
    const box: Box = { x: item.x ?? 0, y: item.y ?? 0, w: item.w ?? size.w ?? 1, h: item.h ?? size.h ?? 1 };
    const el = this.blank(item, box);
    checkFields(item, el, OWN[item.type] ?? PLACE);
    const { x, y } = el;
    const done = withContent(el, item, this.lang, el.h);
    if (done.type === 'text' && !done.text.ar.trim() && !done.text.en.trim()) throw new Problem('A text item needs "text". An empty one cannot be seen or found again.');
    // Growing keeps one side in place. New items keep the corner they were given.
    return item.type === 'pen' ? done : { ...done, x, y };
  }

  private blank(item: NewItem, box: Box): El {
    const { editor, lang } = this;
    switch (item.type) {
      case 'table': {
        const cells = item.cells;
        if (!cells) throw new Problem('A table needs "cells": a list of rows, each a list of texts.');
        const columns = Math.max(...cells.map((row) => row.length));
        const w = item.w ?? columns * CELL.w;
        const words = cells.map((row) => Array.from({ length: columns }, (_, i) => newWords(row[i], lang)));
        const h = item.h ?? cells.length * CELL.h;
        return makeEl(editor, 'table', { ...box, w, h }, {
          cells: words, cols: Array<number>(columns).fill(w / columns), rows: Array<number>(cells.length).fill(h / cells.length), header: item.header ?? true,
        });
      }
      case 'timeline': {
        if (!item.milestones) throw new Problem('A timeline needs "milestones": a list of {title, body, status}.');
        const steps: TimelineEl['items'] = item.milestones.map((m) => ({
          id: newId(), title: newWords(m.title, lang), body: newWords(m.body, lang), status: m.status ?? 'plain',
        }));
        return makeEl(editor, 'timeline', { ...box, w: item.w ?? Math.max(box.w, steps.length * MILESTONE) }, { items: steps });
      }
      case 'pen': {
        if (!item.points || item.points.length < 2) throw new Problem('A pen stroke needs "points": [[x, y], [x, y], …].');
        const { pts, ...stroke } = strokeThrough(item.points);
        return makeEl(editor, 'pen', { ...stroke, x: item.x ?? stroke.x, y: item.y ?? stroke.y }, { pts, mode: item.mode ?? 'pen' });
      }
      case 'text':
        return makeEl(editor, 'text', box, { autoWidth: item.w === undefined, fontSize: 28 });
      case 'arrow':
        throw new Error('arrows are made last');
      default:
        return makeEl(editor, item.type, box);
    }
  }

  /** A new item by its name, or one that is on the board. */
  private find(name: string): El {
    if (this.arrows.has(name)) throw new Problem(`"${name}" is an arrow of this call. Arrows get their place last, so nothing can be put near one or connected to it here. Name one of the items it connects.`);
    const el = this.named.get(name)?.el ?? getEl(this.editor.getState(), name);
    if (!el) throw new Problem(`There is no item "${name}". Use an id from freedraw_read_board, or the ref of a new item in the same call.`);
    return el;
  }

  private box(name: string): Box {
    return elBox(this.find(name), resolver(this.editor.getState()));
  }

  private arrow(item: NewItem): LineEl {
    const { from, to, from_side, to_side, points = [] } = item;
    const ends = [from, to].filter((end) => end !== undefined).length;
    if (points.length + ends < 2) throw new Problem('An arrow needs "from" and "to", or "points": [[x, y], [x, y]].');
    if (from !== undefined && from === to) throw new Problem('An arrow cannot start and end at the same item.');
    if ((from_side && from === undefined) || (to_side && to === undefined)) throw new Problem('"from_side" and "to_side" need the item: "from" or "to".');
    const [a, b] = [from, to].map((end) => (end === undefined ? null : { id: this.find(end).id, at: center(this.box(end)) }));
    for (const end of [from, to]) if (end !== undefined && this.find(end).type === 'line') throw new Problem('An arrow cannot start or end at another arrow.');
    const way: Pt[] = [...(a ? [a.at] : []), ...points.map(([x, y]) => ({ x, y })), ...(b ? [b.at] : [])];
    const { pts, ...box } = lineThrough(way);
    const kind = item.kind ?? 'flow';
    const home = item.in ? this.frame(item.in) : (this.arrows.get(item.ref ?? '') ?? null);
    const shared = from !== undefined && to !== undefined ? sharedHome([this.find(from), this.find(to)], this.at) : null;
    const el = makeEl(this.editor, 'line', box, {
      pts, start: a && holdOn(a.id, from_side ?? 'middle', this.lang), end: b && holdOn(b.id, to_side ?? 'middle', this.lang), kind, stroke: INK, startHead: LINE_KIND[kind].start, endHead: LINE_KIND[kind].end,
      frame: home ?? shared,
    });
    checkFields(item, el, OWN.arrow!);
    if (home) this.checkHome(item, el);
    return withContent(el, item, this.lang);
  }

  /** Two arrows between the same two items would lie on each other, with their words. */
  private apart(arrows: { item: NewItem; el: LineEl }[]) {
    const direct = (line: LineEl) => line.pts.length <= 4;
    const there = els(this.editor.getState()).filter((el) => el.type === 'line').filter(direct);
    const done: LineEl[] = [];
    // Those that go around the two items are out of the way of the others.
    const around = new Map<LineEl, number>();
    for (const { item, el } of arrows) {
      if (item.from === undefined || item.to === undefined) continue;
      const nth = [...around.keys()].filter((line) => pairOf(line) === pairOf(el) && line.start!.fx === el.start!.fx && line.start!.fy === el.start!.fy).length;
      const bend = bendAround(el, this.box(item.from), this.box(item.to), nth);
      if (bend) around.set(el, bend);
    }
    return arrows.map(({ item, el }) => {
      const pair = pairOf(el);
      if (!pair || !direct(el)) return { item, el };
      if (around.has(el)) return { item, el: { ...el, bend: around.get(el)! } };
      const same = arrows.map((a) => a.el).filter((line) => direct(line) && pairOf(line) === pair && !around.has(line));
      // New ones part evenly. One that is there stays as it is, and the new ones keep off it.
      const alone = !there.some((line) => pairOf(line) === pair);
      const bend = alone ? bendSign(el) * (same.indexOf(el) - (same.length - 1) / 2) * APART : bendBeside(el, [...there, ...done]);
      const next = { ...el, bend };
      done.push(next);
      return { item, el: next };
    });
  }

  private frame(name: string): string {
    const el = this.find(name);
    if (el.type !== 'frame') throw new Problem(`"${name}" is not a frame.`);
    return el.id;
  }

  /* --------------------------------------------------------------- placing */

  private readonly inside = (frame: string) => this.drafts.filter((d) => d.el.frame === frame);

  /** Notes for every new item which frame it belongs to. */
  private adopt() {
    for (const draft of this.drafts) if (draft.item.in) draft.el = { ...draft.el, frame: this.frame(draft.item.in) };
    for (const { item, el } of this.drafts) {
      for (const name of item.contains ?? []) {
        const member = this.named.get(name);
        if (member) member.el = { ...member.el, frame: el.id };
        else if (this.arrows.has(name)) this.arrows.set(name, el.id);
        else this.find(name);
      }
    }
    for (const draft of this.drafts) {
      const seen = new Set<string>();
      for (let el: El | undefined = draft.el; el?.frame; el = this.drafts.find((d) => d.el.id === el!.frame)?.el) {
        if (seen.has(el.id)) throw new Problem('Frames cannot lie inside each other in a circle.');
        seen.add(el.id);
      }
    }
  }

  /** What a new frame was asked to hold and that is on the board already. */
  private readonly present = ({ item }: Draft) => (item.contains ?? []).filter((name) => !this.named.has(name) && !this.arrows.has(name));

  /** A legend is as high as what it explains needs, so everything new has to be known before it gets a place. */
  private measureLegends() {
    const s = this.editor.getState();
    const lines = this.items.filter((item) => item.type === 'arrow').map(({ kind = 'flow' }) => ({ type: 'line', kind }) as El);
    const ctx = { ...renderCtx(s), all: () => [...els(s), ...this.drafts.map((d) => d.el), ...lines] };
    for (const draft of this.drafts) if (draft.el.type === 'legend') draft.el = fitted(draft.el, this.lang, ctx);
  }

  private move(draft: Draft, at: Pt) {
    const [dx, dy] = [at.x - draft.el.x, at.y - draft.el.y];
    draft.el = { ...draft.el, x: at.x, y: at.y };
    draft.placed = true;
    if (draft.el.type === 'frame' && (dx || dy)) for (const child of this.inside(draft.el.id)) this.move(child, { x: child.el.x + dx, y: child.el.y + dy });
  }

  /** The new frame around everything else that this one lies in, or the item itself. */
  private outermost(draft: Draft): Draft {
    const home = draft.el.frame && this.drafts.find((d) => d.el.id === draft.el.frame);
    return home ? this.outermost(home) : draft;
  }

  private readonly stands = (draft: Draft) => this.outermost(draft).placed && draft.placed;

  private arrange() {
    const sized = new Set<Draft>();
    this.drafts.forEach((draft) => this.settle(draft, sized));

    const top = this.drafts.filter((d) => this.outermost(d) === d);
    // First what goes into frames that are there: they may grow, and then the paper around them is taken.
    for (const group of [top.filter((d) => d.el.frame), top.filter((d) => !d.el.frame)]) {
      for (const draft of group) this.beside(draft);
      const homeless = group.filter((d) => !d.placed);
      for (const home of new Set(homeless.map((d) => d.el.frame))) this.lineUp(homeless.filter((d) => d.el.frame === home));
      this.widen(group);
    }
  }

  /** Puts a new thing near another one, which may have to be put near something itself before that. */
  private beside(draft: Draft, waiting: Draft[] = []) {
    const { near } = draft.item;
    if (!near || draft.placed) return;
    const other = this.named.get(near.item);
    const around = other && this.outermost(other);
    if (around === draft) throw new Problem('An item cannot be near itself.');
    if (around && !around.placed) {
      // In a circle, one of them has to be the first.
      if (!waiting.includes(around)) this.beside(around, [...waiting, draft]);
      if (!around.placed) this.lineUp([around]);
    }
    if (draft.placed) return;
    const box = this.box(near.item);
    this.move(draft, besideItem(box, draft.el, near.side, near.gap, this.lang, this.taken(box)));
  }

  /** Things that belong to the same frame on the board, or to none, get the next free place there. */
  private lineUp(group: Draft[]) {
    const home = group[0].el.frame;
    if (home) this.fill(home, group);
    else this.line(group, this.free(), undefined);
  }

  /** Lays out what is in a new frame, the innermost frames first: a frame is as large as what lies in it. */
  private settle(draft: Draft, sized: Set<Draft>) {
    if (sized.has(draft) || draft.el.type !== 'frame') return;
    sized.add(draft);
    const { el, item, placed } = draft;
    const rtl = this.lang === 'ar';
    const children = this.inside(el.id);
    children.forEach((child) => this.settle(child, sized));
    const present = this.present(draft);
    this.follow(children, present);
    const fixed = [...present.map((name) => this.box(name)), ...children.filter((d) => d.placed).map((d) => d.el)];
    const loose = children.filter((d) => !d.placed);
    if (!loose.length && !fixed.length) return;
    this.among(loose, children, (item.w ?? el.w) - FRAME.pad * 2);
    const block = around(loose.map((d) => d.el));
    const known = around(fixed);
    /** Brings the loose things to where reading starts, below those that have their place already. */
    const bring = (side: number, top: number) => {
      if (!block) return;
      const [dx, dy] = [side - (rtl ? block.x + block.w : block.x), top - block.y];
      for (const { el: { x, y }, ...rest } of [...loose]) this.move(this.drafts.find((d) => d.item === rest.item)!, { x: x + dx, y: y + dy });
    };
    if (placed) {
      // The corner stays where it was asked for; the rest makes room.
      const w = Math.max(item.w ?? 80, (block?.w ?? 0) + FRAME.pad * 2, known ? known.x + known.w + FRAME.pad - el.x : 0);
      bring(rtl ? el.x + w - FRAME.pad : el.x + FRAME.pad, known ? Math.max(known.y + known.h + FRAME.pad, el.y + FRAME.head) : el.y + FRAME.head);
      const all = around([...fixed, ...loose.map((d) => d.el)])!;
      draft.el = { ...el, w, h: Math.max(item.h ?? 80, all.y + all.h + FRAME.pad - el.y) };
      return;
    }
    if (known) bring(rtl ? known.x + known.w : known.x, known.y + known.h + FRAME.pad);
    const all = around([...fixed, ...loose.map((d) => d.el)])!;
    const w = Math.max(item.w ?? 0, all.w + FRAME.pad * 2);
    const x = rtl ? all.x + all.w + FRAME.pad - w : all.x - FRAME.pad;
    draft.el = { ...el, x, y: all.y - FRAME.head, w, h: Math.max(item.h ?? 0, all.h + FRAME.head + FRAME.pad) };
    draft.placed = known !== null;
  }

  /** In a frame, puts beside something that has its place already what was asked to be near it. */
  private follow(children: Draft[], present: string[]) {
    for (let found = true; found; ) {
      found = false;
      for (const draft of children) {
        const { near } = draft.item;
        if (!near || draft.placed) continue;
        const other = this.named.get(near.item);
        if (other ? !other.placed || !children.includes(other) : !present.includes(near.item)) continue;
        const taken = [...present.map((name) => this.box(name)), ...children.filter((d) => d.placed).map((d) => d.el)];
        this.move(draft, besideItem(this.box(near.item), draft.el, near.side, near.gap, this.lang, taken));
        found = true;
      }
    }
  }

  /** Lines up the loose things of one frame, and puts beside each other what was asked to be. */
  private among(loose: Draft[], children: Draft[], width: number) {
    const near = (draft: Draft) => {
      const other = draft.item.near && this.named.get(draft.item.near.item);
      return other && other !== draft && children.includes(other) ? other : null;
    };
    for (const draft of loose) {
      const { near: wish, ref, type } = draft.item;
      if (!wish || near(draft)) continue;
      if (this.find(wish.item) === draft.el) throw new Problem('An item cannot be near itself.');
      this.notes.push(`"${ref ?? type}" could not be put near "${wish.item}", because it lies in another frame than that.`);
    }
    const waiting = loose.filter(near);
    const set = new Set(loose.filter((d) => !near(d)));
    this.line([...set], { x: 0, y: 0 }, width);
    while (waiting.length) {
      const next = waiting.findIndex((d) => set.has(near(d)!) || near(d)!.placed);
      const [draft] = waiting.splice(Math.max(0, next), 1);
      const { side, gap } = draft.item.near!;
      // Two that are near each other: the first one goes below everything else.
      const present = [...set].map((d) => d.el);
      if (next < 0) this.line([draft], { x: 0, y: (around(present)?.h ?? 0) + FRAME.pad }, width);
      else this.move(draft, besideItem(near(draft)!.el, draft.el, side, gap, this.lang, present));
      set.add(draft);
    }
  }

  private line(group: Draft[], corner: Pt, width: number | undefined) {
    const boxes = inRows(group.map((d) => d.el), corner, this.lang, width);
    group.forEach((draft, i) => this.move(draft, boxes[i]));
  }

  /** Where nothing can go that is put near `box`. Only the frame around that is free: another one would take it in. */
  private taken(box: Box): Box[] {
    const counts = (el: El) => el.type !== 'line' && !(el.type === 'frame' && boxContains(el, center(box)));
    return [
      ...els(this.editor.getState()).filter(counts).map((el) => elBox(el)),
      ...this.drafts.filter((d) => this.stands(d) && counts(d.el)).map((d) => d.el),
    ];
  }

  private free(): Pt {
    return cornerFor(around([mainBox(this.editor.getState()), ...this.drafts.filter(this.stands).map((d) => d.el)].filter((box) => box !== null)), this.lang);
  }

  /** New things in a frame that is on the board already: below what is there. */
  private fill(home: string, group: Draft[]) {
    const s = this.editor.getState();
    const frame = getEl(s, home) as FrameEl;
    const members = els(s).filter((el) => el.frame === home && el.type !== 'line').map((el) => elBox(el));
    const below = around([...members, ...this.inside(home).filter((d) => d.placed).map((d) => d.el)]);
    const x = this.lang === 'ar' ? frame.x + frame.w - FRAME.pad : frame.x + FRAME.pad;
    this.line(group, { x, y: below ? below.y + below.h + FRAME.pad : frame.y + FRAME.head }, frame.w - FRAME.pad * 2);
  }

  /** Frames that are on the board grow with what was given a place in them here. */
  private widen(top: Draft[]) {
    const given = ({ item }: Draft) => item.type === 'pen' || item.x !== undefined;
    for (const draft of top) if (draft.el.frame && !given(draft)) growFrame(this.editor, draft.el.frame, draft.el, this.grown);
  }

  /** A frame that is drawn inside another one, or around things in it, belongs to it like everything else in there. */
  private nest() {
    const there = els(this.editor.getState()).filter(isFrame);
    for (const draft of this.drafts) {
      const { el } = draft;
      if (!isFrame(el) || el.frame) continue;
      const home = sharedHome(this.present(draft).map((name) => this.find(name)), this.at);
      if (home && boxContains(this.at(home)!, center(el))) {
        draft.el = { ...el, frame: home };
        continue;
      }
      const others = [...there, ...this.drafts.map((d) => d.el).filter(isFrame)];
      const outer = others.filter((one) => area(one) > area(el) && boxContains(one, el) && !homesOf(one, this.at).includes(el.id));
      if (outer.length) draft.el = { ...el, frame: outer.reduce((a, b) => (area(b) < area(a) ? b : a)).id };
    }
  }

  /** Nothing may belong to a frame that it does not lie in. */
  private checkHomes() {
    for (const draft of this.drafts) {
      const { item, el } = draft;
      if (el.frame) this.checkHome(item, el);
      for (const name of this.present(draft)) mustLieIn(name, center(this.box(name)), item.ref ?? 'frame', el);
    }
  }

  private checkHome(item: NewItem, el: El) {
    const fresh = this.drafts.find((d) => d.el.id === el.frame);
    const name = item.in ?? (fresh ? (fresh.item.ref ?? 'frame') : el.frame!);
    mustLieIn(item.ref ?? item.type, center(el), name, elBox(this.at(el.frame!)!));
  }

  /** Things on the board that a new frame was asked to hold come into it. Their arrows follow when the frame is there, too. */
  private gather(draft: Draft) {
    this.editor.getState().patch(this.present(draft), () => ({ frame: draft.el.id }));
  }
}
