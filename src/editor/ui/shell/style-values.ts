import { INK, LINE_KIND, STATUS } from '@/engine/theme';
import type { El, ElType, FillStyle } from '@/engine/types';
import type { Brush, EditorState, Tool } from '../../store';

/** Reads what the style panel shows from the selection, or from the brush for new elements. */

export type Prop =
  | 'status' | 'stroke' | 'fill' | 'fillStyle' | 'strokeWidth' | 'strokeStyle' | 'roughness' | 'opacity'
  | 'font' | 'fontSize' | 'align' | 'lineKind' | 'routing' | 'startHead' | 'endHead' | 'penMode' | 'penWidth';

const LOOK: Prop[] = ['stroke', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity'];
const PAINT: Prop[] = ['fill', 'fillStyle'];
const WORDS: Prop[] = ['font', 'fontSize', 'align'];

/** What means something for each type of element. */
const PROPS: Record<ElType, Prop[]> = {
  shape: ['status', ...LOOK, ...PAINT, ...WORDS],
  note: ['status', ...LOOK, ...PAINT, ...WORDS],
  text: ['stroke', 'opacity', ...WORDS],
  pen: ['stroke', 'opacity', 'penMode', 'penWidth'],
  line: [...LOOK, 'fontSize', 'lineKind', 'routing', 'startHead', 'endHead'],
  frame: [...LOOK, ...PAINT],
  image: ['opacity'],
  legend: ['roughness', 'opacity'],
  timeline: ['roughness', 'opacity'],
  table: [...LOOK, ...PAINT, 'font', 'fontSize'],
};

export const applies = (prop: Prop, type: ElType) => PROPS[type].includes(prop);

/** These would only add noise to a mixed selection. */
const ALONE = new Set<Prop>(['lineKind', 'routing', 'startHead', 'endHead', 'penMode', 'penWidth']);

/** Tools whose next element takes its look from the brush. */
const TOOL_TYPE: Partial<Record<Tool, ElType>> = { shape: 'shape', note: 'note', text: 'text', pen: 'pen', line: 'line' };

type Value = string | number | null;

export interface StyleValues {
  /** The panel is about new elements, not about a selection. */
  brush: boolean;
  /** Types it is about, without the locked elements. Empty: nothing here can be styled. */
  types: ReadonlySet<ElType>;
  has(prop: Prop): boolean;
  /** The common value, or undefined when the elements differ. */
  get<T extends Value>(prop: Prop): T | undefined;
}

export interface Look {
  fill: string;
  fillStyle: FillStyle;
  /** Missing where the element keeps the colour of its own line. */
  stroke?: string;
}

/** What the status of a box or note puts on the board over its own colours, or null without a status. */
export function painted(el: El): Look | null {
  if ((el.type !== 'shape' && el.type !== 'note') || !el.status) return null;
  const { fill, stroke } = STATUS[el.status];
  if (el.type === 'note') return { fill, stroke, fillStyle: 'solid' };
  if (el.status === 'plain') return { fill, fillStyle: 'none' };
  return { fill, fillStyle: el.fillStyle === 'none' ? 'hachure' : el.fillStyle, ...(el.status === 'blocked' && { stroke }) };
}

function valueIn(el: El, prop: Prop): Value {
  switch (prop) {
    case 'fill':
    case 'fillStyle':
      return painted(el)?.[prop] ?? el[prop];
    case 'penWidth':
      return el.strokeWidth;
    case 'penMode':
      return el.type === 'pen' ? el.mode : null;
    case 'lineKind':
      return el.type === 'line' ? el.kind : null;
    case 'stroke':
      // Ink on a line stands for the colour of its kind.
      return el.type === 'line' && el.stroke === INK ? LINE_KIND[el.kind].stroke : (painted(el)?.stroke ?? el.stroke);
    default:
      return (el as unknown as Partial<Record<Prop, Value>>)[prop] ?? null;
  }
}

/** A note drawn without a fill is yellow paper: makeEl() gives it this. */
const NOTE = { fill: '#ffec99', fillStyle: 'solid' } as const;

function brushValue(b: Brush, type: ElType, prop: Prop): Value {
  if (prop === 'status') return null;
  if (type === 'note' && b.fillStyle === 'none' && (prop === 'fill' || prop === 'fillStyle')) return NOTE[prop];
  if (prop === 'stroke' && type === 'pen') return b.penColor;
  if (prop === 'stroke' && type === 'line' && b.stroke === INK) return LINE_KIND[b.lineKind].stroke;
  return b[prop];
}

/** null: there is nothing to style, so no panel. */
export function styleValues(s: Pick<EditorState, 'tool' | 'brush'>, list: El[]): StyleValues | null {
  if (!list.length) {
    const type = TOOL_TYPE[s.tool];
    if (!type) return null;
    const props = new Set<Prop>(PROPS[type].filter((p) => p !== 'status'));
    return {
      brush: true,
      types: new Set([type]),
      has: (prop) => props.has(prop),
      get: <T extends Value>(prop: Prop): T | undefined => brushValue(s.brush, type, prop) as T,
    };
  }
  const free = list.filter((el) => !el.locked);
  const types = new Set(free.map((el) => el.type));
  const owners = (prop: Prop) => free.filter((el) => applies(prop, el.type));
  return {
    brush: false,
    types,
    has: (prop) => (ALONE.has(prop) && types.size > 1 ? false : owners(prop).length > 0),
    get<T extends Value>(prop: Prop) {
      const [first, ...rest] = owners(prop).map((el) => valueIn(el, prop));
      return rest.every((v) => v === first) ? (first as T) : undefined;
    },
  };
}
