import { fitted } from '@/editor/actions/sizing';
import { LINE_KIND } from '@/engine/theme';
import type { Badge, Bi, El, ElType, Lang, Style } from '@/engine/types';
import { parseLink } from '@/export/validate';
import type { Content } from './items';
import { typeName } from './outline';
import { Problem } from './problem';
import { inkOf, newWords, tintOf, writeWords, type Words } from './words';

/** Writes what an AI app says about an item into the item. */

type Field = keyof Content | 'alt';

const LOOK: Field[] = ['color', 'fill', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'link', 'locked'];
/** Everything else stays straight: arrows follow what they connect, and frames, tables and timelines cannot be turned by hand either. */
const TURNS: Field[] = [...LOOK, 'angle'];
const LETTERS: Field[] = ['font', 'fontSize'];
/** `text` is understood everywhere as the main words of an item, because that is what most apps try first. */
const TAKES: Record<ElType, Field[]> = {
  shape: [...TURNS, ...LETTERS, 'title', 'text', 'body', 'shape', 'status', 'badge', 'align'],
  note: [...TURNS, ...LETTERS, 'title', 'text', 'body', 'tag', 'status', 'align'],
  text: [...TURNS, ...LETTERS, 'text', 'title', 'align', 'underline'],
  line: [...LOOK, 'fontSize', 'label', 'text', 'kind', 'routing', 'startHead', 'endHead', 'from_side', 'to_side', 'label_at'],
  frame: [...LOOK, 'title', 'text'],
  image: [...TURNS, 'alt'],
  legend: LOOK,
  timeline: [...LOOK, 'title', 'text'],
  table: [...LOOK, ...LETTERS],
  pen: [...TURNS, 'mode'],
};

export function checkFields(given: Record<string, unknown>, el: El, others: readonly string[]) {
  const known = new Set<string>([...TAKES[el.type], ...others]);
  const wrong = Object.keys(given).filter((key) => given[key] !== undefined && !known.has(key));
  if (wrong.length) throw new Problem(`"${wrong[0]}" means nothing for an item of type ${typeName(el)}. It takes: ${[...known].join(', ')}.`);
}

export function safeLink(link: string | null): string | null {
  if (!link) return null;
  const safe = parseLink(link);
  if (!safe) throw new Problem(`"${link.slice(0, 100)}" cannot be a link. Use a web address or a mailto one.`);
  return safe;
}

function styleOf(el: El, given: Content): Partial<Style> {
  const out: Partial<Style> = {};
  if (given.color !== undefined) out.stroke = inkOf(given.color);
  if (given.fill === 'none') out.fillStyle = 'none';
  else if (given.fill !== undefined) {
    out.fill = tintOf(given.fill);
    if (el.fillStyle === 'none') out.fillStyle = el.type === 'shape' ? 'hachure' : 'solid';
  }
  if (given.fillStyle !== undefined) out.fillStyle = given.fillStyle;
  for (const key of ['strokeWidth', 'strokeStyle', 'roughness', 'opacity'] as const) {
    if (given[key] !== undefined) Object.assign(out, { [key]: given[key] });
  }
  return out;
}

const badgeOf = ({ status, text, corner }: NonNullable<Content['badge']>, old: Badge | null, lang: Lang): Badge => ({
  status: status ?? old?.status ?? 'plain',
  text: writeWords(old?.text ?? newWords(undefined, lang), text ?? {}, lang),
  pos: corner ? (corner === 'top_end' ? 'te' : 'bs') : (old?.pos ?? 'te'),
});

/** Changes that make the text need another box. */
const REFITS: Field[] = ['title', 'text', 'body', 'tag', 'label', 'badge', 'font', 'fontSize', 'shape', 'status'];

/** The item with everything that was said about it. Boxes grow with their text and keep at least `least`. */
export function withContent<T extends El>(el: T, given: Content & { alt?: Words }, lang: Lang, least?: number): T {
  const words = (old: Bi, ...said: (Words | undefined)[]) => said.reduce<Bi>((b, w) => (w === undefined ? b : writeWords(b, w, lang)), old);
  const next = { ...el, ...styleOf(el, given) } as El;
  if (given.link !== undefined) next.link = safeLink(given.link);
  if (given.angle !== undefined) next.angle = (given.angle * Math.PI) / 180;
  if (given.locked !== undefined) next.locked = given.locked;
  if ('font' in next && given.font) next.font = given.font;
  if ('fontSize' in next && given.fontSize) next.fontSize = given.fontSize;
  if ('align' in next && given.align) next.align = given.align;
  if ('status' in next && given.status !== undefined) next.status = given.status;
  switch (next.type) {
    case 'shape':
      next.title = words(next.title, given.text, given.title);
      next.body = words(next.body, given.body);
      if (given.shape) next.kind = given.shape;
      if (given.badge !== undefined) next.badge = given.badge && badgeOf(given.badge, next.badge, lang);
      break;
    case 'note':
      next.title = words(next.title, given.text, given.title);
      next.body = words(next.body, given.body);
      if (given.tag !== undefined) next.tag = given.tag;
      break;
    case 'text':
      next.text = words(next.text, given.title, given.text);
      if (given.underline !== undefined) next.underline = given.underline;
      break;
    case 'line':
      next.label = words(next.label, given.text, given.label);
      if (given.kind) {
        // The colour and the heads belong to the meaning of an arrow, unless they are said as well.
        const { start, end } = LINE_KIND[given.kind];
        Object.assign(next, { kind: given.kind, startHead: start, endHead: end, ...(!given.color && { stroke: LINE_KIND.flow.stroke }) });
      }
      if (given.routing) next.routing = given.routing;
      if (given.startHead) next.startHead = given.startHead;
      if (given.endHead) next.endHead = given.endHead;
      if (given.label_at !== undefined) next.labelAt = given.label_at;
      break;
    case 'pen':
      if (given.mode) next.mode = given.mode;
      break;
    case 'frame':
    case 'timeline':
      next.title = words(next.title, given.text, given.title);
      break;
    case 'image':
      next.alt = words(next.alt, given.alt);
      break;
    default:
      break;
  }
  const refit = least !== undefined || REFITS.some((key) => given[key as keyof Content] !== undefined);
  return (refit ? fitted(next, lang, undefined, least) : next) as T;
}
