import type { Op, Pt } from '@/engine/types';
import type { Editor, Tool } from '../store';

export interface Modifiers {
  shift: boolean;
  alt: boolean;
  /** Ctrl, or Command on a Mac. */
  mod: boolean;
}

/** A pointer sample, already converted to view-space world units. */
export interface ToolPoint extends Pt {
  /** CSS pixels inside the canvas. */
  sx: number;
  sy: number;
  /** 0..1; constant for a mouse, simulated from speed for a finger. */
  pressure: number;
  time: number;
}

export interface ToolEvent {
  at: ToolPoint;
  /** Every sample since the last event, oldest first. Includes `at`. */
  trail: ToolPoint[];
  pointer: 'mouse' | 'pen' | 'touch';
  mods: Modifiers;
  /** 1 for a single press, 2 for a double press. */
  clicks: number;
}

export interface ToolContext {
  editor: Editor;
  /** Repaints the overlay canvas only. */
  redraw(): void;
  /** World units that look like n CSS pixels. */
  px(n: number): number;
}

/** What a tool draws on top of the board while it is in use, in world units. */
export interface Overlay {
  ops: Op[];
}

/**
 * One file per tool. The canvas routes pointer events here; panning, zooming,
 * pinching and the pen eraser are handled before a tool sees anything.
 */
export interface ToolHandler {
  id: Tool;
  cursor: string | ((ctx: ToolContext) => string);
  down?(e: ToolEvent, ctx: ToolContext): void;
  move?(e: ToolEvent, ctx: ToolContext): void;
  up?(e: ToolEvent, ctx: ToolContext): void;
  /** No button pressed. */
  hover?(e: ToolEvent, ctx: ToolContext): void;
  /** Esc, a second finger, a lost pointer. Must leave the board as before the press. */
  cancel?(ctx: ToolContext): void;
  /** The tool was switched away from. */
  leave?(ctx: ToolContext): void;
  overlay?(ctx: ToolContext): Overlay | null;
}
