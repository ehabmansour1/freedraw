import s from './Cursor.module.css';

/** How far a name reaches to the right of its pointer. */
export const reach = (name: string) => 35 + name.length * 9;

/** The pointer of somebody else on the board, with a name. */
export function Cursor({ name, color, className, at }: { name: string; color: string; className?: string; at?: [x: number, y: number] }) {
  const width = reach(name) - 13;
  return (
    <g className={className} style={at && { transform: `translate(${at[0]}px, ${at[1]}px)` }}>
      <path d="M0 0 L5.4 17.5 L9 10.2 L16.6 7.6 Z" fill={color} stroke="var(--paper)" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="13" y="15" width={width} height="23" rx="6" fill={color} />
      <text x={13 + width / 2} y="31.5" textAnchor="middle" className={s.who}>
        {name}
      </text>
    </g>
  );
}
