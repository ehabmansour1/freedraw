import { loadFonts } from '@/engine/text';
import { sceneToSvg } from '@/engine/svg';
import { toScene, type Editor } from '../../store';

/** Prints the whole board on one page, always on white paper and without the interface. */

let sheet: HTMLElement | null = null;

const style = (landscape: boolean) => `
[data-print] { display: none }
@page { size: ${landscape ? 'landscape' : 'portrait'}; margin: 8mm }
@media print {
  /* A dark colour scheme would also paint the margins of the page. */
  :root { color-scheme: light !important }
  html, body { min-height: 0 !important; background: #fff !important; overflow: visible !important }
  body > :not([data-print]) { display: none !important }
  [data-print] { display: block }
  /* A hair less than the page, or rounding adds an empty second one. */
  [data-print] svg { display: block; width: 100%; height: 99vh }
}`;

async function prepare(editor: Editor) {
  const s = editor.getState();
  const text = await sceneToSvg(toScene(s), { lang: s.viewLang, theme: 'light' });
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  const css = document.createElement('style');
  css.textContent = style(Number(svg.getAttribute('width')) >= Number(svg.getAttribute('height')));
  clear();
  sheet = document.createElement('div');
  sheet.dataset.print = '';
  sheet.append(css, document.importNode(svg, true));
  document.body.append(sheet);
}

function clear() {
  sheet?.remove();
  sheet = null;
}

export async function printBoard(editor: Editor) {
  await loadFonts();
  await prepare(editor);
  window.print();
}

/**
 * Makes the browser's own print command do the same. The picture is ready in
 * time because sceneToSvg only waits for anything when it embeds fonts.
 */
export function watchPrint(editor: Editor): () => void {
  const before = () => void (sheet ?? prepare(editor));
  window.addEventListener('beforeprint', before);
  window.addEventListener('afterprint', clear);
  return () => {
    window.removeEventListener('beforeprint', before);
    window.removeEventListener('afterprint', clear);
    clear();
  };
}
