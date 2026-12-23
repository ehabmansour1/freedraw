import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowDown, ArrowUp, BringToFront, CircleQuestionMark,
  ClipboardPaste, Copy, CopyPlus, Crosshair, Eraser, FileCode, FileDown, FileImage, FileText, FileUp, Focus, Frame, Group, Hand,
  Highlighter, History, House, ImageDown, ImagePlus, Images, Keyboard, Languages, LassoSelect, LayoutGrid, LayoutTemplate, Link,
  ListTree, Lock, Magnet, Maximize, Minus, MousePointer2, MoveHorizontal, MoveUpRight, PenLine, Play, Plus, Presentation,
  Printer, Ratio, Redo2, Save, ScanSearch, Scissors, Search, SendToBack, Settings2, Shapes, Slash, Sparkles, SquarePen, Stamp,
  StickyNote, Table, Tag, TextCursorInput, Trash2, Undo2, Ungroup, UserPlus, Workflow, type LucideIcon,
} from 'lucide-react';

/** The pictures of the commands, in one place so that a menu and a toolbar never disagree. */
const ICONS: Record<string, LucideIcon> = {
  'tool-select': MousePointer2, 'tool-lasso': LassoSelect, 'tool-hand': Hand, 'tool-note': StickyNote, 'tool-frame': Frame,
  'tool-eraser': Eraser, 'tool-laser': Crosshair, 'pen-pen': PenLine, 'pen-marker': Highlighter, 'line-flow': MoveUpRight, 'line-plain': Slash,
  undo: Undo2, redo: Redo2, cut: Scissors, copy: Copy, paste: ClipboardPaste, duplicate: CopyPlus, delete: Trash2,
  'edit-text': TextCursorInput, link: Link, badge: Tag,
  'order-front': BringToFront, 'order-forward': ArrowUp, 'order-backward': ArrowDown, 'order-back': SendToBack,
  'align-start': AlignStartVertical, 'align-center': AlignCenterVertical, 'align-end': AlignEndVertical,
  'align-top': AlignStartHorizontal, 'align-middle': AlignCenterHorizontal, 'align-bottom': AlignEndHorizontal,
  'distribute-x': AlignHorizontalSpaceBetween, 'distribute-y': AlignVerticalSpaceBetween, tidy: LayoutGrid,
  group: Group, ungroup: Ungroup, 'wrap-frame': Frame, lock: Lock,
  image: ImagePlus, table: Table, stamps: Stamp, templates: LayoutTemplate, diagram: Workflow, insert: Shapes,
  'fit-all': Maximize, 'fit-width': MoveHorizontal, 'fit-selection': ScanSearch, 'zoom-in': Plus, 'zoom-out': Minus, 'zoom-100': Ratio,
  snap: Magnet, zen: Focus,
  'board-language': Languages, rename: SquarePen, save: Save, share: UserPlus, history: History, 'duplicate-board': CopyPlus,
  'new-board': Plus, home: House, settings: Settings2, 'interface-language': Languages,
  export: FileDown, 'copy-image': Images, 'export-png': FileImage, 'export-svg': ImageDown, 'export-pdf': FileText, 'export-html': FileCode,
  'export-file': FileDown, 'open-file': FileUp, print: Printer,
  present: Presentation, outline: ListTree, replay: Play, palette: Sparkles, search: Search, help: CircleQuestionMark, shortcuts: Keyboard,
};

/** Icons that point along the line of reading, and so turn round in Arabic. */
const TURNS = new Set(['undo', 'redo']);

export function CommandIcon({ id }: { id: string }) {
  const Icon = ICONS[id];
  return Icon ? <Icon aria-hidden="true" data-turns={TURNS.has(id) || undefined} /> : null;
}

/** False for commands without a picture of their own, such as the kinds of paper. */
export const hasIcon = (id: string) => id in ICONS;
