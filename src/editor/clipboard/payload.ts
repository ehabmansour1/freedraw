import { nameOf, textsOf } from '../ui/panels/shared/texts';
import type { Lang, Scene } from '@/engine/types';
import { els, type EditorState } from '../store';
import { movingSet } from '../actions/units';

/**
 * Our own format on the clipboard. The same drawing travels three ways: as a
 * custom type, inside HTML for browsers that keep only the common types, and
 * as plain words for every other program.
 */

export const TYPE = 'application/x-freedraw+json';
/** The name the same type has in the asynchronous clipboard. */
export const WEB_TYPE = `web ${TYPE}`;
const MARK = 'data-freedraw';

export interface Payload {
  json: string;
  html: string;
  text: string;
}

const toBase64 = (s: string) => {
  let out = '';
  const bytes = new TextEncoder().encode(s);
  // In pieces, because a call cannot take millions of arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};
const fromBase64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The selection as a small board of its own, in the space it is seen in, or null when nothing is selected. */
function selectionScene(s: EditorState): Scene | null {
  const wanted = new Set([...s.selection, ...movingSet(s, s.selection, { locked: true })]);
  const elements = els(s).filter((el) => wanted.has(el.id));
  if (!elements.length) return null;
  const files = Object.fromEntries(elements.flatMap((el) => (el.type === 'image' && s.files[el.fileId] ? [[el.fileId, s.files[el.fileId]]] : [])));
  return { format: 'freedraw', v: 1, title: '', settings: { ...s.settings, baseLang: s.viewLang }, elements, files };
}

/** Words of the selection in reading order: one paragraph per element. */
function wordsOf(scene: Scene, lang: Lang): string[] {
  const side = lang === 'ar' ? -1 : 1;
  return [...scene.elements]
    .sort((a, b) => a.y - b.y || side * (a.x - b.x))
    .flatMap((el) => {
      if (el.type === 'table') return el.cells.map((row) => row.map((c) => (c[lang] || c.ar || c.en).replace(/\s+/g, ' ')).join('\t'));
      const bits = textsOf(el).filter((b) => b.text.trim());
      const own = bits.filter((b) => b.lang === lang || b.lang === null);
      return own.length ? [own.map((b) => b.text).join('\n')] : [nameOf(el, lang)].filter(Boolean);
    });
}

export function payloadOf(s: EditorState): Payload | null {
  const scene = selectionScene(s);
  if (!scene) return null;
  const json = JSON.stringify(scene);
  const words = wordsOf(scene, s.viewLang);
  const dir = s.viewLang === 'ar' ? 'rtl' : 'ltr';
  const body = words.map((w) => `<p>${escape(w).replaceAll('\n', '<br>')}</p>`).join('');
  return { json, html: `<meta charset="utf-8"><div dir="${dir}"><span ${MARK}="${toBase64(json)}"></span>${body}</div>`, text: words.join('\n') };
}

/** Our drawing inside pasted HTML, as JSON, or null. */
export function jsonInHtml(html: string): string | null {
  const mark = new RegExp(`${MARK}="([A-Za-z0-9+/=]+)"`).exec(html);
  if (!mark) return null;
  try {
    return fromBase64(mark[1]);
  } catch {
    return null;
  }
}
