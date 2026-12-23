import type { Bi, ShapeKind } from '@/engine/types';
import { Draft, type Look } from './draft';
import type { DiagramNode, ParsedDiagram } from './types';
import { bilingual } from './words';

/**
 * Simple Mermaid flowcharts: nodes with their shapes, arrows with labels, `&`
 * and subgraphs, which become lanes. Styling is left out, because the board has its own look.
 */

const HEADER = /^(?:graph|flowchart)(?:-elk)?(?:\s+(TB|TD|BT|LR|RL))?\s*(?:;|$)/i;
/** Other kinds of Mermaid drawings, to say clearly that they are not read. */
const OTHER = /^(?:(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gitGraph|quadrantChart|requirementDiagram|C4\w+)\b|(?:gantt|pie|journey|mindmap|timeline|kanban|block)(?:-beta)?$)/;
const IGNORED = /^(?:classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/;

const SHAPES: [open: string, close: string, shape: ShapeKind][] = [
  ['(((', ')))', 'ellipse'], ['((', '))', 'ellipse'], ['([', '])', 'round'], ['[(', ')]', 'cylinder'], ['[[', ']]', 'rect'], ['{{', '}}', 'hexagon'],
  ['[/', '/]', 'parallelogram'], ['[\\', '\\]', 'parallelogram'], ['[/', '\\]', 'parallelogram'], ['[\\', '/]', 'parallelogram'],
  ['[', ']', 'rect'], ['(', ')', 'round'], ['{', '}', 'diamond'], ['>', ']', 'rect'],
];

const ID = /^[\p{L}\p{M}\p{N}_]+(?:[-.][\p{L}\p{M}\p{N}_]+)*/u;
const DOTTED = /^(<)?-\.+-(>)?/;
const DOTTED_TEXT = /^(<)?-\.\s*(.+?)\s*\.+-(>)?/;
const LONG = /^(<|[ox](?=[-=]))?(?:-{3,}|={3,}|-{2,}(?=[>ox])|={2,}(?=[>ox]))(>|[ox](?=\s))?/;
const TEXT = /^(<)?(--|==)\s*(.+?)\s*(?:-{2,}|={2,})(>|[ox](?=\s))?/;
const HIDDEN = /^~{3,}/;

const firstLine = (text: string) => {
  const body = text.replace(/^\s*```\w*[^\S\n]*\n/, '').replace(/^\s*---\s*\n[\s\S]*?\n\s*---\s*\n/, '');
  return body.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('%%')) ?? '';
};

export const isMermaid = (text: string) => HEADER.test(firstLine(text)) || OTHER.test(firstLine(text));

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ' };

/** Text of a node or label: quotes, line breaks, Markdown marks and #quot; codes. */
function words(raw: string): Bi {
  const s = raw.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/^`([\s\S]*)`$/, '$1').replace(/<br\s*\/?>|\\n/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\*\*|__/g, '').replace(/[#&](\w+);/g, (all, name: string) => ENTITIES[name] ?? (/^\d+$/.test(name) && Number(name) < 0x10ffff ? String.fromCodePoint(Number(name)) : all));
  return bilingual(s);
}

/** Reads one statement from left to right. */
class Cursor {
  private at = 0;
  constructor(private readonly text: string) {}

  get rest() {
    return this.text.slice(this.at);
  }

  get done() {
    this.skip();
    return this.at >= this.text.length;
  }

  private skip() {
    while (/\s/.test(this.text[this.at] ?? '')) this.at++;
  }

  take(re: RegExp): RegExpExecArray | null {
    this.skip();
    const m = re.exec(this.rest);
    if (m) this.at += m[0].length;
    return m;
  }

  /** Text between the brackets of a node, with its shape. */
  bracket(): { text: string; shape: ShapeKind } | null {
    this.skip();
    for (const [open, close, shape] of SHAPES) {
      if (!this.rest.startsWith(open)) continue;
      const inner = this.rest.slice(open.length);
      const quoted = /^\s*"[^"]*"\s*/.exec(inner)?.[0].length ?? 0;
      const end = inner.indexOf(close, quoted);
      if (end < 0) continue;
      this.at += open.length + end + close.length;
      return { text: inner.slice(0, end), shape };
    }
    return null;
  }
}

class Mermaid {
  private readonly draft = new Draft();
  private readonly nodes = new Map<string, DiagramNode>();
  private readonly groups = new Map<string, string>();
  private readonly open: string[] = [];

  private group(c: Cursor, line: number): DiagramNode[] | null {
    const group: DiagramNode[] = [];
    do {
      const id = c.take(ID)?.[0];
      if (!id) return null;
      const box = c.bracket();
      c.take(/^:::[\w-]+/);
      if (this.groups.has(id) && !box) {
        this.draft.error(line, 'السهم إلى مجموعة كاملة غير مدعوم. صله بخطوة داخلها', 'An arrow to a whole subgraph is not supported. Connect it to a step inside');
        return null;
      }
      const node = this.node(id, box, line);
      if (!node) return null;
      group.push(node);
    } while (c.take(/^&/));
    return group;
  }

  private node(id: string, box: ReturnType<Cursor['bracket']>, line: number): DiagramNode | null {
    const lane = this.open.at(-1) ?? null;
    let node = this.nodes.get(id) ?? null;
    if (!node) {
      node = this.draft.add(line, { title: words(id), shape: 'rect', status: null, lane });
      if (!node) return null;
      this.nodes.set(id, node);
    }
    node.lane ??= lane;
    if (box) {
      node.title = words(box.text);
      node.shape = box.shape;
    }
    return node;
  }

  /** null when the statement goes on with something that is not an arrow. */
  private arrow(c: Cursor): { look: Look; label: Bi; hidden: boolean } | null {
    const look = (from: string | undefined, to: string | undefined, dashed: boolean): Look =>
      ({ kind: from === '<' || to === '>' ? 'flow' : 'plain', both: from === '<' && to === '>', dashed });
    if (c.take(HIDDEN)) return { look: { kind: 'plain' }, label: words(''), hidden: true };
    let m = c.take(DOTTED);
    let read = m && { look: look(m[1], m[2], true), text: '' };
    if (!read && (m = c.take(DOTTED_TEXT))) read = { look: look(m[1], m[3], true), text: m[2] };
    if (!read && (m = c.take(LONG))) read = { look: look(m[1], m[2], false), text: '' };
    if (!read && (m = c.take(TEXT))) read = { look: look(m[1], m[4], false), text: m[3] };
    if (!read) return null;
    const label = c.take(/^\|([^|]*)\|/)?.[1] ?? read.text;
    return { look: read.look, label: words(label), hidden: false };
  }

  private statement(text: string, line: number) {
    const sub = /^subgraph(?:\s+(.*))?$/i.exec(text);
    if (sub) {
      const c = new Cursor(sub[1] ?? '');
      const id = c.take(ID)?.[0] ?? '';
      const box = c.bracket();
      // "subgraph Two words" has no id: all of it is the title.
      const title = box ? box.text : (sub[1] ?? '');
      const lane = this.draft.lane(words(title));
      if (id && (box || c.done)) this.groups.set(id, lane);
      this.open.push(lane);
      return;
    }
    if (/^end$/i.test(text)) {
      this.open.pop();
      return;
    }
    if (IGNORED.test(text)) return;
    const c = new Cursor(text);
    let from = this.group(c, line);
    while (from && !c.done) {
      const arrow = this.arrow(c);
      const to = arrow && this.group(c, line);
      if (!to) {
        from = null;
        break;
      }
      if (!arrow.hidden) for (const a of from) for (const b of to) this.draft.arrow(a, b, arrow.look, arrow.label);
      from = to;
    }
    if (!from && !this.draft.errors.some((e) => e.line === line)) {
      this.draft.error(line, 'لم نفهم هذا السطر. المقبول من Mermaid هو الخطوات والأسهم والمجموعات', 'This line was not understood. Mermaid steps, arrows and subgraphs are');
    }
  }

  read(text: string): ParsedDiagram {
    let header = false;
    let front = 0;
    let foreign = false;
    text.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').split(/\r\n|\r|\n/).forEach((raw, i) => {
      const line = raw.replace(/%%.*$/, '').trim();
      if (!line || foreign || line.startsWith('```')) return;
      if (line === '---' && !header) {
        front++;
        return;
      }
      if (front === 1) {
        const title = /^title:\s*(.+)$/.exec(line)?.[1];
        if (title) this.draft.diagram.title = words(title);
        return;
      }
      let body = line;
      if (!header) {
        header = true;
        const m = HEADER.exec(line);
        if (!m) {
          this.draft.error(i + 1, 'من مخططات Mermaid نقرأ flowchart و graph فقط', 'Of the Mermaid drawings only flowchart and graph are read');
          foreign = true;
          return;
        }
        this.draft.diagram.direction = /^(?:LR|RL)$/i.test(m[1] ?? '') ? 'side' : 'down';
        body = line.slice(m[0].length);
      }
      for (const part of splitStatements(body)) this.statement(part, i + 1);
    });
    return this.draft.result();
  }
}

/** Statements end at a semicolon, but not at one inside quotes or an entity such as #quot; */
const splitStatements = (s: string) => (s.match(/(?:"[^"]*"|[#&]\w+;|[^;])+/g) ?? []).map((x) => x.trim()).filter(Boolean);

export const parseMermaid = (text: string): ParsedDiagram => new Mermaid().read(text);
