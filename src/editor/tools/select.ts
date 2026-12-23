import { boxContains, boxHit, elBox, growBox } from '@/engine/geometry';
import { paperColor } from '@/engine/theme';
import type { Box, El, Op, Pt } from '@/engine/types';
import { expandGroups } from '../actions/arrange';
import { growFrom, isNode, type Side } from '../actions/connect';
import { hangs, resolver } from '../actions/units';
import { els, getEl, type Editor } from '../store';
import type { CanvasTool, Surface } from '../pointer/surface';
import { linkAt, openLink } from './links';
import { hitTop } from './pick';
import { cursorOf, handleAt, handleOps, insideBox, outlineOps, selectionOf } from './select/box';
import type { Drag } from './select/drag';
import { plusAt, plusOps, startPlus, type Plus } from './select/grow';
import { lineHandleAt, lineHandleOps, onLabel, startLabel, startLineHandle, withoutCorner } from './select/line';
import { startMove } from './select/move';
import { startResize, startTurn } from './select/resize';
import { ruleAt, startRule } from './select/table';
import { startText } from './text';
import { textAt } from './text-target';
import type { ToolEvent } from './types';

/** Choosing elements and changing them with their handles. */

type State = ReturnType<Editor['getState']>;

/** Pixels a press may wander before it counts as dragging. */
const SLOP = { mouse: 3, pen: 5, touch: 9 };

/** What a press will do: `drag` once the pointer moves, `click` if it does not. */
interface Press {
  from: ToolEvent;
  start: () => Drag | null;
  click?: () => void;
}

