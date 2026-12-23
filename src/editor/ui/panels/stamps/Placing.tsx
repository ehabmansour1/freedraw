'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Sketch } from '@/components';
import { useEditor, useEditorApi } from '@/editor/context';
import { boundsOf } from '@/engine/geometry';
import type { El, Pt } from '@/engine/types';
import { onBoard } from '../shared/surface';
import s from './Stamps.module.css';

interface PlacingProps {
  /** What will be placed, for the picture under the pointer. */
  els: El[];
  onPlace: (at: Pt) => void;
  onCancel: () => void;
}

/** A press that moves further than this was meant to move the board. */
const SLOP = 10;

/** Carries a stamp under the pointer until the board is clicked. Escape puts it back. */
export function Placing({ els, onPlace, onCancel }: PlacingProps) {
  const editor = useEditorApi();
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Pt | null>(null);
  const [zoom, lang] = useEditor((st) => [st.camera.z, st.viewLang] as const);
  const box = useMemo(() => boundsOf(els), [els]);
  const calls = useRef({ onPlace, onCancel });
  useEffect(() => {
    calls.current = { onPlace, onCancel };
  });

  useEffect(() => {
    const layer = root.current!;
    let press: Pt | null = null;
    const local = (e: PointerEvent): Pt => {
      const r = layer.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => setAt(onBoard(e.target) ? local(e) : null);
    const onDown = (e: PointerEvent) => {
      if (e.button || !e.isPrimary || !onBoard(e.target)) return;
      // The active tool must not start drawing under the stamp.
      e.stopPropagation();
      e.preventDefault();
      press = local(e);
    };
    const onUp = (e: PointerEvent) => {
      const from = press;
      press = null;
      if (!from || !e.isPrimary) return;
      const p = local(e);
      if (Math.hypot(p.x - from.x, p.y - from.y) > SLOP) return;
      const { camera: c } = editor.getState();
      calls.current.onPlace({ x: c.x + p.x / c.z, y: c.y + p.y / c.z });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      calls.current.onCancel();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('keydown', onKey, true);
    document.documentElement.dataset.placing = '';
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('keydown', onKey, true);
      delete document.documentElement.dataset.placing;
    };
  }, [editor]);

  return (
    <div ref={root} className={s.layer} aria-hidden="true">
      {at && box && (
        <div className={s.ghost} style={{ left: at.x, top: at.y, width: box.w * zoom }}>
          <Sketch els={els} lang={lang} padding={0} />
        </div>
      )}
    </div>
  );
}
