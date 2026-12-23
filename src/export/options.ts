import type { Box, Lang, Paper, Theme } from '@/engine/types';

/** What every export takes besides the board itself, which is always in BASE space. */
export interface ExportOptions {
  /** Language to show. The layout mirrors when it is not the board's own. */
  lang: Lang;
  theme: Theme;
  /** Sheet under the drawing: the board's own when left out, null for a transparent background. */
  paper?: Paper | null;
  /** Part of the board to show, in the view space of `lang`. Everything by default. */
  box?: Box;
  /** Only these elements, and what lies in the frames among them. */
  ids?: Iterable<string>;
  /** Pixels per world unit, 2 by default. */
  scale?: number;
}

export interface PdfOptions extends ExportOptions {
  /** board: one page around everything, the default. frames: one page per frame, in reading order. */
  pages?: 'board' | 'frames';
}

export interface VideoOptions extends ExportOptions {
  /** Stops the recording; the promise then rejects with an AbortError. */
  signal?: AbortSignal;
}
