import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bot, BringToFront, CircleMinus,
  CircleQuestionMark, ClipboardPaste, Columns2PlusLeft, Columns2PlusRight, Copy, CopyPlus, createLucideIcon, Crosshair, Eraser, FileCode,
  FileDown, FileImage, FileText, FileUp, Focus, Frame, Group, Hand, Highlighter, History, House, ImageDown, ImagePlus, Images, Keyboard,
  Languages, LassoSelect, LayoutGrid, LayoutTemplate, Link, ListTree, Lock, Magnet, Maximize, Minus, MousePointer2, MoveHorizontal,
  MoveUpRight, PanelTop, PenLine, Play, Plus, Presentation, Printer, Ratio, Redo2, Rows2PlusBottom, Rows2PlusTop, Save, ScanSearch,
  Scissors, Search, SendToBack, Settings2, Shapes, Slash, Sparkles, SquarePen, Stamp, StickyNote, Table, Tag, TextCursorInput, Trash2,
  Underline, Undo2, Ungroup, UserPlus, Workflow, type LucideIcon,
} from 'lucide-react';
import { useEditor } from '../../context';

const line = (d: string): [string, Record<string, string>] => ['path', { d, key: d }];
/** A row or a column, and a cross beside it. */
const RowMinus = createLucideIcon('row-minus', [line('M5 3h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z'), line('m9 15 6 6'), line('m15 15-6 6')]);
const ColumnMinus = createLucideIcon('column-minus', [line('M5 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z'), line('m15 9 6 6'), line('m21 9-6 6')]);
/** A milestone, and a plus on the side where the new one comes. */
const DotPlus = createLucideIcon('dot-plus', [line('M3 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0'), line('M14 12h7'), line('M17.5 8.5v7')]);
const PlusDot = createLucideIcon('plus-dot', [line('M14 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0'), line('M3 12h7'), line('M6.5 8.5v7')]);

/** The pictures of the commands, in one place so that a menu and a toolbar never disagree. */
const ICONS: Record<string, LucideIcon> = {
  'tool-select': MousePointer2, 'tool-lasso': LassoSelect, 'tool-hand': Hand, 'tool-note': StickyNote, 'tool-frame': Frame,
  'tool-eraser': Eraser, 'tool-laser': Crosshair, 'pen-pen': PenLine, 'pen-marker': Highlighter, 'line-flow': MoveUpRight, 'line-plain': Slash,
  undo: Undo2, redo: Redo2, cut: Scissors, copy: Copy, paste: ClipboardPaste, duplicate: CopyPlus, delete: Trash2,
  'edit-text': TextCursorInput, link: Link, badge: Tag, underline: Underline,
  'row-above': Rows2PlusTop, 'row-below': Rows2PlusBottom, 'row-delete': RowMinus,
  'column-before': Columns2PlusLeft, 'column-after': Columns2PlusRight, 'column-delete': ColumnMinus, 'table-header': PanelTop,
  'milestone-before': PlusDot, 'milestone-after': DotPlus, 'milestone-earlier': ArrowLeft, 'milestone-later': ArrowRight, 'milestone-delete': CircleMinus,
  'order-front': BringToFront, 'order-forward': ArrowUp, 'order-backward': ArrowDown, 'order-back': SendToBack,
  'align-start': AlignStartVertical, 'align-center': AlignCenterVertical, 'align-end': AlignEndVertical,
  'align-top': AlignStartHorizontal, 'align-middle': AlignCenterHorizontal, 'align-bottom': AlignEndHorizontal,
  'distribute-x': AlignHorizontalSpaceBetween, 'distribute-y': AlignVerticalSpaceBetween, tidy: LayoutGrid,
  group: Group, ungroup: Ungroup, 'wrap-frame': Frame, lock: Lock,
  image: ImagePlus, table: Table, stamps: Stamp, templates: LayoutTemplate, diagram: Workflow, insert: Shapes,
  'fit-all': Maximize, 'fit-width': MoveHorizontal, 'fit-selection': ScanSearch, 'zoom-in': Plus, 'zoom-out': Minus, 'zoom-100': Ratio,
  snap: Magnet, zen: Focus,
  'board-language': Languages, rename: SquarePen, save: Save, share: UserPlus, history: History, 'duplicate-board': CopyPlus,
  'new-board': Plus, 'connect-ai': Bot, home: House, settings: Settings2, 'interface-language': Languages,
  export: FileDown, 'copy-image': Images, 'export-png': FileImage, 'export-svg': ImageDown, 'export-pdf': FileText, 'export-html': FileCode,
  'export-file': FileDown, 'open-file': FileUp, print: Printer,
  present: Presentation, outline: ListTree, replay: Play, palette: Sparkles, search: Search, help: CircleQuestionMark, shortcuts: Keyboard,
};

/** Icons that point along the line of reading, and so turn round in Arabic. */
const TURNS = new Set(['undo', 'redo']);

/** Icons that show a side of the board. Its start is on the right while it is shown in Arabic, whatever the language of the interface. */
const SIDED = new Set([
  'align-start', 'align-end', 'column-before', 'column-after', 'milestone-before', 'milestone-after', 'milestone-earlier', 'milestone-later',
]);

function SidedIcon({ icon: Icon }: { icon: LucideIcon }) {
  const mirrored = useEditor((st) => st.viewLang === 'ar');
  return <Icon aria-hidden="true" style={mirrored ? { scale: '-1 1' } : undefined} />;
}

export function CommandIcon({ id }: { id: string }) {
  const Icon = ICONS[id];
  if (!Icon) return null;
  return SIDED.has(id) ? <SidedIcon icon={Icon} /> : <Icon aria-hidden="true" data-turns={TURNS.has(id) || undefined} />;
}

/** False for commands without a picture of their own, such as the kinds of paper. */
export const hasIcon = (id: string) => id in ICONS;
