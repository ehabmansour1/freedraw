/**
 * Layered layout: every step gets a rank along the reading direction and a
 * place across it. Only numbers here; ./layout turns them into elements.
 *
 * Long arrows and arrows that go back pass through placeholders in the ranks
 * on their way, which keep a free lane between the boxes for them.
 */

export interface LayerNode {
  /** Strips lie side by side and never mix: lanes, or independent parts of the diagram. */
  strip: number;
  /** Size across the reading direction. */
  size: number;
}

export interface LayerEdge {
  from: number;
  to: number;
  /** Arrows back do not decide where a step stands. */
  weak: boolean;
  /** Room the arrow needs in a rank it passes. */
  size: number;
}

export interface Route {
  /** Goes against the reading direction and leaves its boxes at the side. */
  back: boolean;
  /** Side of the boxes an arrow back uses: 1 behind them, -1 in front. */
  side: 1 | -1;
  /** Ranks the arrow passes, in its own direction, and its place in each. */
  stops: { rank: number; at: number }[];
}

export interface Layers {
  rank: number[];
  /** Centre of every step across the reading direction, counted inside its strip. */
  at: number[];
  /** One for each edge; null for an arrow from a step to itself. */
  routes: (Route | null)[];
  /** Extent of every strip. */
  strips: { from: number; to: number }[];
}

interface Item {
  node: number;
  strip: number;
  size: number;
  /** Place in its rank. */
  i: number;
  at: number;
  /** A placeholder at the end of an arrow back stays next to its box. */
  owner: Item | null;
  side: 1 | -1;
  prev: Item[];
  next: Item[];
}

const SPACE = 34;
const NEAR_ARROW = 2;
/** Room for the loop of an arrow from a step to itself. */
const LOOP = 66;

/* ------------------------------------------------------------------- ranks */

/** Turns the edges that close a circle around, so that everything points onwards. */
function acyclic(n: number, edges: LayerEdge[]): [from: number, to: number][] {
  const out: number[][] = Array.from({ length: n }, () => []);
  const strong = edges.filter((e) => !e.weak && e.from !== e.to);
  for (const e of strong) out[e.from].push(e.to);
  const result: [number, number][] = [];
  const state = new Uint8Array(n);
  const visit = (start: number) => {
    // An own stack: a chain of hundreds of steps must not overflow the call stack.
    const path = [{ v: start, i: 0 }];
    state[start] = 1;
    while (path.length) {
      const top = path[path.length - 1];
      const to = out[top.v][top.i++];
      if (to === undefined) {
        state[top.v] = 2;
        path.pop();
      } else if (state[to] === 1) result.push([to, top.v]);
      else {
        result.push([top.v, to]);
        if (!state[to]) {
          state[to] = 1;
          path.push({ v: to, i: 0 });
        }
      }
    }
  };
  // What was written first comes first when a circle has no other beginning.
  for (let v = 0; v < n; v++) if (!state[v]) visit(v);

  const next: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of result) next[a].push(b);
  const reaches = (a: number, b: number) => {
    const seen = new Set([a]);
    const todo = [a];
    while (todo.length) {
      const v = todo.pop()!;
      if (v === b) return true;
      for (const w of next[v]) {
        if (seen.has(w)) continue;
        seen.add(w);
        todo.push(w);
      }
    }
    return false;
  };
  for (const e of edges) {
    if (!e.weak || e.from === e.to) continue;
    const pair: [number, number] = reaches(e.from, e.to) ? [e.from, e.to] : [e.to, e.from];
    next[pair[0]].push(pair[1]);
    result.push(pair);
  }
  return result;
}

function ranksOf(n: number, pairs: [number, number][]): number[] {
  const next: number[][] = Array.from({ length: n }, () => []);
  const waits = new Array<number>(n).fill(0);
  for (const [a, b] of pairs) {
    next[a].push(b);
    waits[b]++;
  }
  const rank = new Array<number>(n).fill(0);
  const first = Array.from({ length: n }, (_, v) => v).filter((v) => !waits[v]);
  const ready = [...first];
  for (let v = ready.shift(); v !== undefined; v = ready.shift()) {
    for (const w of next[v]) {
      rank[w] = Math.max(rank[w], rank[v] + 1);
      if (!--waits[w]) ready.push(w);
    }
  }
  // A step nothing leads to stands right before the step it leads to.
  for (const v of first) if (next[v].length) rank[v] = Math.min(...next[v].map((w) => rank[w])) - 1;
  return rank;
}

