/**
 * The element model. Every module (renderer, editor, exports, sync, server
 * validation, templates) builds on this file.
 *
 * SPACES. A board is stored in BASE space: the layout of its base language.
 * When it is viewed in the other language the whole board is mirrored
 * (x -> -(x + w)), exactly like the hand-drawn process map this app grew from.
 * Mirroring is an involution, so the editor works in VIEW space only and the
 * store converts on the way in and out. See engine/mirror.ts.
 */

export type Lang = 'ar' | 'en';

/** Text in both languages. An empty side falls back to the other one. */
export interface Bi {
  ar: string;
  en: string;
}

export type StatusKey = 'done' | 'ready' | 'progress' | 'blocked' | 'rule' | 'plain';

export type FillStyle = 'none' | 'hachure' | 'cross' | 'dots' | 'solid';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
/** hand: Aref Ruqaa + Patrick Hand, pen: Playpen Sans Arabic, sans: Tajawal, naskh: Amiri. */
export type FontKey = 'hand' | 'pen' | 'sans' | 'naskh' | 'mono';
/** Logical alignment: start is the right-hand side for right-to-left text. */
export type Align = 'start' | 'center' | 'end';

export interface Style {
  stroke: string;
  fill: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  /** 0 = clean, 1 = hand-drawn, 2 = very loose. */
  roughness: number;
  /** 0..100 */
  opacity: number;
}

export interface Base extends Style {
  id: string;
  /** Top-left corner of the unrotated box, world units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Radians, clockwise, around the centre. */
  angle: number;
  /** Seed of the wobble, so a drawing always looks the same. */
  seed: number;
  /** Innermost group first. */
  groups: string[];
  /** Frame that contains the element. */
  frame: string | null;
  locked: boolean;
  /** http(s) or mailto only. */
  link: string | null;
  /** Fractional index: z-order, compared as a plain string. */
  z: string;

  /* Sync fields, managed by the store only. */
  version: number;
  nonce: number;
  /** Epoch milliseconds of the last change. */
  updated: number;
  deleted: boolean;
}

export type ShapeKind =
  | 'rect'
  | 'round'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'parallelogram'
  | 'hexagon'
  | 'cylinder'
  | 'document'
  | 'cloud'
  | 'star'
  | 'heart'
  | 'speech';

export interface Badge {
  status: StatusKey;
  text: Bi;
  /** te = top end, bs = bottom start (logical sides). */
  pos: 'te' | 'bs';
}

/** Box, diamond, ellipse… with a heading, a detail line, a status and a badge. */
export interface ShapeEl extends Base {
  type: 'shape';
  kind: ShapeKind;
  title: Bi;
  body: Bi;
  font: FontKey;
  /** Heading size; the detail line is about 0.75 of it. */
  fontSize: number;
  align: Align;
  status: StatusKey | null;
  badge: Badge | null;
}

/** Sticky note or status card: slightly tilted paper with title, body and tag. */
export interface NoteEl extends Base {
  type: 'note';
  title: Bi;
  body: Bi;
  /** Small monospace line at the bottom, for example a version or a date. */
  tag: string;
  font: FontKey;
  fontSize: number;
  align: Align;
  status: StatusKey | null;
}

export interface TextEl extends Base {
  type: 'text';
  text: Bi;
  font: FontKey;
  fontSize: number;
  align: Align;
  /** true: the box follows the text. false: text wraps at w. */
  autoWidth: boolean;
  /** Hand-drawn line under the text, used by headings. */
  underline: boolean;
}

export type PenMode = 'pen' | 'marker' | 'reed';

/**
 * Freehand stroke. pts is flat: x, y, pressure, x, y, pressure… relative to
 * (x, y). `reed` is the Arabic calligraphy pen: a flat nib held at an angle.
 */
export interface PenEl extends Base {
  type: 'pen';
  mode: PenMode;
  pts: number[];
}

export type LineKind = 'flow' | 'return' | 'resubmit' | 'sync' | 'plain';
export type Head = 'none' | 'arrow' | 'triangle' | 'dot' | 'diamond';
export type Routing = 'curve' | 'straight' | 'elbow';

