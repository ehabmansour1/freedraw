import { INK, LINE_KIND } from '@/engine/theme';
import type { LineKind, PenMode, ShapeKind } from '@/engine/types';
import type { Brush, Editor, EditorState, Tool } from '../store';
import type { Command, Shortcut } from './types';

/** Every tool, and every shape, line and pen as a command of its own. */

interface ToolCommand {
  id: string;
  ar: string;
  en: string;
  tool: Tool;
  key?: string | Shortcut;
  keywords?: string;
  /** Set together with the tool, and what tells two commands of one tool apart. */
  brush?: Partial<Brush> | ((editor: Editor) => Partial<Brush>);
  on?: (s: EditorState) => boolean;
}

function toolCommand({ id, ar, en, tool, key, keywords, brush, on }: ToolCommand): Command {
  return {
    id,
    group: 'tools',
    title: { ar, en },
    keywords,
    shortcuts: key ? [typeof key === 'string' ? { code: `Key${key}` } : key] : undefined,
    checked: (editor) => {
      const s = editor.getState();
      return s.tool === tool && (on?.(s) ?? true);
    },
    run(editor) {
      const s = editor.getState();
      if (brush) s.setBrush(typeof brush === 'function' ? brush(editor) : brush);
      // The choice to keep a tool stays when another one is taken.
      s.setTool(tool, { lock: s.toolLocked });
    },
  };
}

export const SHAPES: { kind: ShapeKind; ar: string; en: string; key?: string; keywords?: string }[] = [
  { kind: 'rect', ar: 'مستطيل', en: 'Rectangle', key: 'R', keywords: 'مربع صندوق خطوة box square' },
  { kind: 'round', ar: 'مستطيل مدوّر', en: 'Rounded rectangle', keywords: 'زر بداية نهاية button start end' },
  { kind: 'ellipse', ar: 'دائرة', en: 'Ellipse', key: 'O', keywords: 'بيضاوي circle oval' },
  { kind: 'diamond', ar: 'معيّن', en: 'Diamond', key: 'D', keywords: 'قرار سؤال شرط decision' },
  { kind: 'triangle', ar: 'مثلث', en: 'Triangle' },
  { kind: 'parallelogram', ar: 'متوازي أضلاع', en: 'Parallelogram', keywords: 'مدخلات مخرجات input output' },
  { kind: 'hexagon', ar: 'سداسي', en: 'Hexagon', keywords: 'مسدس' },
  { kind: 'cylinder', ar: 'أسطوانة', en: 'Cylinder', keywords: 'قاعدة بيانات تخزين database storage' },
  { kind: 'document', ar: 'مستند', en: 'Document', keywords: 'ورقة ملف paper file' },
  { kind: 'cloud', ar: 'سحابة', en: 'Cloud', keywords: 'فكرة إنترنت' },
  { kind: 'star', ar: 'نجمة', en: 'Star' },
  { kind: 'heart', ar: 'قلب', en: 'Heart' },
  { kind: 'speech', ar: 'فقاعة كلام', en: 'Speech bubble', keywords: 'حوار تعليق comment chat' },
];

export const LINES: { kind: LineKind; ar: string; en: string; key?: string; keywords?: string }[] = [
  { kind: 'flow', ar: 'سهم', en: 'Arrow', key: 'A', keywords: 'تسلسل اتجاه flow' },
  { kind: 'return', ar: 'سهم إرجاع', en: 'Return arrow', keywords: 'ملاحظات أحمر متقطع notes red dashed' },
  { kind: 'resubmit', ar: 'سهم إعادة إرسال', en: 'Resubmit arrow', keywords: 'أخضر متقطع green dashed' },
  { kind: 'sync', ar: 'سهم تزامن', en: 'Two-way arrow', keywords: 'أزرق اتجاهين sync blue both' },
  { kind: 'plain', ar: 'خط', en: 'Line', key: 'L', keywords: 'وصل connector' },
];

export const PENS: { mode: PenMode; ar: string; en: string; key: string; keywords?: string }[] = [
  { mode: 'pen', ar: 'قلم', en: 'Pen', key: 'P', keywords: 'رسم حر كتابة draw write ink' },
  { mode: 'marker', ar: 'قلم تظليل', en: 'Highlighter', key: 'M', keywords: 'تمييز فسفوري marker' },
  { mode: 'reed', ar: 'قلم الخط', en: 'Reed pen', key: 'Q', keywords: 'خط عربي قصبة قصب calligraphy' },
];

