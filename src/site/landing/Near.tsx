'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Holds the place of a drawing and mounts it when the reader gets close, so
 * that its code is not loaded before the first words are on the screen.
 */
export function Near({ className, children }: { className: string; children: ReactNode }) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setNear(true);
        watch.disconnect();
      },
      { rootMargin: '500px' },
    );
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className={className}>
      {near && children}
    </div>
  );
}
