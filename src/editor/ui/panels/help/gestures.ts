import type { Bi } from '@/engine/types';

interface Gesture {
  /** What it does, then how it is made. */
  what: Bi;
  how: Bi;
}

/** Movements that no command stands for: the pointer, fingers and the pen. */
export const GESTURES: readonly { id: string; name: Bi; items: readonly Gesture[] }[] = [
  {
    id: 'touch',
    name: { ar: 'باللمس', en: 'With your fingers' },
    items: [
      { what: { ar: 'تحريك اللوحة', en: 'Move the board' }, how: { ar: 'اسحب بإصبعين', en: 'Drag with two fingers' } },
      { what: { ar: 'التكبير والتصغير', en: 'Zoom' }, how: { ar: 'باعد بين إصبعين أو قرّبهما', en: 'Pinch or spread two fingers' } },
      { what: { ar: 'تراجع', en: 'Undo' }, how: { ar: 'انقر بإصبعين معًا', en: 'Tap with two fingers' } },
      { what: { ar: 'إعادة', en: 'Redo' }, how: { ar: 'انقر بثلاث أصابع معًا', en: 'Tap with three fingers' } },
      { what: { ar: 'قائمة العنصر', en: 'Menu of an element' }, how: { ar: 'اضغط عليه مطولًا', en: 'Press and hold it' } },
      { what: { ar: 'تعديل نص', en: 'Edit a text' }, how: { ar: 'انقر عليه نقرتين', en: 'Double-tap it' } },
    ],
  },
  {
    id: 'pen',
    name: { ar: 'بالقلم', en: 'With a pen' },
    items: [
      {
        what: { ar: 'وضع القلم', en: 'Pen mode' },
        how: { ar: 'يبدأ من أول لمسة بالقلم: القلم يرسم والإصبع يحرّك اللوحة', en: 'Starts with the first touch of the pen: the pen draws and a finger moves the board' },
      },
      {
        what: { ar: 'شكل منتظم', en: 'A clean shape' },
        how: { ar: 'ارسمه بيدك وأبقِ القلم ثابتًا لحظة قبل رفعه', en: 'Draw it by hand and hold still for a moment before lifting' },
      },
      { what: { ar: 'المسح', en: 'Erase' }, how: { ar: 'اقلب القلم إن كان في طرفه ممحاة', en: 'Turn the pen around if it has an eraser' } },
    ],
  },
  {
    id: 'mouse',
    name: { ar: 'بالفأرة', en: 'With a mouse' },
    items: [
      { what: { ar: 'تحريك اللوحة', en: 'Move the board' }, how: { ar: 'مرّر العجلة، أو اسحب مع مفتاح المسافة', en: 'Scroll, or drag while holding Space' } },
      { what: { ar: 'التكبير والتصغير', en: 'Zoom' }, how: { ar: 'مرّر العجلة مع مفتاح Ctrl', en: 'Scroll while holding Ctrl' } },
      { what: { ar: 'تعديل نص أو كتابة جديدة', en: 'Edit a text or write a new one' }, how: { ar: 'انقر نقرتين', en: 'Double-click' } },
      { what: { ar: 'ربط عنصرين', en: 'Connect two elements' }, how: { ar: 'اسحب علامة + من جانب العنصر', en: 'Drag the + at the side of an element' } },
      {
        what: { ar: 'نظرة من فوق', en: 'A look from above' },
        how: { ar: 'اضغط Z مطولًا لترى اللوحة كلها، واترك المفتاح حيث تريد أن تهبط', en: 'Hold Z to see the whole board and let go where you want to land' },
      },
    ],
  },
];
