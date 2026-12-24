import { flushSync } from 'react-dom';
import { ImageCache } from '@/engine/canvas';
import { loadFonts, rareFontsIn } from '@/engine/text';
import { listenPointers, type Input } from '../pointer/pipeline';
import { predictedPoints } from '../pointer/samples';
import type { Surface } from '../pointer/surface';
import { getEl, type Editor } from '../store';
import { createTools } from '../tools';
import { followed } from '../tools/follow';
import { renderCtx } from './context';
import { OverlayLayer } from './overlay';
import { SceneLayer } from './scene';

/** Runs one canvas: paints when something has changed, at most once per frame, and connects the pointer to the tools. */

/** More pixels than this cost a lot and cannot be seen on a drawing. */
const MAX_DPR = 2;
const REACH = { mouse: 5, pen: 8, touch: 14 };
/** Far away a few pixels are a large piece of the board: a finger would find every arrow over a box instead of the box. */
const MOST_REACH = 24;

const NOTHING: ReadonlySet<string> = new Set();

const sized = (canvas: HTMLCanvasElement, w: number, h: number) => {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
};

export function mountStage(editor: Editor, root: HTMLElement, sceneCanvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement): () => void {
  const scene = sceneCanvas.getContext('2d', { alpha: false });
  const overlay = overlayCanvas.getContext('2d');
  if (!scene || !overlay) return () => {};

  const state = () => editor.getState();
  const sceneLayer = new SceneLayer();
  const overlayLayer = new OverlayLayer();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const input: Input = { kind: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', last: null };
  let faded = NOTHING;
  let running: ((now: number) => boolean) | null = null;
  let frame = 0;
  let dirty = { scene: true, overlay: true };

  /* ----------------------------------------------------------------- paint */

  const px = (n: number) => n / state().camera.z;

  function paint(now: number) {
    frame = 0;
    const s = state();
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(s.viewport.w * dpr), Math.round(s.viewport.h * dpr)];
    // A new size empties a canvas, so both have to be painted again.
    if (sceneCanvas.width !== w || sceneCanvas.height !== h) dirty = { scene: true, overlay: true };
    const { scene: board, overlay: marks } = dirty;
    dirty = { scene: false, overlay: false };
    if (board) {
      sized(sceneCanvas, w, h);
      sceneLayer.paint(scene!, { state: s, dpr, images, faded });
    }
    if (running && !running(now)) running = null;
    if (marks) {
      sized(overlayCanvas, w, h);
      const tool = s.mode === 'present' ? null : pipeline.tool();
      const shown = tool?.overlay?.(surface) ?? null;
      const blend = shown?.ops.some((op) => op.t === 'path' && op.blend) ? 'multiply' : '';
      // The marker darkens what is under it, also while it is still on this canvas.
      if (overlayCanvas.style.mixBlendMode !== blend) overlayCanvas.style.mixBlendMode = blend;
      const moving = overlayLayer.paint(overlay!, {
        state: s, dpr, images, px, tool: shown, ownSelection: tool === tools.select && !s.editing, still: calm.matches,
        follow: followed(editor).getState().id,
      });
      if (moving) redraw();
    }
    if (running) redraw();
  }

  const schedule = () => {
    frame ||= requestAnimationFrame(paint);
  };
  function redraw() {
    dirty.overlay = true;
    schedule();
  }
  const repaint = () => {
    dirty.scene = true;
    schedule();
  };

  /* ----------------------------------------------------------------- tools */

  const images = new ImageCache((id) => state().files[id], () => {
    repaint();
    redraw();
  });

  const surface: Surface = {
    editor,
    redraw,
    px,
    view: () => renderCtx(state()),
    coarse: () => input.kind === 'touch',
    reach: () => Math.min(px(REACH[input.kind]), MOST_REACH),
    predicted: () => (input.last ? predictedPoints(editor, overlayCanvas, input.last) : []),
    setFaded(ids) {
      if (ids === faded || (!ids.size && !faded.size)) return;
      faded = ids;
      repaint();
    },
    // At once, because phones open their keyboard only for a focus that is set during the touch.
    edit: (editing) => flushSync(() => state().set({ editing })),
    animate(next) {
      running = next;
      redraw();
    },
  };

  const tools = createTools(surface);
  const pipeline = listenPointers({ ctx: surface, el: overlayCanvas, tools, input });
  let tool = pipeline.current();

  /* --------------------------------------------------------------- changes */

  const unsubscribe = editor.subscribe((s, old) => {
    if (
      s.base !== old.base || s.camera !== old.camera || s.viewLang !== old.viewLang || s.theme !== old.theme || s.settings !== old.settings ||
      s.viewport !== old.viewport || s.files !== old.files || s.editing !== old.editing
    ) repaint();
    redraw();
    // The text that is being written was deleted, here or by somebody else.
    if (s.editing && s.base !== old.base && !getEl(s, s.editing.id)) return s.set({ editing: null });
    const now = pipeline.current();
    if (now === tool) return;
    const was = tool;
    tool = now;
    pipeline.toolChanged(was);
  });

  const unfollow = followed(editor).subscribe(redraw);

  const resize = new ResizeObserver(([entry]) => {
    const { width: w, height: h } = entry.contentRect;
    const { viewport } = state();
    if (!w || !h || (w === viewport.w && h === viewport.h)) return;
    state().set({ viewport: { w, h } });
    // The browser is about to paint: waiting for the next frame would show a stretched board.
    cancelAnimationFrame(frame);
    paint(performance.now());
  });
  resize.observe(root);

  let live = true;
  const fontsCame = () => {
    if (!live) return;
    repaint();
    redraw();
  };
  // What the board is written with comes first, and then what might be written next.
  void loadFonts(rareFontsIn(Object.values(state().base))).then(fontsCame).then(() => loadFonts()).then(fontsCame);
  const onResolution = () => {
    repaint();
    redraw();
  };
  window.addEventListener('resize', onResolution);
  schedule();

  return () => {
    live = false;
    unsubscribe();
    unfollow();
    resize.disconnect();
    window.removeEventListener('resize', onResolution);
    pipeline.stop();
    cancelAnimationFrame(frame);
  };
}
