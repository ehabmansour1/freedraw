import { useEffect, useState } from 'react';

export interface Countdown {
  /** Milliseconds left; 0 when the time is up. */
  left: number;
  running: boolean;
}

export interface Timer {
  now: Countdown | null;
  start(minutes: number): void;
  toggle(): void;
  stop(): void;
}

interface Clock {
  /** Time at which it ends, while it runs. */
  end: number | null;
  left: number;
}

/** Countdown that keeps the right time also when the browser slows a hidden page down. */
export function useTimer(): Timer {
  const [clock, setClock] = useState<Clock | null>(null);
  const end = clock?.end ?? null;

  useEffect(() => {
    if (end === null) return;
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      setClock({ end: left ? end : null, left });
    };
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [end]);

  return {
    now: clock && { left: clock.left, running: clock.end !== null },
    start: (minutes) => setClock({ end: Date.now() + minutes * 60_000, left: minutes * 60_000 }),
    toggle: () => setClock((c) => c && (c.end === null ? { end: Date.now() + c.left, left: c.left } : { end: null, left: Math.max(0, c.end - Date.now()) })),
    stop: () => setClock(null),
  };
}

/** 4:05. The last started second still counts, so a minute begins with 1:00. */
export function clockText(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
