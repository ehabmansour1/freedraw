'use client';

import { useId, useRef, type CSSProperties } from 'react';
import { useGesture, type Gesture } from './use-gesture';
import s from './Slider.module.css';

export interface SliderProps extends Gesture {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Text of the value, like 80%. */
  format?: (value: number) => string;
  disabled?: boolean;
}

/** The low end is at the reading start: on the right in Arabic. */
export function Slider({ label, value, min, max, step = 1, onChange, format = String, disabled, onStart, onEnd }: SliderProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useGesture(input, { onStart, onEnd });
  const share = max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) : 0;
  const text = format(value);

  return (
    <div className={s.slider}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id} className={s.value}>
        <bdi>{text}</bdi>
      </output>
      <input
        ref={input}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        className={s.range}
        style={{ '--share': share } as CSSProperties}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </div>
  );
}
