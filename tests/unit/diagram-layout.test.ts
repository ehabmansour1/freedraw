import { describe, expect, it } from 'vitest';
import { type Diagram, layoutDiagram, parseDiagram } from '@/diagram';
import { resolveLine } from '@/engine/connect';
import { boxHit, crossing } from '@/engine/geometry';
import { mirrorEl } from '@/engine/mirror';
import { measureEl } from '@/engine/render';
import { rng } from '@/engine/sketch';
import type { Box, El, FrameEl, LineEl, Scene, ShapeEl } from '@/engine/types';
import { parseScene } from '@/export/validate';

const boxesOf = (s: Scene) => s.elements.filter((e): e is ShapeEl => e.type === 'shape');
const linesOf = (s: Scene) => s.elements.filter((e): e is LineEl => e.type === 'line');
const framesOf = (s: Scene) => s.elements.filter((e): e is FrameEl => e.type === 'frame');
const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const shrunk = (b: Box, by: number): Box => ({ x: b.x + by, y: b.y + by, w: b.w - by * 2, h: b.h - by * 2 });

function passes(line: LineEl, box: ShapeEl, resolve: (id: string) => El | undefined): boolean {
  const { points } = resolveLine(line, resolve);
  const b = shrunk(box, 5);
  const c = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
  return points.some((p, i) => boxHit(b, p) || (i > 0 && c.some((q, k) => crossing(points[i - 1], p, q, c[(k + 1) % 4]) !== null)));
}

/** Everything that has to hold for any diagram whatsoever. */
function check(scene: Scene, name: string) {
  const els = new Map(scene.elements.map((e) => [e.id, e]));
  const boxes = boxesOf(scene);
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(0, i)) expect(boxHit(shrunk(a, -8), b), `${name}: ${a.title.en || a.title.ar} touches ${b.title.en || b.title.ar}`).toBe(false);
    for (const lang of ['ar', 'en'] as const) expect(measureEl(a, lang).h, `${name}: words of ${a.title.en}`).toBeLessThanOrEqual(a.h + 1);
  });
  const frames = framesOf(scene);
  frames.forEach((a, i) => {
    for (const b of frames.slice(0, i)) expect(boxHit(a, b), `${name}: lanes overlap`).toBe(false);
    for (const b of boxes) expect(b.frame === a.id ? inside(b, a) : !boxHit(a, b), `${name}: ${b.title.en} and lane ${a.title.en}`).toBe(true);
  });
  for (const line of linesOf(scene)) {
    expect(els.has(line.start!.id) && els.has(line.end!.id)).toBe(true);
    for (const b of boxes) {
      if (b.id === line.start!.id || b.id === line.end!.id) continue;
      expect(passes(line, b, (id) => els.get(id)), `${name}: an arrow runs through ${b.title.en}`).toBe(false);
    }
  }
}

const WORDS = ['Send', 'Review the request', 'Collect three offers from suppliers', 'Pay', 'Store', 'Is the amount above the limit?', 'مراجعة الطلب', 'هل اكتملت المستندات؟', 'سداد'];

function random(seed: number, lanes: boolean): Diagram {
  const next = rng(seed);
  const pick = (n: number) => Math.floor(next() * n);
  const n = 2 + pick(16);
  const laneCount = lanes ? 1 + pick(4) : 0;
  const nodes = Array.from({ length: n }, (_, i) => {
    const en = `${WORDS[pick(WORDS.length)]} ${i}`;
    return { id: `n${i}`, title: { ar: '', en }, shape: en.includes('?') || en.includes('؟') ? 'diamond' as const : 'rect' as const, status: null, lane: laneCount && pick(8) ? `l${pick(laneCount)}` : null };
  });
  const seen = new Set<string>();
  const edges = Array.from({ length: pick(n * 2) }, () => [pick(n), pick(n)]).flatMap(([a, b]) => {
    if (seen.has(`${a} ${b}`)) return [];
    seen.add(`${a} ${b}`);
    return [{ from: `n${a}`, to: `n${b}`, kind: pick(4) ? 'flow' as const : 'return' as const, both: false, dashed: false, label: { ar: '', en: pick(3) ? '' : 'after a second look' } }];
  });
  const used = Array.from({ length: laneCount }, (_, i) => ({ id: `l${i}`, title: { ar: '', en: `Lane ${i}` } })).filter((l) => nodes.some((x) => x.lane === l.id));
  return { kind: 'flow', title: { ar: 'عنوان', en: 'Title' }, direction: pick(2) ? 'side' : 'down', nodes, edges, lanes: used };
}

