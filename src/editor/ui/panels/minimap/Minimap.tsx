'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { IconButton, Island } from '@/components';
import { contentBox } from '@/editor/actions';
import { useEditor, useEditorApi } from '@/editor/context';
import { els, getEl, type Editor } from '@/editor/store';
import { paintScene } from '@/engine/canvas';
import { boxContains } from '@/engine/geometry';
import { fontsArrived, loadFonts } from '@/engine/text';
import type { Box, Pt } from '@/engine/types';
import { useI18n } from '@/i18n';
import { viewBox } from '../shared/camera';
import { boardImages } from '../shared/images';
import { mapCamera, placeMap, toMap, toWorld, type Placement } from './map';
import { useMinimap } from './state';
import s from './Minimap.module.css';

const SIZE = { w: 208, h: 132 };
/**
 * The picture of the board is painted once the drawing has come to rest. That
 * goes through every element, which must not hold up somebody who drags or
 * types. The frame on it follows every movement.
 */
const REST = 300;

const inkOf = (el: Element) => getComputedStyle(el).getPropertyValue('--accent');

interface Picture {
  canvas: HTMLCanvasElement;
  /** World box the picture shows. */
  box: Box;
}

function paintPicture(editor: Editor, dpr: number, canvas: HTMLCanvasElement): Picture | null {
  const st = editor.getState();
  const box = contentBox(editor);
  const ctx = box && canvas.getContext('2d');
  if (!box || !ctx) return null;
  canvas.width = SIZE.w * dpr;
  canvas.height = SIZE.h * dpr;
  const camera = mapCamera(box, SIZE);
  paintScene(ctx, {
    els: els(st), camera, viewport: SIZE, dpr, paper: null, images: boardImages(editor).cache,
    rctx: { lang: st.viewLang, theme: st.theme, statusNames: st.settings.statusNames, resolve: (id) => getEl(st, id), all: () => els(st) },
  });
  return { canvas, box: viewBox(camera, SIZE) };
}

function Map() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const ref = useRef<HTMLCanvasElement>(null);
  const placed = useRef<Placement | null>(null);
  /** Held still during a drag, or the map would slide away under the pointer. */
  const grab = useRef<{ offset: Pt; placement: Placement } | null>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sheet = document.createElement('canvas');
    canvas.width = SIZE.w * dpr;
    canvas.height = SIZE.h * dpr;
    let picture: Picture | null = null;
    let frame = 0;
    let timer = 0;

    const draw = () => {
      frame = 0;
      const { camera, viewport } = editor.getState();
      const view = viewBox(camera, viewport);
      const at = grab.current?.placement ?? placeMap(picture?.box ?? view, view, SIZE);
      placed.current = at;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SIZE.w, SIZE.h);
      if (picture) {
        const to = toMap(at, picture.box);
        ctx.drawImage(picture.canvas, to.x, to.y, to.w, to.h);
      }
      const seen = toMap(at, view);
      const color = inkOf(canvas);
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(seen.x, seen.y, seen.w, seen.h);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(seen.x, seen.y, seen.w, seen.h);
    };
    const redraw = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const paint = () => {
      picture = paintPicture(editor, dpr, sheet);
      redraw();
    };
    const repaint = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(paint, picture ? REST : 0);
    };

    repaint();
    if (!fontsArrived()) void loadFonts().then(repaint);
    const offImages = boardImages(editor).onLoad(repaint);
    const offStore = editor.subscribe((now, before) => {
      // Pictures of a shared board often arrive after the elements that show them.
      if (now.base !== before.base || now.files !== before.files || now.viewLang !== before.viewLang || now.theme !== before.theme || now.settings !== before.settings) repaint();
      if (now.camera !== before.camera || now.viewport !== before.viewport) redraw();
    });
    return () => {
      offImages();
      offStore();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [editor]);

  const pointOf = (e: PointerEvent, placement: Placement) => {
    const r = e.currentTarget.getBoundingClientRect();
    return toWorld(placement, { x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const centreOn = (p: Pt) => {
    const { camera, viewport, setCamera } = editor.getState();
    setCamera({ ...camera, x: p.x - viewport.w / camera.z / 2, y: p.y - viewport.h / camera.z / 2 });
  };

  const onPointerDown = (e: PointerEvent) => {
    const placement = placed.current;
    if (!placement || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointOf(e, placement);
    const { camera, viewport } = editor.getState();
    const view = viewBox(camera, viewport);
    // Pressing the frame picks it up where it was touched; pressing beside it brings it there.
    const inside = boxContains(view, p);
    const offset = inside ? { x: p.x - view.x - view.w / 2, y: p.y - view.y - view.h / 2 } : { x: 0, y: 0 };
    grab.current = { offset, placement };
    if (!inside) centreOn(p);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!grab.current) return;
    const { offset, placement } = grab.current;
    const p = pointOf(e, placement);
    centreOn({ x: p.x - offset.x, y: p.y - offset.y });
  };
  const onPointerEnd = () => {
    grab.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const ways: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const way = ways[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    const { camera, viewport } = editor.getState();
    const view = viewBox(camera, viewport);
    centreOn({ x: view.x + view.w * (0.5 + way[0] * 0.2), y: view.y + view.h * (0.5 + way[1] * 0.2) });
  };

  return (
    <canvas
      ref={ref}
      className={s.map}
      style={{ width: SIZE.w, height: SIZE.h }}
      role="application"
      aria-label={t('خريطة اللوحة، حرّكها بالأسهم', 'Map of the board, move with the arrow keys')}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
    />
  );
}

/** Small map of the whole board. The zoom island and the palette open it again. */
export function Minimap() {
  const { t } = useI18n();
  const [width, hidden] = useEditor((st) => [st.viewport.w, st.zen || !els(st).length] as const);
  const [open, setOpen] = useMinimap(width);
  if (hidden || !open) return null;
  return (
    <Island className={s.island}>
      <Map />
      <IconButton label={t('إخفاء الخريطة', 'Hide the map')} icon={<X />} side="top" className={s.close} onClick={() => setOpen(false)} />
    </Island>
  );
}
