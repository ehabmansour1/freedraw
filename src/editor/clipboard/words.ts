import { layoutText } from '@/engine/text';
import { bi } from '@/engine/theme';
import type { Lang, NoteEl, Pt, TextEl } from '@/engine/types';
import { makeEl } from '../actions/make';
import { fitted } from '../actions/sizing';
import type { Editor } from '../store';

/** Plain words from the clipboard as notes or as one text. */

/** "- ", "• ", "1. ", "٢) ", "[x] ": signs of a list, not part of its words. */
const BULLET = /^\s*(?:[-–•*·▪◦‣]\s+|\[[ xX]?\]\s+|[\d\u0660-\u0669]{1,3}\s*[.)\-،:]\s+)/;

export const listItems = (text: string) => text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(BULLET, '').trim()).filter(Boolean);

const SHORT = 90;
const MOST_NOTES = 60;

/** Several short lines. Long ones are a letter or an article and stay together. */
export const looksLikeList = (lines: string[]) => lines.length > 1 && lines.length <= MOST_NOTES && lines.every((l) => l.length <= SHORT);

const LINK = /^https?:\/\/\S+$/i;
const PARAGRAPH = 520;
const MAX_TEXT = 20_000;

const inLang = (s: string, lang: Lang) => ({ ...bi(), [lang]: s });

/** One text around a point. Long paragraphs wrap. An address becomes a link. */
export function textFrom(editor: Editor, source: string, at: Pt): TextEl {
  const { viewLang: lang, brush } = editor.getState();
  const words = source.replace(/\r\n?/g, '\n').replaceAll('\t', '  ').trim().slice(0, MAX_TEXT);
  const { w } = layoutText(words, { font: brush.font, size: brush.fontSize, lang });
  const el = fitted(makeEl(editor, 'text', { x: at.x, y: at.y, w: Math.min(w, PARAGRAPH), h: 1 }, {
    text: inLang(words, lang), autoWidth: w <= PARAGRAPH, link: LINK.test(words) && words.length < 2_000 && URL.canParse(words) ? words : null,
  }), lang);
  return { ...el, x: at.x - el.w / 2, y: at.y - el.h / 2 };
}

const NOTE = { w: 190, h: 110, gap: 24, columns: 5 };

/** One note per row: the first cell is its title, the others its text. Laid out in reading order around a point. */
export function notesFrom(editor: Editor, rows: string[][], at: Pt): NoteEl[] {
  const { viewLang: lang, topZ } = editor.getState();
  const list = rows.slice(0, MOST_NOTES);
  const keys = list.length === 1 ? topZ() : topZ(list.length);
  const notes = list.map((row, i) =>
    fitted(makeEl(editor, 'note', { x: 0, y: 0, w: NOTE.w, h: NOTE.h }, {
      title: inLang(row[0], lang), body: inLang(row.slice(1).filter(Boolean).join('\n'), lang), z: keys[i],
    }), lang),
  );
  const columns = Math.min(NOTE.columns, Math.ceil(Math.sqrt(notes.length * 1.3)));
  const width = columns * (NOTE.w + NOTE.gap) - NOTE.gap;
  const lines = Array.from({ length: Math.ceil(notes.length / columns) }, (_, r) => notes.slice(r * columns, (r + 1) * columns));
  const heights = lines.map((l) => Math.max(...l.map((n) => n.h)));
  let y = at.y - (heights.reduce((a, b) => a + b, 0) + NOTE.gap * (lines.length - 1)) / 2;
  return lines.flatMap((line, r) => {
    const top = y;
    y += heights[r] + NOTE.gap;
    return line.map((note, c) => {
      const from = c * (NOTE.w + NOTE.gap);
      return { ...note, x: at.x - width / 2 + (lang === 'ar' ? width - from - NOTE.w : from), y: top };
    });
  });
}