describe('layout of a flow', () => {
  it('keeps boxes, lanes and arrows apart in random graphs', () => {
    for (let seed = 1; seed <= 150; seed++) check(layoutDiagram(random(seed, false), { lang: 'en' }), `graph ${seed}`);
  });

  it('does the same with lanes', () => {
    for (let seed = 1; seed <= 150; seed++) check(layoutDiagram(random(seed, true), { lang: seed % 2 ? 'ar' : 'en' }), `lanes ${seed}`);
  });

  it('is the same drawing mirrored in the other language', () => {
    const { diagram } = parseDiagram('الطلب -> هل اكتمل؟ -> الشراء : نعم\nهل اكتمل؟ -> التعديل : لا\nالطلب <~ التعديل');
    const [ar, en] = (['ar', 'en'] as const).map((lang) => layoutDiagram(diagram, { lang }));
    expect(ar.settings.baseLang).toBe('ar');
    // Adding zero turns the -0 of a mirrored zero into 0.
    expect(ar.elements.map(mirrorEl).map((e) => ({ ...e, x: e.x + 0 }))).toEqual(en.elements);
    const x = (s: Scene, title: string) => boxesOf(s).find((b) => b.title.ar === title)!.x;
    expect(x(en, 'الطلب')).toBeLessThan(x(en, 'الشراء'));
    expect(x(ar, 'الطلب')).toBeGreaterThan(x(ar, 'الشراء'));
  });

  it('draws a chain in one straight row', () => {
    const boxes = boxesOf(layoutDiagram(parseDiagram('a -> b -> c -> d\nd ~> a').diagram, { lang: 'en' }));
    expect(new Set(boxes.map((b) => Math.round(b.y + b.h / 2))).size).toBe(1);
  });

  it('goes from top to bottom for Mermaid TD', () => {
    const boxes = boxesOf(layoutDiagram(parseDiagram('graph TD\na --> b --> c').diagram, { lang: 'ar' }));
    expect(boxes[0].y).toBeLessThan(boxes[1].y);
    expect(boxes[1].y).toBeLessThan(boxes[2].y);
  });

  it('starts with what was written first when everything is a circle', () => {
    const [a, b, c] = boxesOf(layoutDiagram(parseDiagram('a -> b -> c -> a').diagram, { lang: 'en' }));
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
  });

  it('gives a valid scene, and an empty one for nothing', () => {
    const scene = layoutDiagram(parseDiagram('# عنوان\nأ -> ب [منجز]').diagram, { lang: 'ar' });
    expect(scene.title).toBe('عنوان');
    expect(parseScene(scene)).toEqual(scene);
    expect(layoutDiagram(parseDiagram('').diagram, { lang: 'ar' }).elements).toEqual([]);
  });

  it('stays quick at the largest size', () => {
    const { diagram } = parseDiagram(Array.from({ length: 299 }, (_, i) => `s${i} -> s${i + 1}\ns${(i * 7) % 300} -> s${(i * 13) % 300}`).join('\n'));
    const start = performance.now();
    layoutDiagram(diagram, { lang: 'en' });
    expect(performance.now() - start).toBeLessThan(6000);
  }, 20_000);
});

describe('mind map', () => {
  it('spreads random trees without overlaps', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = rng(seed);
      let depth = 0;
      const text = Array.from({ length: 3 + Math.floor(next() * 30) }, (_, i) => {
        depth = i ? 1 + Math.floor(next() * Math.min(4, depth + 1)) : 0;
        return `${'  '.repeat(depth)}${WORDS[Math.floor(next() * WORDS.length)]}`;
      }).join('\n');
      const { diagram, errors } = parseDiagram(text);
      expect(errors).toEqual([]);
      if (diagram.kind === 'mindmap') check(layoutDiagram(diagram, { lang: 'ar' }), `tree ${seed}`);
    }
  });

  it('puts branches on both sides of the idea', () => {
    const boxes = boxesOf(layoutDiagram(parseDiagram('Trip\n  Place\n  Date\n  Money\n    Hotel').diagram, { lang: 'en' }));
    const root = boxes.find((b) => b.title.en === 'Trip')!;
    const sides = boxes.filter((b) => b !== root).map((b) => Math.sign(b.x + b.w / 2 - root.x - root.w / 2));
    expect(new Set(sides)).toEqual(new Set([1, -1]));
  });
});