/* ------------------------------------------------------------------- order */

const number = (rank: Item[]) => rank.forEach((x, i) => (x.i = i));

function crossings(ranks: Item[][]): number {
  let total = 0;
  for (const rank of ranks) {
    const links = rank.flatMap((a) => a.next.map((b) => [a.i, b.i]));
    for (let i = 0; i < links.length; i++) for (let j = 0; j < i; j++) if ((links[i][0] - links[j][0]) * (links[i][1] - links[j][1]) < 0) total++;
  }
  return total;
}

/** Orders one rank by the middle of its neighbours. Strips stay together and ends stay at their box. */
function sortRank(rank: Item[], side: 'prev' | 'next'): Item[] {
  const free = rank.filter((x) => !x.owner);
  const wish = new Map(free.map((x) => [x, x[side].length ? x[side].reduce((s, y) => s + y.i, 0) / x[side].length : x.i]));
  free.sort((a, b) => a.strip - b.strip || wish.get(a)! - wish.get(b)! || a.i - b.i);
  return withEnds(free, rank);
}

function withEnds(free: Item[], rank: Item[]): Item[] {
  const ends = rank.filter((x) => x.owner);
  const sorted = ends.length ? free.flatMap((x) => {
    const own = ends.filter((e) => e.owner === x);
    return [...own.filter((e) => e.side < 0).reverse(), x, ...own.filter((e) => e.side > 0)];
  }) : free;
  number(sorted);
  return sorted;
}

function untangle(ranks: Item[][], backs: Item[][]): Item[][] {
  ranks.forEach(number);
  let best = ranks.map((r) => [...r]);
  let least = crossings(ranks);
  for (let round = 0; round < 16 && least; round++) {
    const down = round % 2 === 0;
    const order = ranks.map((_, r) => r);
    for (const r of down ? order : order.reverse()) ranks[r] = sortRank(ranks[r], down ? 'prev' : 'next');
    const found = crossings(ranks);
    if (found < least) {
      least = found;
      best = ranks.map((r) => [...r]);
    }
  }
  best.forEach(number);
  // An arrow back can run on either side of its boxes.
  for (const chain of backs.slice(0, 24)) {
    const turn = () => {
      for (const x of chain) x.side = -x.side as 1 | -1;
      best = best.map((r) => withEnds(r.filter((x) => !x.owner), r));
    };
    const before = crossings(best);
    if (!before) break;
    turn();
    if (crossings(best) >= before) turn();
  }
  return best;
}

/* ------------------------------------------------------------------ places */

/**
 * Puts items as close to their wishes as possible while keeping their order and
 * distance: neighbours that would touch are merged and moved together.
 */
function place(items: Item[], wish: number[], weight: number[], gap: number[]) {
  const blocks: { sum: number; w: number; n: number }[] = [];
  let shift = 0;
  const shifts = items.map((_, i) => (shift += i ? gap[i] : 0));
  items.forEach((_, i) => {
    let block = { sum: (wish[i] - shifts[i]) * weight[i], w: weight[i], n: 1 };
    while (blocks.length && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].w >= block.sum / block.w) {
      const last = blocks.pop()!;
      block = { sum: last.sum + block.sum, w: last.w + block.w, n: last.n + block.n };
    }
    blocks.push(block);
  });
  let i = 0;
  for (const b of blocks) for (let k = 0; k < b.n; k++, i++) items[i].at = b.sum / b.w + shifts[i];
}

/** Distance between the centres of two neighbours. */
function distance(a: Item, b: Item, space: number): number {
  const attached = a.owner === b || b.owner === a;
  return (a.size + b.size) / 2 + (attached ? 2 : a.node >= 0 && b.node >= 0 ? space : NEAR_ARROW);
}

