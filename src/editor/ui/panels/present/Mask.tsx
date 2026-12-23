'use client';

import { useEditor } from '@/editor/context';
import { cx } from '@/components';
import { cameraOfSlide, restsOn, type Slide } from './slides';
import s from './Present.module.css';

/** The outline of a frame wavers a little outside its box. */
const WOBBLE = 7;

/**
 * Covers what lies next to the slide on the board. It is gone at once when the
 * camera starts to move and comes back after landing.
 */
export function Mask({ slide }: { slide: Slide }) {
  const [camera, viewport] = useEditor((st) => [st.camera, st.viewport] as const);
  const { box } = slide;
  const by = WOBBLE * camera.z;
  return (
    <div
      className={cx(s.mask, restsOn(camera, cameraOfSlide(slide, viewport)) && s.settled)}
      style={{
        left: (box.x - camera.x) * camera.z - by,
        top: (box.y - camera.y) * camera.z - by,
        width: box.w * camera.z + by * 2,
        height: box.h * camera.z + by * 2,
      }}
    />
  );
}
