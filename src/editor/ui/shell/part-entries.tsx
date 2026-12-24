import { CircleDot, Columns3, Rows3, SwatchBook } from 'lucide-react';
import { STATUS, STATUS_KEYS } from '@/engine/theme';
import type { DocSettings, StatusKey } from '@/engine/types';
import { cellIn, divided, milestoneIn } from '../../commands/touched';
import type { EditorState } from '../../store';
import { lineOf } from '../panels/shared/texts';
import { FillSample } from './samples';
import type { MenuEntry } from './use-command';

/** Menu entries for the row, column or milestone under the pointer. They say which one it is. */

export const statusName = (names: DocSettings['statusNames'], key: StatusKey) => names[key] ?? STATUS[key].name;

const LONGEST = 28;
const short = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);

export function partEntries(s: EditorState): MenuEntry[] {
  const el = divided(s);
  if (!el) return [];
  if (el.type === 'table') {
    const { row, col } = cellIn(el);
    return [
      { id: 'row', ar: `الصف ${row + 1}`, en: `Row ${row + 1}`, icon: <Rows3 />, items: ['row-above', 'row-below', '-', 'row-delete'] },
      { id: 'column', ar: `العمود ${col + 1}`, en: `Column ${col + 1}`, icon: <Columns3 />, items: ['column-before', 'column-after', '-', 'column-delete'] },
      'table-header',
    ];
  }
  const at = milestoneIn(el);
  if (at < 0) return ['milestone-after'];
  const name = short(lineOf(el.items[at].title, s.viewLang));
  return [
    {
      id: 'milestone', ar: `المحطة ${name ? `«${name}»` : at + 1}`, en: `Milestone ${name ? `“${name}”` : at + 1}`, icon: <CircleDot />,
      items: ['milestone-before', 'milestone-after', '-', 'milestone-earlier', 'milestone-later', '-', 'milestone-delete'],
    },
    {
      id: 'milestone-status', ar: 'حالة المحطة', en: 'Milestone status', icon: <SwatchBook />,
      items: STATUS_KEYS.map((key) => {
        const { ar, en } = statusName(s.settings.statusNames, key);
        return { id: `milestone-${key}`, ar: ar || en, en: en || ar, icon: <FillSample status={key} /> };
      }),
    },
  ];
}
