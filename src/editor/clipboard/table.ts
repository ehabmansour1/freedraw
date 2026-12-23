import { layoutText } from '@/engine/text';
import { bi } from '@/engine/theme';
import type { Lang, TableEl } from '@/engine/types';

/** Cells copied from Excel, Google Sheets, a web page or a text file. Only words and structure are read. */

const MAX_COLS = 40;
const MAX_ROWS = 300;
const CELL_TEXT = 2_000;
const SIZE = 18;
const COLUMN = { least: 72, most: 280, pad: 26 };
const ROW = 40;

const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim().slice(0, CELL_TEXT);

/** Text of a cell. Line breaks inside it stay; those of the source code do not. */
function cellText(cell: Element): string {
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll('style, script').forEach((n) => n.remove());
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
    if (node.nodeName === 'BR') return '\n';
    const inner = Array.from(node.childNodes, walk).join('');
    return /^(P|DIV|LI)$/.test(node.nodeName) && node.nextSibling ? `${inner}\n` : inner;
  };
  return clean(walk(copy));
}

/** Drops empty rows and columns at the edges and makes every row equally long. */
function trimmed(rows: string[][]): string[][] | null {
  const full = rows.filter((r) => r.some(Boolean)).slice(0, MAX_ROWS);
  const width = Math.min(MAX_COLS, Math.max(0, ...full.map((r) => r.findLastIndex(Boolean) + 1)));
  if (!full.length || !width) return null;
  const first = Math.min(...full.map((r) => r.findIndex(Boolean)).filter((i) => i >= 0));
  return full.map((r) => Array.from({ length: width - first }, (_, i) => r[first + i] ?? ''));
}

const lengthOf = (node: Node) => (node.textContent ?? '').replace(/\s+/g, '').length;

/** The first table of pasted HTML. Merged cells keep their text in the first of them. */
export function tableFromHtml(html: string): string[][] | null {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const table = page.querySelector('table');
  // An article that happens to contain a table is still an article.
  if (!table || lengthOf(table) < lengthOf(page.body) * 0.6) return null;
  const rows: string[][] = [];
  const at = (r: number) => (rows[r] ??= []);
  Array.from(table.rows).slice(0, MAX_ROWS).forEach((tr, r) => {
    let c = 0;
    for (const cell of Array.from(tr.cells)) {
      while (at(r)[c] !== undefined) c++;
      for (let i = 0; i < Math.min(cell.rowSpan || 1, MAX_ROWS - r); i++) {
        for (let j = 0; j < Math.min(cell.colSpan, MAX_COLS); j++) at(r + i)[c + j] = i || j ? '' : cellText(cell);
      }
      c += cell.colSpan;
    }
  });
  return trimmed(Array.from(rows, (r) => Array.from(r ?? [], (v) => v ?? '')));
}

/** Cells separated by tabs, the way spreadsheets write plain text. Quoted cells may hold line breaks. */
export function tableFromText(text: string): string[][] | null {
  if (!text.includes('\t')) return null;
  const rows: string[][] = [[]];
  const cell = /(?:"((?:[^"]|"")*)"(?=[\t\n]|$)|([^\t\n]*))(\t|\n|$)/gy;
  const source = text.replace(/\r\n?/g, '\n');
  while (cell.lastIndex < source.length) {
    const m = cell.exec(source);
    if (!m) break;
    rows[rows.length - 1].push(clean(m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]));
    if (m[3] === '\n') rows.push([]);
  }
  const out = trimmed(rows);
  return out && out[0].length > 1 ? out : null;
}

const isNumber = (s: string) => /\d/.test(s) && /^[\d\u0660-\u0669.,\u066B\u066C\s%+\-−()$€£/:]+$/.test(s);

/** A first row without numbers, over rows of the same width, reads as a heading. */
const hasHeader = (rows: string[][]) => rows.length > 1 && rows[0].every((c) => c && !isNumber(c));

type Cells = Pick<TableEl, 'cells' | 'cols' | 'rows' | 'header' | 'w' | 'h' | 'fontSize'>;

/** Fields of a table element, with columns as wide as their words ask for. */
export function tableFields(rows: string[][], lang: Lang, font: TableEl['font']): Cells {
  const cols = rows[0].map((_, c) => {
    const widest = Math.max(...rows.map((r) => layoutText(r[c], { font, size: SIZE, lang, role: 'body' }).w));
    return Math.round(Math.min(COLUMN.most, Math.max(COLUMN.least, widest * 1.08 + COLUMN.pad)));
  });
  const heights = rows.map(() => ROW);
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  return {
    cells: rows.map((r) => r.map((c) => ({ ...bi(), [lang]: c }))), cols, rows: heights, header: hasHeader(rows), w: sum(cols), h: sum(heights), fontSize: SIZE,
  };
}
