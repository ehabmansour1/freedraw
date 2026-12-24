import { center, boundsOf } from '@/engine/geometry';
import type { Pt } from '@/engine/types';
import { expandGroups } from '../actions/arrange';
import { resolver } from '../actions/units';
import { getEl, selected } from '../store';
import { pointedAt } from '../tools/pick';
import type { Tools } from '../tools';
import type { ToolEvent } from '../tools/types';
import { fingers } from './fingers';
import { useCanvasMenu } from './menu';
import { usePenMode } from './pen-mode';
import { pointerPosition } from './position';
import { kindOf, local, toolEvent, type PointerKind } from './samples';
import type { CanvasTool, Surface } from './surface';
import { listenWheel } from './wheel';

/**
 * Decides what every press on the canvas means: a tool, moving the board, a
 * pinch, a palm that has to be ignored, or the menu.
 */

/** What the tools can ask about the pointer that was used last. */
export interface Input {
  kind: PointerKind;
  last: PointerEvent | null;
}

export interface Pipeline {
  /** The tool that is in use, which is the eraser while a stylus is held upside down. */
  tool(): CanvasTool;
  /** Another tool was chosen, or the board can no longer be edited. */
  toolChanged(before: CanvasTool): void;
  /** Tool for the present state of the board. */
  current(): CanvasTool;
  stop(): void;
}

const DOUBLE = { ms: 420, mouse: 6, pen: 16, touch: 26 };
/** A second finger this soon after the first one means that the first one was not drawing. */
const SECOND_FINGER_MS = 150;
const STILL = 9;
const LONG_PRESS_MS = 500;
/** Hands rest on the glass a moment longer than the stylus. */
const AFTER_PEN_MS = 500;
const PALM_PX = 70;
const ERASER_BUTTON = 32;
const BARREL_BUTTON = 2;

/** One pointer that is down. Touches that pinch are kept by fingers(). */
interface Contact {
  id: number;
  kind: PointerKind;
  role: 'tool' | 'pan' | 'ignored';
  tool: CanvasTool;
  first: ToolEvent;
  /** Where it was last, for panning. */
  x: number;
  y: number;
  moved: boolean;
}

interface Options {
  ctx: Surface;
  el: HTMLElement;
  tools: Tools;
  input: Input;
}