export function selectTool(surface: Surface): CanvasTool {
  const { editor, px } = surface;
  let press: Press | null = null;
  let drag: Drag | null = null;
  let cursor = 'default';
  /** Group whose members can be selected one by one. */
  let inside: string | null = null;
  /** Box under the mouse, which shows its plus signs. */
  let hovered: string | null = null;
  let hot: Side | null = null;

  const state = () => editor.getState();

  /** Everything that is selected together with an element. */
  function unit(el: El, alone: boolean): string[] {
    if (alone) return [el.id];
    const depth = inside ? el.groups.indexOf(inside) : -1;
    if (depth < 0) {
      inside = null;
      return expandGroups(editor, [el.id]);
    }
    const inner = el.groups[depth - 1];
    return inner ? els(state()).filter((o) => o.groups.includes(inner)).map((o) => o.id) : [el.id];
  }

  /** Boxes that show plus signs: a single selected one, and the one under the mouse. */
  const growers = (s: State): El[] => {
    const ids = new Set([...(s.selection.length === 1 ? s.selection : []), ...(hovered && s.selection.length < 2 ? [hovered] : [])]);
    return [...ids].flatMap((id) => getEl(s, id) ?? []).filter(isNode);
  };

  const plusUnder = (s: State, p: Pt): { el: El; plus: Plus } | null => {
    for (const el of growers(s)) {
      const plus = plusAt(el, p, px, surface.coarse());
      if (plus) return { el, plus };
    }
    return null;
  };

  const begin = (e: ToolEvent, start: Press['start'], click?: Press['click']) => {
    press = { from: e, start, click };
  };

  /** Handles of the current selection, before anything on the board itself. */
  function pressHandle(s: State, e: ToolEvent): boolean {
    const coarse = surface.coarse();
    const one = s.selection.length === 1 ? getEl(s, s.selection[0]) : undefined;
    if (one?.type === 'line') {
      const h = lineHandleAt(one, e.at, resolver(s), px, coarse);
      if (h) {
        if (e.clicks === 2 && h.kind === 'corner') s.put([withoutCorner(one, h.i, resolver(s))]);
        // The middle of a line is where people double click to write on it.
        else if (e.clicks === 2 && h.kind !== 'end') begin(e, () => startLineHandle(surface, one, h, e.at), () => surface.edit({ id: one.id, field: 'label' }));
        else begin(e, () => startLineHandle(surface, one, h, e.at));
        return true;
      }
    }
    const sel = selectionOf(s);
    const handle = sel && handleAt(sel, e.at, px, coarse);
    if (sel && handle) {
      begin(e, () => (handle.kind === 'turn' ? startTurn(surface, sel, e.at) : startResize(surface, sel, handle, e.at)));
      return true;
    }
    const grow = plusUnder(s, e.at);
    if (grow) {
      begin(e, () => startPlus(surface, grow.el, grow.plus), () => growFrom(editor, grow.el.id, grow.plus.side));
      return true;
    }
    const rule = one?.type === 'table' && ruleAt(one, e.at, s.viewLang, px, coarse);
    if (rule && e.clicks === 1) {
      begin(e, () => startRule(surface, one, rule, e.at));
      return true;
    }
    return false;
  }

  function pressElement(s: State, e: ToolEvent, el: El) {
    const chosen = s.selection.includes(el.id);
    if (e.clicks === 2 && !e.mods.shift) return begin(e, () => startMove(surface, e.at, e.mods.alt), () => open(state(), e, el));
    if (el.type === 'line' && onLabel(el, e.at, surface.view())) {
      if (!chosen) s.select([el.id]);
      return begin(e, () => startLabel(surface, el));
    }
    const ids = unit(el, e.mods.mod);
    if (e.mods.shift) {
      if (!chosen) s.select([...new Set([...s.selection, ...ids])]);
      // An element that was selected leaves the selection only if it is not dragged.
      return begin(e, () => startMove(surface, e.at, e.mods.alt), chosen ? () => state().select(state().selection.filter((id) => !ids.includes(id))) : undefined);
    }
    if (!chosen) s.select(ids);
    begin(e, () => bodyDrag(s, e, el, ids), chosen ? () => state().select(ids) : undefined);
  }

  /** A line between two shapes cannot be moved away from them, so pulling at it bends it. */
  function bodyDrag(s: State, e: ToolEvent, el: El, ids: string[]): Drag {
    if (el.type !== 'line' || ids.length > 1 || !hangs(el, resolver(s))) return startMove(surface, e.at, e.mods.alt);
    return startLineHandle(surface, el, el.routing === 'straight' ? { kind: 'add', i: 1, at: e.at } : { kind: 'bow', i: 0, at: e.at }, e.at);
  }

  /** Double click: into a group first, then into the text. */
  function open(s: State, e: ToolEvent, el: El) {
    const group = el.groups.at(-1);
    if (group && !(inside && el.groups.includes(inside))) {
      [inside] = el.groups;
      return s.select([el.id]);
    }
    const target = textAt(el, e.at, surface.view());
    if (target) surface.edit(target);
  }

  function pressPaper(s: State, e: ToolEvent) {
    const sel = selectionOf(s);
    if (e.clicks === 2) return begin(e, () => marquee(surface, e.at, []), () => write(state(), e.at));
    const within = sel && !e.mods.shift && sel.list.some((el) => !el.locked) && insideBox(sel, e.at);
    if (within) return begin(e, () => startMove(surface, e.at, e.mods.alt), () => state().select([]));
    const kept = e.mods.shift ? s.selection : [];
    if (!kept.length) {
      inside = null;
      if (s.selection.length) s.select([]);
    }
    begin(e, () => marquee(surface, e.at, kept));
  }

  /** Double click on empty paper: into the shape around it, or a new text. */
  function write(s: State, at: Pt) {
    const host = hostOf(s, at);
    const target = host && textAt(host, at, surface.view());
    if (!target) return startText(surface, at);
    s.select([target.id]);
    surface.edit(target);
  }

  function look(e: ToolEvent) {
    const s = state();
    const coarse = surface.coarse();
    const wasHot = hot;
    const wasOver = hovered;
    const plus = plusUnder(s, e.at);
    hot = plus?.plus.side ?? null;
    const under = hitTop(s, e.at, surface.reach());
    if (!plus) {
      const old = hovered ? getEl(s, hovered) : undefined;
      if (under && isNode(under)) hovered = under.id;
      // On the way from the box to a plus sign the box stays hovered.
      else if (!old || !boxHit(growBox(elBox(old), px(38)), e.at)) hovered = null;
    }
    cursor = cursorAt(s, e.at, coarse, !!plus, under);
    if (hot !== wasHot || hovered !== wasOver) surface.redraw();
  }

  function cursorAt(s: State, p: Pt, coarse: boolean, plus: boolean, under: El | null): string {
    if (linkAt(s, p, px, coarse)) return 'pointer';
    const one = s.selection.length === 1 ? getEl(s, s.selection[0]) : undefined;
    if (one?.type === 'line' && lineHandleAt(one, p, resolver(s), px, coarse)) return 'grab';
    const sel = selectionOf(s);
    const handle = sel && handleAt(sel, p, px, coarse);
    if (sel && handle) return cursorOf(handle, sel.angle);
    if (plus) return 'pointer';
    const rule = one?.type === 'table' && ruleAt(one, p, s.viewLang, px, coarse);
    if (rule) return rule.axis === 'x' ? 'col-resize' : 'row-resize';
    if (under?.type === 'line' && onLabel(under, p, surface.view())) return 'grab';
    if (under || (sel && sel.list.some((el) => !el.locked) && insideBox(sel, p))) return 'move';
    return 'default';
  }

  function reset() {
    press = null;
    drag = null;
    surface.redraw();
  }

  return {
    id: 'select',
    cursor: () => drag?.cursor ?? cursor,

    down(e) {
      const s = state();
      const link = linkAt(s, e.at, px, surface.coarse());
      if (link) return begin(e, () => null, () => openLink(link));
      if (pressHandle(s, e)) return;
      const el = hitTop(s, e.at, surface.reach());
      if (el) pressElement(s, e, el);
      else pressPaper(s, e);
    },

    move(e) {
      if (!press) return;
      if (!drag) {
        const { at } = press.from;
        if (Math.hypot(e.at.sx - at.sx, e.at.sy - at.sy) < SLOP[e.pointer]) return;
        state().begin();
        drag = press.start();
        hovered = null;
      }
      drag?.move(e);
    },

    up(e) {
      if (drag) {
        drag.move(e);
        drag.drop?.();
        state().end();
        drag.done?.();
        state().set({ marquee: null });
      } else press?.click?.();
      reset();
      if (e.pointer === 'mouse') look(e);
    },

    hover: look,

    out() {
      hovered = hot = null;
      surface.redraw();
    },

    cancel() {
      if (drag) {
        state().abort();
        state().set({ marquee: null });
      }
      reset();
    },

    leave() {
      inside = hovered = hot = null;
      cursor = 'default';
    },

    overlay() {
      const s = state();
      const { theme, viewLang } = s;
      const coarse = surface.coarse();
      const paper = paperColor(theme);
      if (drag) return { ops: [...outlineOps(s, px), ...(drag.ops?.() ?? [])] };
      if (s.editing) return null;
      const ops: Op[] = [];
      const one = s.selection.length === 1 ? getEl(s, s.selection[0]) : undefined;
      if (one?.type === 'line') ops.push(...lineHandleOps(one, resolver(s), theme, paper, px, coarse));
      const sel = selectionOf(s);
      if (sel) ops.push(...(sel.single ? [] : outlineOps(s, px)), ...handleOps(sel, theme, paper, px, coarse));
      for (const el of growers(s)) ops.push(...plusOps(el, hot, theme, viewLang, paper, px, coarse));
      return ops.length ? { ops } : null;
    },
  };
}

