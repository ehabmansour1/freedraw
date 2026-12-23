import type { CommandGroup } from '@/editor/commands/types';
import type { Bi } from '@/engine/types';

/** Headings for the groups of commands, in the order the palette and the help sheet show them. */
export const GROUPS: readonly { id: CommandGroup; name: Bi }[] = [
  { id: 'tools', name: { ar: 'الأدوات', en: 'Tools' } },
  { id: 'edit', name: { ar: 'التحرير', en: 'Edit' } },
  { id: 'arrange', name: { ar: 'الترتيب', en: 'Arrange' } },
  { id: 'insert', name: { ar: 'الإدراج', en: 'Insert' } },
  { id: 'view', name: { ar: 'العرض', en: 'View' } },
  { id: 'board', name: { ar: 'اللوحة', en: 'Board' } },
  { id: 'export', name: { ar: 'التصدير', en: 'Export' } },
  { id: 'present', name: { ar: 'التقديم', en: 'Present' } },
  { id: 'help', name: { ar: 'البحث والمساعدة', en: 'Search and help' } },
];
