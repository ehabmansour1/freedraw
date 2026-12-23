'use client';

import { MoveDiagonal2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useI18n } from '@/i18n';
import s from './Present.module.css';

interface Circle {
  x: number;
  y: number;
  r: number;
}

const LEAST = 40;
const STEP = 24;

/** Dims the slide except for a circle that can be moved and resized. */
export function Spotlight({ width, height }: { width: number; height: number }) {
  const { t } = useI18n();
  const layer = useRef<HTMLDivElement>(null);
  const [circle, setCircle] = useState<Circle>({ x: width / 2, y: height / 2, r: Math.min(width, height) * 0.24 });
  const grab = useRef<{ kind: 'move' | 'size'; dx: number; dy: number } | null>(null);

  const resize = (r: number) => setCircle((c) => ({ ...c, r: Math.max(LEAST, Math.min(Math.hypot(width, height) / 2, r)) }));

  useEffect(() => {
    const el = layer.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const by = Math.exp(-e.deltaY * 0.0015);
      setCircle((c) => ({ ...c, r: Math.max(LEAST, Math.min(Math.hypot(el.clientWidth, el.clientHeight) / 2, c.r * by)) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pointOf = (e: PointerEvent) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.button) return;
    layer.current!.setPointerCapture(e.pointerId);
    const p = pointOf(e);
    const handle = (e.target as Element).closest('[data-handle]');
    const inside = Math.hypot(p.x - circle.x, p.y - circle.y) < circle.r;
    grab.current = { kind: handle ? 'size' : 'move', dx: inside ? circle.x - p.x : 0, dy: inside ? circle.y - p.y : 0 };
    // Pressing the dark part brings the light there.
    if (!handle && !inside) setCircle((c) => ({ ...c, ...p }));
  };
  const onPointerMove = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const p = pointOf(e);
    if (g.kind === 'size') resize(Math.hypot(p.x - circle.x, p.y - circle.y));
    else setCircle((c) => ({ ...c, x: p.x + g.dx, y: p.y + g.dy }));
  };
  const onPointerEnd = () => {
    grab.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const ways: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    const way = ways[e.key];
    if (way) setCircle((c) => ({ ...c, x: c.x + way[0], y: c.y + way[1] }));
    else if (e.key === '+' || e.key === '=') resize(circle.r + STEP);
    else if (e.key === '-') resize(circle.r - STEP);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // On the diagonal, where the hand does not cover what the light is on.
  const at = circle.r * Math.SQRT1_2;
  return (
    <div ref={layer} className={s.dark} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      <div
        className={s.light}
        role="application"
        tabIndex={0}
        aria-label={t('بقعة الضوء: الأسهم للتحريك، و+ و- لتغيير الحجم', 'Spotlight: arrow keys to move, + and - to resize')}
        style={{ left: circle.x - circle.r, top: circle.y - circle.r, width: circle.r * 2, height: circle.r * 2 }}
        onKeyDown={onKeyDown}
      />
      <span data-handle="" className={s.size} style={{ left: circle.x + at, top: circle.y + at }}>
        <MoveDiagonal2 aria-hidden="true" />
      </span>
    </div>
  );
}
