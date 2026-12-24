import { Draft, type Look } from './draft';
import { isMermaid, parseMermaid } from './mermaid';
import type { DiagramNode, ParsedDiagram } from './types';
import { answerOf, bilingual, isAnswer, isQuestion, isTooLong, keyOf, LONGEST, readsRtl, SHORT_ANSWER, splitStatus, tidy } from './words';

/**
 * One statement per line, the same signs in Arabic and English:
 *
 *   # Title
 *   Request -> Approval : after review     arrow with a label; "then" and ثم work too
 *   Request <~ Approval                    dashed arrow back
 *   Is it complete?                        a question becomes a diamond
 *     yes -> Buy                           a way out of the question above
 *   Buy [in progress]                      status
 *   Purchasing:                            lane, its steps follow indented
 *   عربي | English                         both languages
 *
 * Lines without a single arrow are steps in their order, or a mind map when they are indented.
 * There, "then" is a word like any other: see `wordsConnect`.
 */

interface Line {
  /** 1 for the first line of the text. */
  no: number;
  indent: number;
  /** Written with a bullet or a number in front. */
  bullet: boolean;
  text: string;
}

/** Signs between two steps. Lookarounds keep "ثم" inside a longer word a part of it. */
const SIGN = new RegExp(
  [
    '(?<both><[-–—ـ=~]+>|[↔⟷⇔⟺])',
    '(?<back><~+)',
    '(?<forth>~+>)',
    '(?<dotted>-\\.+->)',
    '(?<right>[-–—ـ=]+>|[→⟶➜➔⇒⟹])',
    '(?<left><[-–—ـ]+|[←⟵⇐⟸])',
    '(?<plain>(?<=\\s)-{2,}(?=\\s))',
    '(?<word>(?<=^|\\s)(?:ثم[ًّ]?|then)(?=\\s|$))',
  ].join('|'),
  'giu',
);
/** "المالية إرجاع المشتريات", "Finance returns to Purchasing". */
const GOES_BACK = /^(.*\S)\s+(?:[إا]رجاع|يرجع|يعود|returns?|goes back)\s+(?:(?:إلى|الى|to)\s+)?(\S.*)$/iu;
const BULLET = /^(?:[-*•–]|[\d٠-٩]{1,3}[.)])\s+/;
const COMMENT = /^(?:%%|\/\/)/;

interface Sign extends Look {
  /** Points from the second step to the first. */
  reversed: boolean;
}

function readLines(text: string): Line[] {
  const clean = text.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ');
  return clean.split(/\r\n|\r|\n/).flatMap((raw, i) => {
    const body = raw.replace(/\t/g, '    ');
    const indent = body.length - body.trimStart().length;
    const trimmed = body.trim();
    const mark = BULLET.exec(trimmed)?.[0] ?? '';
    const line = trimmed.slice(mark.length).trim();
    return line && !COMMENT.test(line) ? [{ no: i + 1, indent, bullet: !!mark, text: line }] : [];
  });
}

/** Splits a line at its arrows: always one more piece than signs. `words`: "then" and ثم are arrows, too. */
function split(text: string, words: boolean): { pieces: string[]; signs: Sign[] } {
  const pieces: string[] = [];
  const signs: Sign[] = [];
  const rtl = readsRtl(text);
  let at = 0;
  for (const m of text.matchAll(SIGN)) {
    const g = m.groups!;
    // In a label it only joins two words: "Request -> Approval : if complete then forward".
    if (g.word && (!words || (pieces.length > 0 && splitLabel(text.slice(at, m.index).trim())[1]))) continue;
    pieces.push(text.slice(at, m.index).trim());
    at = m.index + m[0].length;
    if (g.both) signs.push({ kind: 'flow', both: true, reversed: false });
    else if (g.back || g.forth) signs.push({ kind: 'return', reversed: !!g.back });
    else if (g.plain) signs.push({ kind: 'plain', reversed: false });
    else {
      // "->" is mirrored together with Arabic text, but ← and → stay as they are:
      // in an Arabic line the arrow that points to the left points onwards.
      const drawn = /[←⟵⇐⟸→⟶➜➔⇒⟹]/.test(m[0]);
      signs.push({ kind: 'flow', dashed: !!g.dotted, reversed: !!g.left !== (drawn && rtl) });
    }
  }
  return { pieces: [...pieces, text.slice(at).trim()], signs };
}

/** "Approval : after review". The colon needs a space on one side, so that 10:30 stays a time. */
function splitLabel(text: string): [step: string, label: string] {
  const m = /^(.*?\S)(?:\s*[:：]\s+|\s+[:：]\s*)(.+)$/.exec(text);
  return m ? [m[1], m[2]] : [text.replace(/\s*[:：]$/, ''), ''];
}