/** Attachment to another element: a point given as a fraction of its box. */
export interface Binding {
  id: string;
  fx: number;
  fy: number;
}

/**
 * Line or arrow. pts is flat x, y pairs relative to (x, y), 2 points or more.
 * Here (x, y) is only the origin of pts and may lie anywhere; w and h are the
 * size of the bounding box and angle stays 0. Use elBox() for real bounds.
 */
export interface LineEl extends Base {
  type: 'line';
  pts: number[];
  kind: LineKind;
  routing: Routing;
  /** Sideways bow of a two-point curve, world units. Mirrors with the board. */
  bend: number;
  startHead: Head;
  endHead: Head;
  start: Binding | null;
  end: Binding | null;
  label: Bi;
  /** Position of the label along the line, 0..1. */
  labelAt: number;
  fontSize: number;
}

/** Swimlane or slide. Frames are the pages of presentation mode and of PDFs. */
export interface FrameEl extends Base {
  type: 'frame';
  title: Bi;
}

export interface ImageEl extends Base {
  type: 'image';
  fileId: string;
  alt: Bi;
}

/** Explains the statuses and line kinds the board actually uses. */
export interface LegendEl extends Base {
  type: 'legend';
}

export interface Milestone {
  id: string;
  title: Bi;
  body: Bi;
  status: StatusKey;
}

export interface TimelineEl extends Base {
  type: 'timeline';
  title: Bi;
  items: Milestone[];
}

/** Hand-drawn table. Sizes add up to w and h. Column 0 is the start side. */
export interface TableEl extends Base {
  type: 'table';
  /** cells[row][column] */
  cells: Bi[][];
  cols: number[];
  rows: number[];
  /** The first row is a tinted, bold header. */
  header: boolean;
  font: FontKey;
  fontSize: number;
}

export type El =
  | ShapeEl
  | NoteEl
  | TextEl
  | PenEl
  | LineEl
  | FrameEl
  | ImageEl
  | LegendEl
  | TimelineEl
  | TableEl;

export type ElType = El['type'];

/** `script` is the Arabic handwriting sheet: bold baseline, light guides. */
export type Paper = 'dots' | 'grid' | 'lines' | 'script' | 'plain';

/** Board-level settings; they sync together with the elements. */
export interface DocSettings {
  baseLang: Lang;
  paper: Paper;
  /** Renamed statuses; missing keys use the defaults. */
  statusNames: Partial<Record<StatusKey, Bi>>;
}

/** Image bytes, kept outside the elements. id is a hash of the content. */
export interface FileData {
  id: string;
  mime: 'image/webp' | 'image/png' | 'image/jpeg';
  dataUrl: string;
  w: number;
  h: number;
}

/** A complete board: the .freedraw file, a template, a version snapshot. */
export interface Scene {
  format: 'freedraw';
  v: 1;
  title: string;
  settings: DocSettings;
  elements: El[];
  files: Record<string, FileData>;
}

export interface Camera {
  /** World coordinates of the top-left corner of the viewport. */
  x: number;
  y: number;
  /** Zoom: screen = (world - camera) * z. */
  z: number;
}

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `chalk` is the green school blackboard. */
export type Theme = 'light' | 'dark' | 'chalk';

/**
 * The renderer turns an element into these primitives, and everything else
 * (canvas, SVG, the exported HTML, PDF) draws the same primitives. Coordinates
 * are world units, before the element's rotation.
 */
export type Op =
  | {
      t: 'path';
      d: string;
      fill?: string;
      stroke?: string;
      sw?: number;
      dash?: number[];
      cap?: 'round' | 'butt' | 'square';
      /** SVG path that clips this one, used by hachure fills. */
      clip?: string;
      alpha?: number;
      /** Highlighter strokes blend with what is under them. */
      blend?: 'multiply';
    }
  | {
      t: 'text';
      x: number;
      y: number;
      s: string;
      size: number;
      font: string;
      weight?: number;
      fill: string;
      /** Outline in paper colour that keeps text readable over hachure. */
      halo?: string;
      anchor: 'left' | 'center' | 'right';
      dir: 'rtl' | 'ltr';
    }
  | { t: 'image'; fileId: string; x: number; y: number; w: number; h: number };
