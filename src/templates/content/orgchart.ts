import type { El, Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

type Team = [name: Words, about: Words];
const DEPARTMENTS: [name: Words, about: Words, fill: string, stroke: string, teams: Team[]][] = [
  [['البرامج', 'Programmes'], ['مديرة البرامج', 'Head of programmes'], '#a5d8ff', '#1971c2', [
    [['نادي القراءة', 'Reading club'], ['لقاء كل أسبوعين', 'meets every two weeks']], [['ورش الأطفال', 'Children’s workshops'], ['صباح كل سبت', 'every Saturday morning']],
  ]],
  [['المجموعات', 'Collections'], ['أمين المكتبة', 'Librarian'], '#b2f2bb', '#2f9e44', [
    [['الفهرسة', 'Cataloguing'], ['كتب ودوريات', 'books and journals']], [['الترميم', 'Restoration'], ['المخطوطات القديمة', 'old manuscripts']],
  ]],
  [['خدمة الزوّار', 'Visitor service'], ['مشرفة القاعة', 'Hall supervisor'], '#ffec99', '#f08c00', [
    [['الاستقبال', 'Front desk'], ['بطاقات وإعارة', 'cards and loans']], [['القاعة الهادئة', 'Quiet hall'], ['ثمانون مقعدًا', 'eighty seats']],
  ]],
  [['الشؤون الإدارية', 'Administration'], ['المدير الإداري', 'Office manager'], '#d0bfff', '#6741d9', [
    [['المالية', 'Finance'], ['الميزانية والمشتريات', 'budget and purchasing']], [['التقنية', 'Technology'], ['النظام والأجهزة', 'systems and devices']],
  ]],
];

const PITCH = 470;
const TEAM = 208;

export function build(): Scene {
  const b = new Board('orgchart', ['الهيكل التنظيمي', 'Organisation chart']);
  b.heading(40, 10, ['الهيكل التنظيمي', 'Organisation chart'], ['مكتبة عامة: من يدير ماذا، ومن تسأل عمّا تحتاج إليه', 'A public library: who runs what, and whom to ask']);
  const middle = 40 + (PITCH * 4 - 30) / 2;
  const tree = { routing: 'elbow' as const, from: [0.5, 1] as [number, number], to: [0.5, 0] as [number, number] };
  const board = b.shape({ x: middle - 170, y: 146, w: 340, h: 102 }, ['مجلس الأمناء', 'Board of trustees'], ['يجتمع كل ثلاثة أشهر', 'meets every three months'], { kind: 'round', fontSize: 26 });
  const head = b.shape({ x: middle - 170, y: 312, w: 340, h: 104 }, ['مديرة المكتبة', 'Library director'], ['الرؤية والميزانية والشراكات', 'direction, budget and partners'], { kind: 'round', fill: '#fcc2d7', fillStyle: 'hachure', fontSize: 28 });
  const aide = b.shape({ x: middle + 300, y: 318, w: 270, h: 92 }, ['مكتب المديرة', 'Director’s office'], ['المواعيد والمراسلات', 'calendar and letters'], { kind: 'round', strokeStyle: 'dashed', fontSize: 23 });
  b.link(board, head, 'plain', tree);
  b.link(head, aide, 'plain', { routing: 'straight', strokeStyle: 'dashed' });
  DEPARTMENTS.forEach(([name, about, fill, stroke, teams], i) => {
    const x = 40 + i * PITCH;
    const lead = b.shape({ x: x + 60, y: 508, w: 320, h: 108 }, name, about, { fill, fillStyle: 'hachure', fontSize: 27 });
    b.link(head, lead as El, 'plain', tree);
    teams.forEach(([team, note], j) => {
      const el = b.shape({ x: x + j * (TEAM + 24), y: 690, w: TEAM, h: 122 }, team, note, { kind: 'round', stroke, fontSize: 23 });
      b.link(lead, el, 'plain', { ...tree, stroke });
    });
  });
  return b.scene();
}
