import type { Bi } from '@/engine/types';
import { addImage } from '../actions';
import { usePanels } from '../panels';
import type { Editor } from '../store';
import { pickFile } from './files';
import type { Command, Panel } from './types';

/** Adding things that are not drawn with a tool. */

export const opensPanel = (panel: Panel) => () => usePanels.getState().show(panel);

const panelCommand = (id: string, panel: Panel, title: Bi, keywords?: string): Command => ({
  id, group: 'insert', title, keywords, run: opensPanel(panel),
});

export const IMAGES = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';

async function insertImage(editor: Editor) {
  const file = await pickFile(IMAGES);
  if (file) await addImage(editor, file);
}

export const INSERT_COMMANDS: Command[] = [
  { id: 'image', group: 'insert', title: { ar: 'صورة…', en: 'Image…' }, keywords: 'لقطة شاشة photo picture', run: insertImage },
  panelCommand('table', 'table', { ar: 'جدول…', en: 'Table…' }, 'صفوف أعمدة خلايا إكسل rows columns excel'),
  panelCommand('stamps', 'stamps', { ar: 'أختام…', en: 'Stamps…' }, 'أيقونات رموز أحسنت icons stickers'),
  panelCommand('templates', 'templates', { ar: 'القوالب…', en: 'Templates…' }, 'نموذج جاهز خريطة ready example'),
  panelCommand('diagram', 'diagram', { ar: 'مخطط من نص…', en: 'Diagram from text…' }, 'تدفق خطوات mermaid flowchart'),
  panelCommand('insert', 'insert', { ar: 'إدراج…', en: 'Insert…' }, 'خط زمني مفتاح رموز timeline legend'),
];
