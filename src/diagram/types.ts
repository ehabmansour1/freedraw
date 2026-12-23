import type { Bi, ShapeKind, StatusKey } from '@/engine/types';

/** What the text of a diagram says, before anything has a place. */

export interface DiagramNode {
  id: string;
  title: Bi;
  shape: ShapeKind;
  status: StatusKey | null;
  /** Id of the lane the step belongs to. */
  lane: string | null;
}

export interface DiagramEdge {
  from: string;
  to: string;
  /** `return` is the dashed arrow that goes back to an earlier step. */
  kind: 'flow' | 'return' | 'plain';
  /** Arrow heads at both ends. */
  both: boolean;
  dashed: boolean;
  label: Bi;
}

export interface DiagramLane {
  id: string;
  title: Bi;
}

export interface Diagram {
  kind: 'flow' | 'mindmap';
  title: Bi | null;
  /** side: steps follow the reading direction. down: from top to bottom. */
  direction: 'side' | 'down';
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  lanes: DiagramLane[];
}

export interface DiagramError {
  /** 1 for the first line. */
  line: number;
  message: Bi;
}

export interface ParsedDiagram {
  /** What could be understood; lines with errors are left out. */
  diagram: Diagram;
  errors: DiagramError[];
}
