import type { RenderCtx } from '@/engine/render';
import type { EditingTarget } from '../store';
import type { ToolContext, ToolHandler, ToolPoint } from '../tools/types';

/** What the canvas offers to its own tools, on top of the documented ToolContext. */
export interface Surface extends ToolContext {
  /** The board as the renderer sees it. */
  view(): RenderCtx;
  /** Touch screens get larger handles and no hover. */
  coarse(): boolean;
  /** Reach of a hit test in world units: larger for a finger than for a mouse. */
  reach(): number;
  /** Where the browser expects the stylus next. Drawn, never stored. */
  predicted(): ToolPoint[];
  /** Elements shown faintly. */
  setFaded(ids: ReadonlySet<string>): void;
  /** Opens a text for typing. */
  edit(target: EditingTarget): void;
  /** Repaints the overlay on every frame while `running` returns true. */
  animate(running: (now: number) => boolean): void;
}

export interface CanvasTool extends ToolHandler {
  /** The mouse has left the board while no button was pressed. */
  out?(): void;
}
