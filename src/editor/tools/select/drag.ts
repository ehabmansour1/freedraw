import type { Op } from '@/engine/types';
import type { ToolEvent } from '../types';

/**
 * One thing that is being dragged: elements, a handle, the end of a line… The
 * select tool opens an undo step before the first move and closes it after
 * drop(); a cancelled drag is rolled back by the tool.
 */
export interface Drag {
  move(e: ToolEvent): void;
  drop?(): void;
  /** Runs after the undo step is closed, for what opens a step of its own. */
  done?(): void;
  ops?(): Op[];
  cursor?: string;
}