function settle(ranks: Item[][], space: number) {
  const gaps = ranks.map((r) => r.map((x, i) => (i ? distance(r[i - 1], x, space) : 0)));
  ranks.forEach((r, k) => {
    let at = 0;
    r.forEach((x, i) => (x.at = at += gaps[k][i]));
    r.forEach((x) => (x.at -= at / 2));
  });
  const pass = (r: number, sides: ('prev' | 'next')[]) => {
    const rank = ranks[r];
    const weight: number[] = [];
    const wish = rank.map((x) => {
      let sum = 0;
      let w = 0;
      for (const side of sides) {
        for (const y of x[side]) {
          if (y.strip !== x.strip) continue;
          // Placeholders weigh more, so that long arrows run straight.
          const k = x.node < 0 && y.node < 0 ? 4 : 1;
          sum += y.at * k;
          w += k;
        }
      }
      // Where both cannot have their way, boxes stay in line and arrows give way.
      weight.push((w || 0.05) * (x.node >= 0 ? 40 : 1));
      return w ? sum / w : x.at;
    });
    rank.forEach((x, i) => {
      if (!x.owner) return;
      // The place next to its box, wherever that box wants to be.
      const box = rank.indexOf(x.owner);
      let away = 0;
      for (let k = Math.min(i, box) + 1; k <= Math.max(i, box); k++) away += gaps[r][k];
      wish[i] = wish[box] + (i > box ? away : -away);
      weight[i] = 0.5;
    });
    place(rank, wish, weight, gaps[r]);
  };
  const order = ranks.map((_, r) => r);
  for (let round = 0; round < 8; round++) {
    for (const r of order) if (r) pass(r, ['prev']);
    for (const r of [...order].reverse()) if (r < ranks.length - 1) pass(r, ['next']);
  }
  for (let round = 0; round < 6; round++) for (const r of round % 2 ? [...order].reverse() : order) pass(r, ['prev', 'next']);
}

/** `space` is the free distance between two boxes of the same rank. */
export function arrange(nodes: LayerNode[], edges: LayerEdge[], strips: number, space = SPACE): Layers {
  const rank = ranksOf(nodes.length, acyclic(nodes.length, edges));
  const ranks: Item[][] = Array.from({ length: Math.max(0, ...rank) + 1 }, () => []);
  const make = (r: number, x: Partial<Item> & Pick<Item, 'strip' | 'size'>): Item => {
    const item: Item = { node: -1, i: 0, at: 0, owner: null, side: 1, prev: [], next: [], ...x };
    ranks[r].push(item);
    return item;
  };
  const items = nodes.map((n, i) => make(rank[i], { node: i, strip: n.strip, size: n.size }));
  const link = (a: Item, b: Item) => {
    a.next.push(b);
    b.prev.push(a);
  };
  const backs: Item[][] = [];
  const taken = new Map<Item, number>();
  const chains = edges.map((e): { back: boolean; pass: Item[] } | null => {
    const [a, b] = [items[e.from], items[e.to]];
    if (a === b) {
      make(rank[e.from], { strip: a.strip, size: LOOP, owner: a, side: -1 });
      return null;
    }
    const [ra, rb] = [rank[e.from], rank[e.to]];
    const pass: Item[] = [];
    if (ra < rb) {
      for (let r = ra + 1; r < rb; r++) pass.push(make(r, { strip: a.strip, size: e.size }));
      [a, ...pass, b].reduce((x, y) => (link(x, y), y));
      return { back: false, pass };
    }
    // The first arrow back runs behind its boxes, the next one in front of them.
    const used = Math.max(taken.get(a) ?? 0, taken.get(b) ?? 0);
    const side = used % 2 ? -1 : 1;
    taken.set(a, used + 1);
    taken.set(b, used + 1);
    for (let r = rb; r <= ra; r++) {
      const owner = r === rb ? b : r === ra ? a : null;
      pass.push(make(r, { strip: owner?.strip ?? a.strip, size: e.size, owner, side }));
    }
    pass.reduce((x, y) => (link(x, y), y));
    backs.push(pass);
    return { back: true, pass: [...pass].reverse() };
  });

  const sorted = untangle(ranks.map((r) => withEnds(r.filter((x) => !x.owner).sort((a, b) => a.strip - b.strip), r)), backs);
  const extent = Array.from({ length: strips }, (_, s) => {
    const own = sorted.map((r) => r.filter((x) => x.strip === s));
    settle(own, space);
    const all = own.flat();
    const from = Math.min(0, ...all.map((x) => x.at - x.size / 2));
    for (const x of all) x.at -= from;
    return { from: 0, to: Math.max(0, ...all.map((x) => x.at + x.size / 2)) };
  });
  const rankOf = new Map(sorted.flatMap((r, i) => r.map((x) => [x, i] as const)));
  return {
    rank,
    at: items.map((x) => x.at),
    strips: extent,
    routes: chains.map((c) => c && { back: c.back, side: c.pass[0]?.side ?? 1, stops: c.pass.map((x) => ({ rank: rankOf.get(x)!, at: x.at })) }),
  };
}
