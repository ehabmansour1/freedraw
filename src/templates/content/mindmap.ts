import type { Scene } from '@/engine/types';
import { Board, type Words } from '../kit';

type Branch = [name: Words, fill: string, stroke: string, leaves: Words[]];

/** Three branches on the side where reading starts, three on the other. */
const SIDES: [near: Branch[], far: Branch[]] = [
  [
    [['المكان', 'Place'], '#b2f2bb', '#2f9e44', [['زاوية مشمسة خلف الملعب', 'the sunny corner behind the yard'], ['قريبة من مصدر ماء', 'close to a tap'], ['ثلاثة أحواض مرتفعة', 'three raised beds']]],
    [['النباتات', 'Plants'], '#ffec99', '#f08c00', [['نعناع وريحان وزعتر', 'mint, basil and thyme'], ['طماطم صغيرة', 'cherry tomatoes'], ['ورد جوري عند المدخل', 'roses by the entrance']]],
    [['الأدوات', 'Tools'], '#ffc9c9', '#e03131', [['مرشّات خفيفة للأطفال', 'light watering cans'], ['قفازات بمقاسين', 'gloves in two sizes']]],
  ],
  [
    [['الفريق', 'Team'], '#a5d8ff', '#1971c2', [['صفّان في كل أسبوع', 'two classes a week'], ['معلّمة العلوم', 'the science teacher'], ['جدّ يعشق الزراعة', 'a grandfather who loves gardening']]],
    [['الجدول', 'Schedule'], '#d0bfff', '#6741d9', [['التجهيز في فبراير', 'set-up in February'], ['الزراعة في مارس', 'planting in March'], ['أول قطاف في مايو', 'first harvest in May']]],
    [['التعلّم', 'Learning'], '#fcc2d7', '#c2255c', [['دفتر ملاحظات لكل نبتة', 'a diary for every plant'], ['قياس النمو كل خميس', 'measuring growth on Thursdays']]],
  ],
];

const CENTER = { x: 900, y: 520 };
const LEAF = 54;

export function build(): Scene {
  const b = new Board('mindmap', ['خريطة ذهنية', 'Mind map']);
  b.heading(40, 20, ['خريطة ذهنية', 'Mind map'], ['الفكرة في الوسط، ومنها تتفرّع الأسئلة: أين؟ من؟ متى؟ وبماذا؟', 'The idea sits in the middle; the questions branch out: where, who, when, with what']);
  const root = b.shape({ x: CENTER.x - 170, y: CENTER.y - 90, w: 340, h: 180 }, ['حديقة المدرسة', 'School garden'], ['نزرع ونتعلّم معًا', 'we plant and learn together'], {
    kind: 'cloud', fill: '#b2f2bb', fillStyle: 'hachure', fontSize: 32, stroke: '#2f9e44',
  });
  SIDES.forEach((branches, side) => {
    const out = side ? 1 : -1;
    branches.forEach(([name, fill, stroke, leaves], i) => {
      const y = CENTER.y + (i - 1) * 250;
      const x = CENTER.x + out * (i === 1 ? 370 : 330);
      const node = b.shape({ x: x - 90, y: y - 34, w: 180, h: 68 }, name, undefined, { kind: 'round', fill, fillStyle: 'solid', stroke, fontSize: 27 });
      b.link(root, node, 'plain', { to: [side ? 0 : 1, 0.5], bend: i === 1 ? 0 : (i ? -1 : 1) * out * 30, stroke, strokeWidth: 3 });
      leaves.forEach((text, j) => {
        const width = 270;
        const ly = y + (j - (leaves.length - 1) / 2) * LEAF * 1.24;
        const leaf = b.shape({ x: x + out * 190 - (side ? 0 : width), y: ly - LEAF / 2, w: width, h: LEAF }, undefined, text, { kind: 'round', stroke, strokeWidth: 1.4, fontSize: 24, roughness: 0.8 });
        b.link(node, leaf, 'plain', { from: [side ? 1 : 0, 0.5], to: [side ? 0 : 1, 0.5], stroke, strokeWidth: 1.8, bend: (j - (leaves.length - 1) / 2) * out * -8 });
      });
    });
  });
  return b.scene();
}