/** The brush for a kind of line: its arrow heads come with it, and the coloured kinds bring their colour. */
export const lineBrush = (kind: LineKind): Partial<Brush> => ({
  lineKind: kind,
  startHead: LINE_KIND[kind].start,
  endHead: LINE_KIND[kind].end,
  ...(LINE_KIND[kind].stroke !== INK && { stroke: INK }),
});

/** Highlighter ink. The pens use the ordinary stroke colours. */
export const MARKERS = ['#ffe066', '#8ce99a', '#74c0fc', '#faa2c1', '#ffc078', '#b197fc'];

type Ink = Pick<Brush, 'penColor' | 'penWidth'>;
const inks = new WeakMap<Editor, Record<PenMode, Ink>>();

/** Every pen keeps its own ink, as in a pencil case: picking up the highlighter does not turn the pen yellow. */
export function penBrush(editor: Editor, mode: PenMode): Partial<Brush> {
  const { penMode, penColor, penWidth } = editor.getState().brush;
  const own = inks.get(editor) ?? {
    pen: { penColor: INK, penWidth: 4 },
    marker: { penColor: MARKERS[0], penWidth: 4 },
    reed: { penColor: INK, penWidth: 4 },
  };
  const now = { ...own, [penMode]: { penColor, penWidth } };
  inks.set(editor, now);
  return { penMode: mode, ...now[mode] };
}

export const TOOL_COMMANDS: Command[] = [
  toolCommand({ id: 'tool-select', ar: 'تحديد', en: 'Select', tool: 'select', key: 'V', keywords: 'مؤشر سهم pointer cursor' }),
  toolCommand({ id: 'tool-lasso', ar: 'تحديد حُر', en: 'Lasso', tool: 'lasso', key: { code: 'KeyV', shift: true }, keywords: 'حبل select' }),
  toolCommand({ id: 'tool-hand', ar: 'تحريك اللوحة', en: 'Hand', tool: 'hand', key: 'H', keywords: 'يد سحب pan move' }),
  ...SHAPES.map(({ kind, ...c }) =>
    toolCommand({ ...c, id: `shape-${kind}`, tool: 'shape', brush: { shape: kind }, on: (s) => s.brush.shape === kind }),
  ),
  ...LINES.map(({ kind, ...c }) =>
    toolCommand({ ...c, id: `line-${kind}`, tool: 'line', brush: lineBrush(kind), on: (s) => s.brush.lineKind === kind }),
  ),
  ...PENS.map(({ mode, ...c }) =>
    toolCommand({ ...c, id: `pen-${mode}`, tool: 'pen', brush: (editor) => penBrush(editor, mode), on: (s) => s.brush.penMode === mode }),
  ),
  toolCommand({ id: 'tool-text', ar: 'نص', en: 'Text', tool: 'text', key: 'T', keywords: 'كتابة عنوان write heading' }),
  toolCommand({ id: 'tool-note', ar: 'ملاحظة', en: 'Note', tool: 'note', key: 'N', keywords: 'لاصقة ورقة sticky' }),
  toolCommand({ id: 'tool-frame', ar: 'إطار', en: 'Frame', tool: 'frame', key: 'F', keywords: 'مسار شريحة صفحة lane slide page' }),
  toolCommand({ id: 'tool-eraser', ar: 'ممحاة', en: 'Eraser', tool: 'eraser', key: 'E', keywords: 'مسح delete rubber' }),
  toolCommand({ id: 'tool-laser', ar: 'مؤشر ليزر', en: 'Laser pointer', tool: 'laser', key: 'K', keywords: 'شرح إشارة present point' }),
  {
    id: 'tool-lock',
    group: 'tools',
    title: { ar: 'إبقاء الأداة بعد الرسم', en: 'Keep the tool after drawing' },
    keywords: 'تثبيت lock repeat',
    checked: (editor) => editor.getState().toolLocked,
    run: (editor) => keepTool(editor, !editor.getState().toolLocked),
  },
];

/** The tool stays active after an element is drawn, instead of going back to selecting. */
export const keepTool = (editor: Editor, on: boolean) => editor.getState().set({ toolLocked: on });
