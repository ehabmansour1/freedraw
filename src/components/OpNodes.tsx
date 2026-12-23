import type { CSSProperties } from 'react';
import { haloWidth } from '@/engine/render/paint';
import type { FileData, Op } from '@/engine/types';
import { cx } from './cx';
import s from './Sketch.module.css';

interface OpNodesProps {
  ops: Op[];
  /** Makes the ids of clip paths unique in the page. */
  uid: string;
  files?: Record<string, FileData>;
  /** Draws the strokes in, starting after so many milliseconds. */
  delay?: number;
}

/** In SVG "start" is the right-hand end of right-to-left text. */
const svgAnchor = (anchor: 'left' | 'center' | 'right', dir: 'rtl' | 'ltr') =>
  anchor === 'center' ? 'middle' : (anchor === 'left') === (dir === 'ltr') ? 'start' : 'end';

/** The drawing primitives of the engine as SVG elements. */
export function OpNodes({ ops, uid, files, delay }: OpNodesProps) {
  const start = (extra: number): CSSProperties | undefined =>
    delay === undefined ? undefined : ({ '--delay': `${Math.round(delay + extra)}ms` } as CSSProperties);

  return ops.map((op, i) => {
    if (op.t === 'text') {
      return (
        <text
          key={i}
          x={op.x}
          y={op.y}
          direction={op.dir}
          textAnchor={svgAnchor(op.anchor, op.dir)}
          fontFamily={op.font}
          fontSize={op.size}
          fontWeight={op.weight}
          fill={op.fill}
          stroke={op.halo}
          strokeWidth={op.halo && haloWidth(op.size)}
          className={cx(s.text, delay !== undefined && s.fade)}
          style={start(380)}
        >
          {op.s}
        </text>
      );
    }
    if (op.t === 'image') {
      const file = files?.[op.fileId];
      return file && <image key={i} href={file.dataUrl} x={op.x} y={op.y} width={op.w} height={op.h} preserveAspectRatio="none" />;
    }
    // Every subpath is a stroke of its own; a dash pattern runs along each of them at once.
    const strokes = op.d.split('M').length - 1;
    const drawn = delay !== undefined && op.stroke && !op.dash;
    const clip = op.clip && `${uid}-${i}`;
    const path = (
      <path
        key={i}
        d={op.d}
        fill={op.fill ?? 'none'}
        stroke={op.stroke}
        strokeWidth={op.sw}
        strokeDasharray={op.dash?.join(' ')}
        strokeLinecap={op.cap}
        strokeLinejoin="round"
        opacity={op.alpha}
        clipPath={clip && `url(#${clip})`}
        pathLength={drawn ? 1 : undefined}
        className={cx(op.blend === 'multiply' && s.multiply, drawn ? s.draw : delay !== undefined && s.fade)}
        style={drawn ? ({ ...start(op.clip ? 240 : 0), '--reach': Math.max(0, 1 - 2.5 / strokes) } as CSSProperties) : start(200)}
      />
    );
    if (!clip) return path;
    return (
      <g key={i}>
        <clipPath id={clip}>
          <path d={op.clip} />
        </clipPath>
        {path}
      </g>
    );
  });
}


