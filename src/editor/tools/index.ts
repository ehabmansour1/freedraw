import type { CanvasTool, Surface } from '../pointer/surface';
import type { Tool } from '../store';
import { eraserTool } from './eraser';
import { frameTool } from './frame';
import { handTool } from './hand';
import { laserTool } from './laser';
import { lassoTool } from './lasso';
import { lineTool } from './line';
import { noteTool } from './note';
import { penTool } from './pen';
import { selectTool } from './select';
import { shapeTool } from './shape';
import { textTool } from './text';

export type Tools = Record<Tool, CanvasTool>;

/** A set of tools for one canvas. They keep what they are doing to themselves. */
export const createTools = (surface: Surface): Tools => ({
  select: selectTool(surface),
  lasso: lassoTool(surface),
  hand: handTool(surface),
  shape: shapeTool(surface),
  note: noteTool(surface),
  text: textTool(surface),
  pen: penTool(surface),
  line: lineTool(surface),
  eraser: eraserTool(surface),
  frame: frameTool(surface),
  laser: laserTool(surface),
});