class Reader {
  private readonly draft = new Draft();
  private last: DiagramNode | null = null;
  /** Questions in the order they came, with the answers they already have. */
  private readonly questions: { node: DiagramNode; indent: number; answers: Set<'yes' | 'no'> }[] = [];
  /** The answer line before this one: "no" belongs to the same question as the "yes" next to it. */
  private answered: { indent: number; question: Reader['questions'][number] } | null = null;
  private lane: { id: string; indent: number; loose: boolean; from: number } | null = null;

  constructor(private readonly lines: Line[], private readonly known: Set<string>, private readonly connected: { drawn: boolean; words: boolean }) {}

  private split(text: string) {
    return split(text, this.connected.words);
  }

  private title(line: Line) {
    const { diagram } = this.draft;
    if (diagram.title) this.draft.error(line.no, 'للمخطط عنوان واحد، وهذا السطر لم يُرسم', 'A diagram has one title. This line is not drawn');
    else diagram.title = bilingual(line.text.replace(/^#+/, ''));
  }

  /** Opens a lane, or finds out that the line is outside the open one. */
  private track(line: Line, i: number): boolean {
    if (/[:：]$/.test(line.text) && !isAnswer(line.text.slice(0, -1)) && !this.split(line.text).signs.length) {
      const next = this.lines[i + 1];
      // Indenting is hard on a phone: without it a lane lasts until an empty line or the next lane.
      const loose = !next || next.indent <= line.indent;
      this.lane = { id: this.draft.laneNamed(line.text.slice(0, -1)), indent: line.indent, loose, from: line.no };
      if (!next || (loose && next.no > line.no + 1)) this.draft.error(line.no, 'اكتب خطوات هذا القسم في الأسطر التالية', 'Write the steps of this lane on the next lines');
      this.last = null;
      return true;
    }
    if (this.lane) {
      const ended = this.lane.loose ? line.no > this.lane.from + 1 : line.indent <= this.lane.indent;
      if (ended) this.lane = null;
      else this.lane.from = line.no;
    }
    return false;
  }

  private step(line: Line, raw: string, own: boolean): DiagramNode | null {
    const node = this.draft.step(line.no, raw, this.lane?.id ?? null, own);
    if (node && isQuestion(splitStatus(raw).text) && !this.questions.some((q) => q.node === node)) {
      this.questions.push({ node, indent: line.indent, answers: new Set() });
    }
    return node;
  }

  private questionFor(answer: string, indent: number) {
    const key = answerOf(answer);
    const open = this.questions.filter((q) => !key || !q.answers.has(key));
    const sibling = this.answered?.indent === indent && open.includes(this.answered.question) ? this.answered.question : null;
    return sibling ?? open.findLast((q) => q.indent < indent) ?? open.at(-1) ?? null;
  }

  private statement(line: Line) {
    const text = line.text.replace(SHORT_ANSWER, '$1 -> ');
    const { pieces, signs } = this.split(text);
    if (!signs.length) {
      const back = GOES_BACK.exec(text);
      const [to, label] = splitLabel(back?.[2] ?? '');
      if (back && this.known.has(keyOf(to))) {
        const from = this.step(line, back[1], true);
        const target = this.step(line, to, false);
        if (from && target) this.draft.arrow(from, target, { kind: 'return' }, bilingual(label));
        return;
      }
    }
    let current: DiagramNode | null = null;
    let answer = '';
    for (let i = 0; i < pieces.length; i++) {
      const [raw, label] = i ? splitLabel(pieces[i]) : [pieces[i], ''];
      if (!tidy(raw)) {
        if (!i && this.last) {
          current = this.last;
          continue;
        }
        const first = !i;
        this.draft.error(line.no, first ? 'اكتب الخطوة التي يبدأ منها السهم' : 'اكتب الخطوة التي يصل إليها السهم', first ? 'Write the step the arrow starts from' : 'Write the step the arrow points to');
        return;
      }
      const said = answerOf(raw);
      if (said && i < signs.length) {
        const question = i ? this.questions.find((q) => q.node === current) : this.questionFor(raw, line.indent);
        if (question) {
          current = question.node;
          answer = raw;
          question.answers.add(said);
          if (!i) this.answered = { indent: line.indent, question };
          continue;
        }
        if (!i) {
          this.draft.error(line.no, `اكتب قبل «${tidy(raw)}» سؤالًا ينتهي بعلامة استفهام`, `Write a question that ends in ? before “${tidy(raw)}”`);
          return;
        }
      }
      const node = this.step(line, raw, !i);
      if (!node) return;
      if (current) {
        const sign = signs[i - 1];
        const way = answerOf(label);
        if (way) this.questions.find((q) => q.node === current)?.answers.add(way);
        const [from, to] = sign.reversed ? [node, current] : [current, node];
        this.draft.arrow(from, to, sign, bilingual(label || answer));
      }
      answer = '';
      current = node;
    }
    this.last = current;
  }

  read(): ParsedDiagram {
    this.lines.forEach((line, i) => {
      if (line.text.startsWith('#')) this.title(line);
      else if (!this.track(line, i)) this.statement(line);
    });
    if (!this.connected.drawn && !this.connected.words) this.inOrder();
    return this.draft.result();
  }

  /** Steps written one below the other, without arrows, follow one another inside their lane. */
  private inOrder() {
    const { nodes } = this.draft.diagram;
    if (this.draft.diagram.edges.length) return;
    nodes.forEach((n, i) => {
      if (i && nodes[i - 1].lane === n.lane) this.draft.arrow(nodes[i - 1], n, { kind: 'flow' }, bilingual(''));
    });
  }
}

/** An indented list: the parent of a line is the closest line above it that stands further out. */
function readTree(lines: Line[]): ParsedDiagram {
  const draft = new Draft();
  draft.diagram.kind = 'mindmap';
  const open: { indent: number; node: DiagramNode }[] = [];
  const heading = lines.find((l) => l.text.startsWith('#'));
  const items = lines.filter((l) => l !== heading);
  const outermost = Math.min(...items.map((l) => l.indent));
  const add = (line: Line, raw: string, root: boolean) => {
    const { text, status } = splitStatus(raw);
    return draft.add(line.no, { title: bilingual(text.replace(/\s*[:：]$/, '')), shape: root ? 'ellipse' : 'round', status, lane: null });
  };
  if (heading) {
    const title = heading.text.replace(/^#+/, '');
    // Several branches without a common start grow out of the title.
    if (items.filter((l) => l.indent === outermost).length > 1) {
      const node = add(heading, title, true);
      if (node) open.push({ indent: -1, node });
    } else draft.diagram.title = bilingual(title);
  }
  for (const line of items) {
    while (open.length && open[open.length - 1].indent >= line.indent) open.pop();
    const parent = open.at(-1)?.node;
    const node = add(line, line.text, !parent);
    if (!node) break;
    if (parent) draft.arrow(parent, node, { kind: 'plain' }, bilingual(''));
    open.push({ indent: line.indent, node });
  }
  return draft.result();
}

function isTree(lines: Line[]): boolean {
  const items = lines.filter((l) => !l.text.startsWith('#'));
  if (items.some((l) => split(l.text, false).signs.length || SHORT_ANSWER.test(l.text) || (/[:：]$/.test(l.text) && isAnswer(l.text.slice(0, -1))))) return false;
  const depths = new Set(items.map((l) => l.indent));
  if (depths.size < 2 || items[0].indent !== Math.min(...depths)) return false;
  // "Purchasing:" with one level under it is a lane with its steps.
  return depths.size > 2 || !items.some((l, i) => /[:：]$/.test(l.text) && items[i + 1]?.indent > l.indent);
}

const keysIn = (line: Line, words: boolean) => split(line.text, words).pieces.map((p) => keyOf(splitStatus(splitLabel(p)[0]).text));

/** Does the text have arrows, also such as "yes: Approval"? */
const hasArrows = (lines: Line[]) => lines.some((l) => !l.text.startsWith('#') && (split(l.text, false).signs.length > 0 || SHORT_ANSWER.test(l.text)));

/**
 * "Request then Approval" is an arrow, but "Check stock, then order more" in a
 * list is one step. In a text without other arrows the word counts as one when a
 * line can mean nothing else, when every line has it, or when it leads to or from
 * a step that another line names, too.
 */
function wordsConnect(lines: Line[]): boolean {
  const steps = lines.filter((l) => !l.text.startsWith('#') && !/[:：]$/.test(l.text));
  const read = steps.map((l) => ({ keys: keysIn(l, true), first: split(l.text, true).pieces[0] }));
  const joined = read.filter(({ keys }) => keys.length > 1);
  if (!joined.length) return false;
  return joined.length === read.length || joined.some((line) => !line.first || isAnswer(line.first) || read.some((other) => other !== line && other.keys.some((key) => key && line.keys.includes(key))));
}

function read(lines: Line[]): ParsedDiagram {
  if (isTree(lines)) return readTree(lines);
  const drawn = hasArrows(lines);
  const words = drawn || wordsConnect(lines);
  return new Reader(lines, new Set(lines.flatMap((l) => keysIn(l, words))), { drawn, words }).read();
}

/** Reads a diagram. Lines that cannot be understood become errors, the rest is still drawn. */
export function parseDiagram(text: string): ParsedDiagram {
  if (isMermaid(text)) return parseMermaid(text);
  const lines = readLines(text);
  if (!lines.length) return new Draft().result();
  const { diagram, errors } = read(lines);
  const cut = lines.filter((l) => split(l.text, true).pieces.some((piece) => splitLabel(piece).some(isTooLong))).map(({ no }) => ({
    line: no, message: { ar: `في هذا السطر نص أطول من ${LONGEST} حرف، ولم يُرسم منه إلا أوله`, en: `This line has a text of more than ${LONGEST} characters. Only its beginning is drawn` },
  }));
  return { diagram, errors: cut.length ? [...errors, ...cut].sort((a, b) => a.line - b.line) : errors };
}