/** The empty middle of an outlined shape belongs to the shape, unless it is a box around other things. */
function hostOf(s: State, p: Pt): El | null {
  const resolve = resolver(s);
  const list = els(s);
  const host = list.findLast((el) => el.type === 'shape' && !el.locked && boxHit(elBox(el), p));
  if (!host) return null;
  const box = elBox(host);
  return list.some((el) => el !== host && el.type !== 'line' && boxContains(box, elBox(el, resolve))) ? null : host;
}

/** A box pulled over the paper: selects what lies completely inside it. */
function marquee(surface: Surface, from: Pt, kept: string[]): Drag {
  const { editor } = surface;
  return {
    move(e) {
      const s = editor.getState();
      const box: Box = { x: Math.min(from.x, e.at.x), y: Math.min(from.y, e.at.y), w: Math.abs(e.at.x - from.x), h: Math.abs(e.at.y - from.y) };
      const resolve = resolver(s);
      const found = els(s).filter((el) => !el.locked && boxContains(box, elBox(el, resolve))).map((el) => el.id);
      const ids = [...new Set([...kept, ...expandGroups(editor, found)])];
      const same = ids.length === s.selection.length && ids.every((id, i) => id === s.selection[i]);
      s.set(same ? { marquee: box } : { marquee: box, selection: ids });
    },
    cursor: 'default',
  };
}
