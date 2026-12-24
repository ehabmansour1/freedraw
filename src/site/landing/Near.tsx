'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** scrollMargin counts inside a row that scrolls sideways as well. Not in the DOM types yet; browsers without it only look a little less far ahead. */
interface Watch extends IntersectionObserverInit {
  scrollMargin?: string;
}

/**
 * Holds the place of a drawing and mounts it when the reader gets close, so
 * that its code is not loaded before the first words are on the screen.
 */
export function Near({ className, margin = 500, children }: { className: string; /** How far ahead, in pixels. */ margin?: number; children: ReactNode }) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ahead = `${margin}px`;
    const area: Watch = { rootMargin: ahead, scrollMargin: ahead };
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setNear(true);
      watch.disconnect();
    }, area);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [margin]);
  return (
    <div ref={box} className={className}>
      {near && children}
    </div>
  );
}
