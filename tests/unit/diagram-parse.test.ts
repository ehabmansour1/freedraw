import { describe, expect, it } from 'vitest';
import { parseDiagram } from '@/diagram';
import type { Diagram } from '@/diagram';

/** Arrows as "from > to", with the kind and label when there is something to say. */
function arrows({ diagram }: { diagram: Diagram }): string[] {
  const name = (id: string) => {
    const { title } = diagram.nodes.find((n) => n.id === id)!;
    return title.ar || title.en;
  };
  return diagram.edges.map((e) => `${name(e.from)} > ${name(e.to)}${e.kind === 'flow' ? '' : ` (${e.kind})`}${e.label.ar || e.label.en ? `: ${e.label.ar || e.label.en}` : ''}`);
}

const clean = (text: string) => {
  const parsed = parseDiagram(text);
  expect(parsed.errors).toEqual([]);
  return parsed;
};

describe('arrows', () => {
  it('reads a chain in Arabic and in English', () => {
    expect(arrows(clean('الطلب -> الاعتماد -> الشراء'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الشراء']);
    expect(arrows(clean('Request -> Approval -> Purchase'))).toEqual(['Request > Approval', 'Approval > Purchase']);
  });

  it.each(['->', '-->', '--->', '=>', '==>', '—>', '–>', 'ـ>'])('takes %s as an arrow onwards', (sign) => {
    expect(arrows(clean(`الطلب ${sign} الاعتماد`))).toEqual(['الطلب > الاعتماد']);
    expect(arrows(clean(`Request ${sign} Approval`))).toEqual(['Request > Approval']);
  });

  it.each(['<-', '<--'])('takes %s as an arrow from the second step', (sign) => {
    expect(arrows(clean(`الطلب ${sign} الاعتماد`))).toEqual(['الاعتماد > الطلب']);
  });

  it('follows drawn arrows the way they look in each language', () => {
    expect(arrows(clean('الطلب ← الاعتماد ⟵ الشراء'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الشراء']);
    expect(arrows(clean('الطلب → الاعتماد'))).toEqual(['الاعتماد > الطلب']);
    expect(arrows(clean('Request → Approval'))).toEqual(['Request > Approval']);
    expect(arrows(clean('Request ← Approval'))).toEqual(['Approval > Request']);
  });

  it('works without spaces and joins words', () => {
    expect(arrows(clean('أ->ب->ج'))).toEqual(['أ > ب', 'ب > ج']);
    expect(arrows(clean('الطلب ثم الاعتماد ثمّ الشراء'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الشراء']);
    expect(arrows(clean('Request then Approval'))).toEqual(['Request > Approval']);
  });

  it('takes "then" for a word where it cannot be an arrow', () => {
    const steps = clean('Open the shop\nCheck stock, then order more\nClose the till');
    expect(steps.diagram.nodes.map((n) => n.title.en)).toEqual(['Open the shop', 'Check stock, then order more', 'Close the till']);
    expect(clean('افتح المحل\nراجع المخزون ثم اطلب\nأغلق').diagram.nodes).toHaveLength(3);
    expect(arrows(clean('Request -> Approval : if complete then forward'))).toEqual(['Request > Approval: if complete then forward']);
    const ideas = clean('Trip\n  Pack then leave\n    Bags\n  Book');
    expect(ideas.diagram.nodes.some((n) => n.title.en === 'Pack then leave')).toBe(true);
  });

  it('takes "then" for an arrow where it can only be one', () => {
    expect(arrows(clean('A then B\nB then C'))).toEqual(['A > B', 'B > C']);
    expect(arrows(clean('A then B\nC -> D'))).toEqual(['A > B', 'C > D']);
    expect(arrows(clean('Request\nthen Approval\nthen Payment'))).toEqual(['Request > Approval', 'Approval > Payment']);
  });

  it('does not take an arrow in the title for one between steps', () => {
    expect(arrows(clean('# Order → Cash\nRequest\nApproval\nPayment'))).toEqual(['Request > Approval', 'Approval > Payment']);
  });

  it('says which line has too much text, instead of cutting it', () => {
    const { errors } = parseDiagram(`Start -> ${'long '.repeat(80)}`);
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe(1);
  });

  it('leaves the same letters inside words and comparisons alone', () => {
    const { diagram } = clean('ثمن الشراء -> اثمان أخرى\nهل المبلغ <= 500؟ -> authenticate');
    expect(diagram.nodes.map((n) => n.title.ar || n.title.en)).toEqual(['ثمن الشراء', 'اثمان أخرى', 'هل المبلغ <= 500؟', 'authenticate']);
  });

  it('puts words on the arrow, and keeps times whole', () => {
    expect(arrows(clean('الطلب -> الاعتماد : بعد المراجعة'))).toEqual(['الطلب > الاعتماد: بعد المراجعة']);
    expect(arrows(clean('الطلب -> الاعتماد: بعد المراجعة -> الشراء'))).toEqual(['الطلب > الاعتماد: بعد المراجعة', 'الاعتماد > الشراء']);
    expect(arrows(clean('اجتماع 10:30 -> غداء 13:00'))).toEqual(['اجتماع 10:30 > غداء 13:00']);
  });

  it('knows arrows that go back', () => {
    expect(arrows(clean('الطلب -> الاعتماد\nالطلب <~ الاعتماد : ناقص'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الطلب (return): ناقص']);
    expect(arrows(clean('A -> B\nB ~> A'))).toEqual(['A > B', 'B > A (return)']);
    expect(arrows(clean('الطلب -> الاعتماد\nالاعتماد إرجاع الطلب'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الطلب (return)']);
    expect(arrows(clean('Request -> Approval\nApproval returns to Request : a paper is missing'))).toEqual(['Request > Approval', 'Approval > Request (return): a paper is missing']);
    expect(arrows(clean('الطلب -> الاعتماد\nالاعتماد -> الطلب : إرجاع للتعديل'))[1]).toBe('الاعتماد > الطلب (return): إرجاع للتعديل');
  });

  it('does not split a step that only contains the word', () => {
    expect(clean('طلب إرجاع البضاعة -> فحصها').diagram.nodes[0].title.ar).toBe('طلب إرجاع البضاعة');
    expect(clean('الاستلام\nطلب إرجاع البضاعة\nفحصها').diagram.nodes).toHaveLength(3);
  });

  it('continues the line above and merges repeated arrows', () => {
    expect(arrows(clean('الطلب -> الاعتماد\n-> الشراء\nثم الاستلام'))).toEqual(['الطلب > الاعتماد', 'الاعتماد > الشراء', 'الشراء > الاستلام']);
    expect(arrows(clean('A -> B : one\nA -> B : two'))).toEqual(['A > B: one / two']);
  });

  it('reads arrows in both directions and lines without a head', () => {
    expect(clean('A <-> B').diagram.edges[0]).toMatchObject({ kind: 'flow', both: true });
    expect(clean('A -- B').diagram.edges[0]).toMatchObject({ kind: 'plain' });
    expect(clean('A -.-> B').diagram.edges[0]).toMatchObject({ kind: 'flow', dashed: true });
  });
});

describe('steps', () => {
  it('knows a step again despite marks, hamzas and case', () => {
    expect(clean('الإدارة -> مراجعةُ الطلب\nالادارة -> مراجعه الطلب').diagram.nodes).toHaveLength(2);
    expect(clean('Send request -> Review\nsend  Request -> Close').diagram.nodes).toHaveLength(3);
  });

  it('turns questions into diamonds, wherever the question mark was written', () => {
    const { diagram } = clean('المراجعة -> هل اكتمل\nهل اكتمل؟ -> الاعتماد');
    expect(diagram.nodes.map((n) => n.shape)).toEqual(['rect', 'diamond', 'rect']);
  });

  it('gives every way out of a question its answer', () => {
    const text = 'الطلب -> هل اكتمل؟\n  نعم -> الاعتماد\n  لا -> تعديل الطلب';
    expect(arrows(clean(text)).slice(1)).toEqual(['هل اكتمل؟ > الاعتماد: نعم', 'هل اكتمل؟ > تعديل الطلب: لا']);
    expect(arrows(clean('Is it done?\nyes: Close\nno: Try again'))).toEqual(['Is it done? > Close: yes', 'Is it done? > Try again: no']);
    expect(arrows(clean('هل اكتمل؟ -> نعم -> الاعتماد'))).toEqual(['هل اكتمل؟ > الاعتماد: نعم']);
  });

  it('takes answers in both languages at once, and knows each of them again in one', () => {
    const { diagram, errors } = parseDiagram('هل يكتمل؟ | Complete?\n  نعم | Yes -> شراء\n  لا | No: إرجاع\nهل يكفي؟\n  yes -> دفع\n  لا ~> شراء');
    expect(errors).toEqual([]);
    const named = new Map(diagram.nodes.map((n) => [n.id, n.title.ar]));
    expect(diagram.edges.map((e) => [named.get(e.from), e.label.ar || e.label.en, named.get(e.to), e.kind])).toEqual([
      ['هل يكتمل؟', 'نعم', 'شراء', 'flow'], ['هل يكتمل؟', 'لا', 'إرجاع', 'flow'], ['هل يكفي؟', 'yes', 'دفع', 'flow'], ['هل يكفي؟', 'لا', 'شراء', 'return'],
    ]);
    expect(diagram.edges[0].label).toEqual({ ar: 'نعم', en: 'Yes' });
  });

  it('keeps answers with their question when questions are nested', () => {
    const nested = 'هل الجو جيد؟\n  نعم -> هل الجميع هنا؟\n    نعم -> ننطلق\n    لا -> ننتظر\n  لا -> نؤجل';
    expect(arrows(clean(nested))).toEqual([
      'هل الجو جيد؟ > هل الجميع هنا؟: نعم', 'هل الجميع هنا؟ > ننطلق: نعم', 'هل الجميع هنا؟ > ننتظر: لا', 'هل الجو جيد؟ > نؤجل: لا',
    ]);
    const flat = 'A?\nyes -> B?\nno -> C';
    expect(arrows(clean(flat))).toEqual(['A? > B?: yes', 'A? > C: no']);
  });

  it.each([
    ['منجز', 'done'], ['مُنجَز', 'done'], ['قيد العمل', 'progress'], ['جاهز', 'ready'], ['بانتظار', 'blocked'], ['بانتظار ردّ', 'blocked'], ['done', 'done'], ['In progress', 'progress'], ['waiting', 'blocked'],
  ])('reads the status [%s]', (word, status) => {
    const { diagram } = clean(`الشراء [${word}] -> الاستلام`);
    expect(diagram.nodes[0]).toMatchObject({ title: { ar: 'الشراء', en: '' }, status });
  });

  it('keeps both languages in either order and finds the step by either name', () => {
    const { diagram } = clean('الطلب | Request -> Approval | الاعتماد : بعد المراجعة | after review\nRequest -> الشراء');
    expect(diagram.nodes.map((n) => n.title)).toEqual([{ ar: 'الطلب', en: 'Request' }, { ar: 'الاعتماد', en: 'Approval' }, { ar: 'الشراء', en: '' }]);
    expect(diagram.edges[0].label).toEqual({ ar: 'بعد المراجعة', en: 'after review' });
  });

  it('follows the order of the lines when there are no arrows', () => {
    expect(arrows(clean('1. الفكرة\n2. المسودة\n3. النشر'))).toEqual(['الفكرة > المسودة', 'المسودة > النشر']);
    expect(clean('الطلب').diagram).toMatchObject({ kind: 'flow', nodes: [{ title: { ar: 'الطلب' } }], edges: [] });
  });
});

describe('titles, lanes and mind maps', () => {
  it('reads the title and skips comments', () => {
    const { diagram } = clean('# مسار الشراء | How we buy\n// ملاحظة\n%% note\nأ -> ب');
    expect(diagram.title).toEqual({ ar: 'مسار الشراء', en: 'How we buy' });
    expect(diagram.nodes).toHaveLength(2);
  });

  it('puts indented steps into the lane above them', () => {
    const { diagram } = clean('المشتريات:\n  طلب العروض -> أمر الشراء\nالمالية:\n  السداد\nأمر الشراء -> السداد\nالإغلاق');
    expect(diagram.lanes.map((l) => l.title.ar)).toEqual(['المشتريات', 'المالية']);
    const lane = Object.fromEntries(diagram.nodes.map((n) => [n.title.ar, n.lane]));
    expect(lane).toEqual({ 'طلب العروض': 'lane-1', 'أمر الشراء': 'lane-1', السداد: 'lane-2', الإغلاق: null });
  });

  it('lets a step belong to the lane that describes it, not to the one that points at it', () => {
    const { diagram } = clean('الموظف:\n  تقديم الطلب -> مراجعة المدير\nالمدير:\n  مراجعة المدير -> الاعتماد');
    expect(diagram.nodes.map((n) => n.lane)).toEqual(['lane-1', 'lane-2', 'lane-2']);
  });

  it('accepts lanes without indenting, up to an empty line', () => {
    const { diagram } = clean('Design:\nDraw -> Test\nBuild:\nCode -> Ship\n\nTest -> Code\nCelebrate');
    expect(diagram.nodes.map((n) => [n.title.en, n.lane])).toEqual([['Draw', 'lane-1'], ['Test', 'lane-1'], ['Code', 'lane-2'], ['Ship', 'lane-2'], ['Celebrate', null]]);
  });

  it('draws an indented list as a mind map', () => {
    const { diagram } = clean('رحلة\n  المكان\n    البحر\n    الجبل\n  الموعد');
    expect(diagram.kind).toBe('mindmap');
    expect(arrows({ diagram })).toEqual(['رحلة > المكان (plain)', 'المكان > البحر (plain)', 'المكان > الجبل (plain)', 'رحلة > الموعد (plain)']);
    expect(clean('Trip\n\t- Place\n\t\t* Sea\n\t\t* Sea').diagram.nodes).toHaveLength(4);
  });

  it('uses the title as the middle when a list has several beginnings', () => {
    const { diagram } = clean('# رحلة\nالمكان\n  البحر\nالموعد');
    expect(diagram.nodes[0]).toMatchObject({ title: { ar: 'رحلة' }, shape: 'ellipse' });
    expect(diagram.edges).toHaveLength(3);
  });
});

describe('errors', () => {
  const errors = (text: string) => parseDiagram(text).errors;

  it('names the line and explains itself in both languages', () => {
    const found = errors('الطلب -> الاعتماد\n\nالاعتماد ->');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(3);
    expect(found[0].message.ar).toMatch(/السهم/);
    expect(found[0].message.en).toMatch(/arrow/);
  });

  it('draws what it understood', () => {
    const parsed = parseDiagram('-> وحيد\nأ -> -> ب\nنعم -> ج\nد [مؤجل] -> هـ');
    expect(parsed.errors.map((e) => e.line)).toEqual([1, 2, 3, 4]);
    expect(arrows(parsed)).toEqual(['د > هـ']);
  });

  it('says that a lane is empty and that one title is enough', () => {
    expect(errors('أ -> ب\nالمشتريات:').map((e) => e.line)).toEqual([2]);
    expect(errors('# عنوان\n# آخر\nأ -> ب').map((e) => e.line)).toEqual([2]);
  });

  it('stops at a size nobody can read', () => {
    const parsed = parseDiagram(Array.from({ length: 900 }, (_, i) => `خطوة ${i} -> خطوة ${i + 1}`).join('\n'));
    expect(parsed.diagram.nodes).toHaveLength(300);
    expect(parsed.errors).toHaveLength(1);
  });

  it('never throws, whatever is typed', () => {
    for (const text of ['', ' ', '->', ':', '#', '|', '[ ]', '؟', '-> ->', 'أ ->|', '<~', '  :\n ->', 'graph', 'graph TD', 'graph TD\n[', 'A[', '\u202E->\u202C', 'نعم', 'yes:', 'أ : ', '[منجز]']) {
      expect(() => parseDiagram(text), JSON.stringify(text)).not.toThrow();
    }
  });
});

describe('Mermaid', () => {
  it('reads shapes, labels and chains', () => {
    const parsed = clean('flowchart TD\n  A[Open the app] --> B{Signed in?}\n  B -->|yes| C([Show boards])\n  B -- no --> D(Sign in)\n  D -.-> E[(Data)]\n  C ==> F((End))\n  C --- E');
    expect(parsed.diagram.direction).toBe('down');
    expect(parsed.diagram.nodes.map((n) => [n.title.en, n.shape])).toEqual([
      ['Open the app', 'rect'], ['Signed in?', 'diamond'], ['Show boards', 'round'], ['Sign in', 'round'], ['Data', 'cylinder'], ['End', 'ellipse'],
    ]);
    expect(arrows(parsed)).toEqual([
      'Open the app > Signed in?', 'Signed in? > Show boards: yes', 'Signed in? > Sign in: no', 'Sign in > Data', 'Show boards > End', 'Show boards > Data (plain)',
    ]);
    expect(parsed.diagram.edges[3].dashed).toBe(true);
  });

  it.each(['LR', 'RL'])('lays %s out along the reading direction', (dir) => {
    expect(clean(`graph ${dir};\nA-->B;B-->C;`).diagram).toMatchObject({ direction: 'side', nodes: { length: 3 }, edges: { length: 2 } });
  });

  it('reads groups, & and quoted text, and leaves styling out', () => {
    const { diagram } = clean([
      '```mermaid', 'graph TB', '%% comment', 'classDef big font-size:20px', 'subgraph one [المتصفح | Browser]', 'a["نص (بأقواس) | Text; with #quot;marks#quot;"] --> b', 'end',
      'a & b --> c:::big & d', 'style a fill:#f00', '```',
    ].join('\n'));
    expect(diagram.lanes).toEqual([{ id: 'lane-1', title: { ar: 'المتصفح', en: 'Browser' } }]);
    expect(diagram.nodes[0].title).toEqual({ ar: 'نص (بأقواس)', en: 'Text; with "marks"' });
    expect(diagram.nodes.map((n) => n.lane)).toEqual(['lane-1', 'lane-1', null, null]);
    expect(diagram.edges).toHaveLength(5);
  });

  it('says what it cannot read, with the line', () => {
    expect(parseDiagram('sequenceDiagram\nA->>B: hi').errors).toMatchObject([{ line: 1 }]);
    expect(parseDiagram('graph TD\nA --> B\nB ??? C').errors).toMatchObject([{ line: 3 }]);
    expect(parseDiagram('graph TD\nsubgraph s\nA-->B\nend\nC --> s').errors).toMatchObject([{ line: 5 }]);
  });

  it('does not take ordinary words for Mermaid', () => {
    expect(arrows(clean('graph -> chart'))).toEqual(['graph > chart']);
    expect(arrows(clean('timeline -> launch'))).toEqual(['timeline > launch']);
  });
});
