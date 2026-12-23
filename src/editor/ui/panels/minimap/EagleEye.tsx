'use client';

import { useEffect, useRef, useState } from 'react';
import { topModal } from '@/components/modals';
import { contentBox } from '@/editor/actions';
import { readKey } from '@/editor/commands/shortcuts';
import { useEditorApi } from '@/editor/context';
import { usePanels } from '@/editor/panels';
import type { Camera, Pt } from '@/engine/types';
import { useI18n } from '@/i18n';
import { cameraFor, glide } from '../shared/camera';
import s from './EagleEye.module.css';

interface Eagle {
  /** Where we came from, and the view of the whole board. */
  from: Camera;
  over: Camera;
  /** Zoom after landing. */
  land: number;
  /** Middle of the landing place, in screen pixels. */
  at: Pt;
}

const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable=false])';
/** Smaller movements while the key goes down are not a choice of a new place. */
const STILL = 6;

/**
 * Hold Z to see the whole board from above, point at a place, let go to land
 * there. A short press without moving, or Escape, returns to where one was.
 */
export function EagleEye() {
  const { t } = useI18n();
  const editor = useEditorApi();
  const root = useRef<HTMLDivElement>(null);
  const [eagle, setEagle] = useState<Eagle | null>(null);

  useEffect(() => {
    let now: Eagle | null = null;
    let key = '';
    let moved = false;
    let origin: Pt | null = null;
    const update = (next: Eagle | null) => {
      now = next;
      setEagle(next);
    };

    const rise = () => {
      const { camera, viewport } = editor.getState();
      const box = contentBox(editor);
      if (!box) return;
      const over = cameraFor(box, viewport, { inset: 48, maxZoom: 1 });
      // Already far away: land close enough to read.
      const land = camera.z > over.z * 1.4 ? camera.z : Math.min(2, Math.max(1, over.z * 2.5));
      const middle = { x: camera.x + viewport.w / 2 / camera.z, y: camera.y + viewport.h / 2 / camera.z };
      moved = false;
      origin = null;
      update({ from: camera, over, land, at: { x: (middle.x - over.x) * over.z, y: (middle.y - over.y) * over.z } });
      glide(editor, over, { ms: 220 });
    };
    const fly = (there: boolean) => {
      if (!now) return;
      const { from, over, land, at } = now;
      const { viewport } = editor.getState();
      const world = { x: over.x + at.x / over.z, y: over.y + at.y / over.z };
      const to = there && moved ? { x: world.x - viewport.w / 2 / land, y: world.y - viewport.h / 2 / land, z: land } : from;
      update(null);
      glide(editor, to, { ms: 260 });
    };

    /** Capturing: nothing else may react to keys while we are up here. */
    const onAnyKey = (e: KeyboardEvent) => {
      if (!now) return;
      e.stopPropagation();
      e.preventDefault();
      if (e.key === 'Escape') fly(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.defaultPrevented || topModal()) return;
      const { mode, editing } = editor.getState();
      if (mode === 'present' || editing || usePanels.getState().open === 'replay') return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(`${TYPING}, dialog, [role=dialog], [role=menu]`)) return;
      const pressed = readKey(e, false);
      if (pressed?.code !== 'KeyZ' || pressed.mod || pressed.alt || pressed.shift) return;
      key = e.code;
      rise();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (now && e.code === key) fly(true);
    };
    const onMove = (e: globalThis.PointerEvent) => {
      if (!now || !root.current) return;
      origin ??= { x: e.clientX, y: e.clientY };
      if (!moved && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < STILL) return;
      moved = true;
      const r = root.current.getBoundingClientRect();
      update({ ...now, at: { x: e.clientX - r.left, y: e.clientY - r.top } });
    };
    const onBlur = () => fly(false);

    window.addEventListener('keydown', onAnyKey, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onAnyKey, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('blur', onBlur);
    };
  }, [editor]);

  if (!eagle) return null;
  const { viewport } = editor.getState();
  const k = eagle.over.z / eagle.land;
  const size = { width: viewport.w * k, height: viewport.h * k };
  return (
    <div ref={root} className={s.sky} role="status">
      <div className={s.land} style={{ ...size, left: eagle.at.x - size.width / 2, top: eagle.at.y - size.height / 2 }} />
      <p className={s.hint}>{t('حرّك المؤشر ثم اترك المفتاح لتنتقل إلى المكان', 'Move the pointer, then let go of the key to land')}</p>
    </div>
  );
}
