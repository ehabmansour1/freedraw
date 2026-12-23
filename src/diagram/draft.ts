import { bi } from '@/engine/theme';
import type { Bi } from '@/engine/types';
import type { Diagram, DiagramEdge, DiagramError, DiagramNode } from './types';
import { bilingual, isQuestion, isTerminal, keyOf, saysReturn, splitStatus } from './words';

/** More than this is not a drawing anybody can read, and laying it out would block the page. */
export const MAX_STEPS = 300;
const MAX_ARROWS = 900;

export interface Look {
  kind: DiagramEdge['kind'];
  both?: boolean;
  dashed?: boolean;
}

/** A diagram while it is being read: finds the step a name belongs to and collects errors. */
export class Draft {
  readonly diagram: Diagram = { kind: 'flow', title: null, direction: 'side', nodes: [], edges: [], lanes: [] };
  readonly errors: DiagramError[] = [];
  private readonly byKey = new Map<string, DiagramNode>();
  /** Steps whose lane is only a guess, because so far an arrow has pointed at them from there. */
  private readonly guessed = new Set<DiagramNode>();
  private full = false;

  error(line: number, ar: string, en: string) {
    this.errors.push({ line, message: { ar, en } });
  }

  lane(title: Bi): string {
    const id = `lane-${this.diagram.lanes.length + 1}`;
    this.diagram.lanes.push({ id, title });
    return id;
  }

  /** The lane with this title, new or already there. */
  laneNamed(raw: string): string {
    const title = bilingual(raw);
    const found = this.diagram.lanes.find((l) => (title.ar && l.title.ar === title.ar) || (title.en && l.title.en === title.en));
    return found?.id ?? this.lane(title);
  }

  /** Adds a step that is not looked up by its words, or null when there are too many. */
  add(line: number, node: Omit<DiagramNode, 'id'>): DiagramNode | null {
    if (this.diagram.nodes.length >= MAX_STEPS) {
      if (!this.full) this.error(line, `يتسع المخطط لـ ${MAX_STEPS} خطوة. ما بعد هذا السطر لم يُرسم`, `A diagram holds ${MAX_STEPS} steps. The rest is not drawn`);
      this.full = true;
      return null;
    }
    const added = { ...node, id: `step-${this.diagram.nodes.length + 1}` };
    this.diagram.nodes.push(added);
    return added;
  }

  /** The step these words name. `own` means that the line is about this step, not only pointing at it. */
  step(line: number, raw: string, lane: string | null, own: boolean): DiagramNode | null {
    const { text, status, unknown } = splitStatus(raw);
    if (unknown) {
      this.error(line, `«${unknown}» ليست حالة معروفة. جرّب: منجز، جاهز، قيد العمل، بانتظار`, `“${unknown}” is not a status. Try: done, ready, in progress, waiting`);
    }
    const title = bilingual(text);
    const keys = [title.ar, title.en].filter(Boolean).map(keyOf);
    let node = keys.map((k) => this.byKey.get(k)).find(Boolean) ?? null;
    if (!node) {
      node = this.add(line, { title, shape: isTerminal(title.ar || title.en) ? 'ellipse' : 'rect', status: null, lane });
      if (!node) return null;
      if (lane && !own) this.guessed.add(node);
    } else {
      node.title = { ar: node.title.ar || title.ar, en: node.title.en || title.en };
      if (lane && own && (!node.lane || this.guessed.has(node))) node.lane = lane;
      if (own) this.guessed.delete(node);
    }
    if (isQuestion(text)) node.shape = 'diamond';
    if (status) node.status = status;
    for (const k of keys) if (k && !this.byKey.has(k)) this.byKey.set(k, node);
    return node;
  }

  arrow(from: DiagramNode, to: DiagramNode, look: Look, label: Bi) {
    const { edges } = this.diagram;
    const kind = look.kind === 'flow' && (saysReturn(label.ar) || saysReturn(label.en)) ? 'return' : look.kind;
    const same = edges.find((e) => e.from === from.id && e.to === to.id && e.kind === kind);
    if (same) {
      const join = (a: string, b: string) => (!a || a === b ? b : b ? `${a} / ${b}` : a);
      same.label = bi(join(same.label.ar, label.ar), join(same.label.en, label.en));
    } else if (edges.length < MAX_ARROWS) {
      edges.push({ from: from.id, to: to.id, kind, both: !!look.both, dashed: !!look.dashed || kind === 'return', label });
    }
  }

  result() {
    const { diagram, errors } = this;
    // A lane nobody works in would be an empty strip.
    const used = new Set(diagram.nodes.map((n) => n.lane));
    diagram.lanes = diagram.lanes.filter((l) => used.has(l.id));
    errors.sort((a, b) => a.line - b.line);
    return { diagram, errors };
  }
}