export function listenPointers({ ctx, el, tools, input }: Options): Pipeline {
  const { editor } = ctx;
  const hands = fingers(editor);
  const ignored = new Set<number>();
  let active: Contact | null = null;
  let space = false;
  let penAt = -Infinity;
  let press = 0;
  /** What was selected before the first finger came down. */
  let kept: string[] = [];
  let before: { time: number; at: Pt; clicks: number; kind: PointerKind } | null = null;

  const state = () => editor.getState();
  const current = () => (state().mode === 'edit' ? tools[state().tool] : tools.hand);
  const used = () => (active?.role === 'tool' ? active.tool : current());

  function showCursor() {
    const { cursor } = used();
    const pan = space || active?.role === 'pan';
    el.style.cursor = pan ? (active ? 'grabbing' : 'grab') : typeof cursor === 'function' ? cursor(ctx) : cursor;
  }

  const event = (e: PointerEvent, clicks = active?.first.clicks ?? 1) => toolEvent(editor, el, e, clicks);

  function clicksOf(e: PointerEvent, kind: PointerKind): number {
    const at = local(el, e);
    const again = before && before.kind === kind && before.clicks === 1 && e.timeStamp - before.time < DOUBLE.ms && Math.hypot(at.x - before.at.x, at.y - before.at.y) < DOUBLE[kind];
    before = { time: e.timeStamp, at, clicks: again ? 2 : 1, kind };
    return before.clicks;
  }

  function release() {
    window.clearTimeout(press);
    active = null;
  }

  function cancel() {
    const was = active;
    release();
    if (was?.role === 'tool') was.tool.cancel?.(ctx);
    if (was && was.tool !== current()) was.tool.out?.();
    showCursor();
  }

  /** Ends typing first: a press on the paper belongs to the board again. */
  const settle = () => {
    if (state().editing) state().set({ editing: null });
  };

  function start(e: PointerEvent, role: 'tool' | 'pan', tool = current()) {
    const kind = kindOf(e);
    const first = event(e, clicksOf(e, kind));
    active = { id: e.pointerId, kind, role, tool, first, x: e.clientX, y: e.clientY, moved: false };
    if (kind === 'touch' && (role === 'pan' || tool === tools.select || tool === tools.hand)) {
      press = window.setTimeout(() => {
        cancel();
        openMenu(e.clientX, e.clientY);
      }, LONG_PRESS_MS);
    }
    if (role === 'tool') tool.down?.(first, ctx);
  }

  /* ------------------------------------------------------------------ menu */

  function openMenu(x: number, y: number) {
    const s = state();
    if (s.mode !== 'edit') return;
    const p = local(el, { clientX: x, clientY: y });
    const world = { x: s.camera.x + p.x / s.camera.z, y: s.camera.y + p.y / s.camera.z };
    const hit = pointedAt(s, world, ctx.reach(), { locked: true });
    if (!hit) s.select([]);
    else if (!s.selection.includes(hit.id)) s.select(expandGroups(editor, [hit.id]));
    useCanvasMenu.getState().open({ x, y, world, target: hit?.id ?? null });
  }

  function onContextMenu(e: MouseEvent) {
    // Writing has the browser's own menu, with its spelling suggestions.
    if (e.target instanceof HTMLTextAreaElement) return;
    e.preventDefault();
    // Long presses are timed here, so that they work the same on every phone.
    if (hands.count) return;
    // Ctrl+click on a Mac has already pressed the tool; a real drag goes on.
    if (active?.moved) return;
    cancel();
    settle();
    if (e.button === 2 || e.ctrlKey) return openMenu(e.clientX, e.clientY);
    // The menu key has no place of its own.
    const s = state();
    const box = boundsOf(selected(s), resolver(s));
    const r = el.getBoundingClientRect();
    const c = box ? center(box) : { x: s.camera.x + s.viewport.w / 2 / s.camera.z, y: s.camera.y + s.viewport.h / 2 / s.camera.z };
    const at = { x: r.left + (c.x - s.camera.x) * s.camera.z, y: r.top + (c.y - s.camera.y) * s.camera.z };
    useCanvasMenu.getState().open({ ...at, world: c, target: s.selection[0] ?? null });
  }

  /* -------------------------------------------------------------- pointers */

  function capture(id: number) {
    try {
      el.setPointerCapture(id);
    } catch {
      // On a busy page the finger is up again before its press is handled. The tap still counts.
    }
  }

  function onDown(e: PointerEvent) {
    const s = state();
    if (s.mode === 'present') return;
    const kind = kindOf(e);
    input.kind = kind;
    input.last = e;
    if (kind === 'touch') return touchDown(e);
    if (active && active.kind === 'touch') {
      // The hand was on the glass before the stylus.
      cancel();
      hands.reset();
    }
    if (active) return;
    if (e.button === 2 || (kind === 'pen' && e.buttons & BARREL_BUTTON)) return;
    if (kind === 'pen') {
      penAt = e.timeStamp;
      if (!usePenMode.getState().on) usePenMode.getState().set(true);
    }
    settle();
    capture(e.pointerId);
    const erasing = e.buttons & ERASER_BUTTON && s.mode === 'edit';
    if (e.button === 1 || space) start(e, 'pan');
    else start(e, 'tool', erasing ? tools.eraser : current());
    showCursor();
  }

  function touchDown(e: PointerEvent) {
    const penBusy = active?.kind === 'pen' || e.timeStamp - penAt < AFTER_PEN_MS;
    if (usePenMode.getState().on && (penBusy || Math.max(e.width, e.height) > PALM_PX)) {
      ignored.add(e.pointerId);
      return;
    }
    // A finger that comes late does not interrupt a stroke.
    if (active && hands.count === 1 && active.role === 'tool' && active.moved && e.timeStamp - active.first.at.time > SECOND_FINGER_MS) {
      ignored.add(e.pointerId);
      return;
    }
    capture(e.pointerId);
    hands.down(e.pointerId, local(el, e), e.timeStamp);
    if (hands.count > 1) {
      const tapped = active?.role === 'tool';
      cancel();
      // Zooming is not choosing: the first finger only happened to land on something.
      if (tapped) state().select(kept.filter((id) => getEl(state(), id)));
      before = null;
      return;
    }
    settle();
    kept = state().selection;
    start(e, usePenMode.getState().on && state().mode === 'edit' ? 'pan' : 'tool');
  }

  function onMove(e: PointerEvent) {
    if (ignored.has(e.pointerId) || state().mode === 'present') return;
    const kind = kindOf(e);
    if (kind === 'touch') hands.move(e.pointerId, local(el, e));
    if (kind === 'pen') penAt = e.timeStamp;
    if (!active) {
      if (kind === 'touch') return;
      input.kind = kind;
      input.last = e;
      const at = event(e, 1);
      pointerPosition(editor).setState({ at: at.at, last: at.at });
      if (!space) current().hover?.(at, ctx);
      return showCursor();
    }
    if (e.pointerId !== active.id) return;
    // The button went up where the page could not see it.
    if (kind === 'mouse' && !e.buttons) return onUp(e);
    const now = event(e);
    input.last = e;
    pointerPosition(editor).setState({ at: now.at, last: now.at });
    const { first } = active;
    if (!active.moved && Math.hypot(now.at.sx - first.at.sx, now.at.sy - first.at.sy) > (kind === 'touch' ? STILL : 3)) {
      active.moved = true;
      window.clearTimeout(press);
    }
    if (active.role === 'tool') active.tool.move?.(now, ctx);
    else if (active.role === 'pan' && active.moved) {
      const { x, y, z } = state().camera;
      state().setCamera({ x: x - (e.clientX - active.x) / z, y: y - (e.clientY - active.y) / z, z });
      active.x = e.clientX;
      active.y = e.clientY;
    }
    showCursor();
  }

  function onUp(e: PointerEvent) {
    if (ignored.delete(e.pointerId)) return;
    const kind = kindOf(e);
    if (kind === 'pen') penAt = e.timeStamp;
    if (kind === 'touch') {
      const taps = hands.up(e.pointerId, e.timeStamp);
      pointerPosition(editor).setState({ at: null });
      if (taps > 1 && state().mode === 'edit') return taps === 2 ? state().undo() : state().redo();
    }
    if (active?.id !== e.pointerId) return;
    const was = active;
    // A cancelled pointer has no place any more, so the stroke ends where it was seen last.
    const last = e.type === 'pointercancel' && input.last ? { ...event(input.last), trail: [] } : event(e);
    release();
    if (was.role === 'tool') {
      was.tool.up?.(last, ctx);
      if (was.tool !== current()) was.tool.out?.();
    } else if (!was.moved && kind === 'touch' && current() === tools.select) {
      // With a stylus around, a finger moves the board, but it may still point at something.
      tools.select.down?.(was.first, ctx);
      tools.select.up?.(last, ctx);
    }
    showCursor();
  }

  function onCancel(e: PointerEvent) {
    if (ignored.delete(e.pointerId)) return;
    // The system takes a stroke of a stylus away when it sees a palm; the ink is still wanted.
    if (active?.id === e.pointerId && active.kind === 'pen') return onUp(e);
    if (e.pointerType === 'touch') hands.up(e.pointerId, Infinity);
    if (active?.id === e.pointerId) cancel();
  }

  function onLeave(e: PointerEvent) {
    if (active || e.pointerType === 'touch') return;
    pointerPosition(editor).setState({ at: null });
    current().out?.();
  }

  /* -------------------------------------------------------------- keyboard */

  /** The pointer stands still, but a key or the board under it has changed. */
  function repeat(mods?: ToolEvent['mods']) {
    if (active?.role !== 'tool' || !active.moved || !input.last) return;
    const now = event(input.last);
    active.tool.move?.({ ...now, trail: [now.at], mods: mods ?? now.mods }, ctx);
  }

  const MODIFIERS = new Set(['Shift', 'Alt', 'Control', 'Meta']);
  const CONTROLS = 'button, a[href], input, textarea, select, summary, [contenteditable], [role=menu], [role=dialog], dialog';

  function onKey(e: KeyboardEvent) {
    const down = e.type === 'keydown';
    if (active && MODIFIERS.has(e.key)) {
      // Alt alone would move the focus to the menu of the browser.
      e.preventDefault();
      return repeat({ shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey });
    }
    if (down && e.key === 'Escape' && active?.role === 'tool') {
      e.preventDefault();
      // The same key also clears the selection, which is not meant here.
      e.stopImmediatePropagation();
      return cancel();
    }
    if (e.code !== 'Space' || e.defaultPrevented || state().mode === 'present') return;
    if (!down) {
      space = false;
      return showCursor();
    }
    if (state().editing || (e.target instanceof Element && e.target.closest(CONTROLS))) return;
    e.preventDefault();
    space = true;
    showCursor();
  }

  const onBlur = () => {
    space = false;
    showCursor();
  };

  /* ---------------------------------------------------------------- browser */

  /** Keeps the stylus of an iPad from writing into text fields nearby, and the page from moving. */
  const hold = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };
  /** The middle button would start the scrolling of the browser. */
  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  };

  const board = el.parentElement ?? el;
  const stopWheel = listenWheel(editor, board, () => hands.count > 0, repeat);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('mousedown', onMouseDown);
  el.addEventListener('touchstart', hold, { passive: false });
  el.addEventListener('touchmove', hold, { passive: false });
  board.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', onBlur);
  showCursor();

  return {
    tool: used,
    current,
    toolChanged(was) {
      if (active?.role === 'tool' && active.tool === was) cancel();
      was.leave?.(ctx);
      showCursor();
    },
    stop() {
      cancel();
      stopWheel();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('mousedown', onMouseDown);
      el.removeEventListener('touchstart', hold);
      el.removeEventListener('touchmove', hold);
      board.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    },
  };
}
