/** Merging of lists whose entries have a key: milestones, and the rows and columns of a table. */

/** Do the keys that two lists share come in the same order? */
function sameOrder(a: string[], b: string[]): boolean {
  const inA = new Set(a);
  const inB = new Set(b);
  const shared = b.filter((key) => inA.has(key));
  return a.filter((key) => inB.has(key)).every((key, i) => key === shared[i]);
}

/**
 * Order of the merged list. Keeps what either side added, drops what either
 * side deleted unless the other one edited it, and follows the side that moved
 * entries around, the local one when both did.
 */
export function mergeOrder(
  base: string[],
  local: string[],
  remote: string[],
  editedHere: (key: string) => boolean,
  editedThere: (key: string) => boolean,
): string[] {
  const inBase = new Set(base);
  const inLocal = new Set(local);
  const inRemote = new Set(remote);
  const stays = (key: string) =>
    !inBase.has(key) ||
    (inLocal.has(key) && inRemote.has(key)) ||
    (inLocal.has(key) ? editedHere(key) : editedThere(key));

  const [lead, other] = sameOrder(base, local) && !sameOrder(base, remote) ? [remote, local] : [local, remote];
  const out = lead.filter(stays);
  const placed = new Set(out);
  for (const [i, key] of other.entries()) {
    if (placed.has(key) || !stays(key)) continue;
    // Behind its nearest neighbour that is in the result, or at the very start.
    const before = other.slice(0, i).findLast((k) => placed.has(k));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, key);
    placed.add(key);
  }
  return out;
}

/**
 * Matches the entries of a changed list with the original ones, which have no
 * ids: for each entry the index it had before, or -1 for a new one. Equal
 * entries are matched first; what remains between them is paired in order.
 */
export function align(before: string[], after: string[]): number[] {
  const n = before.length;
  const m = after.length;
  const common = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      common[i][j] = before[i] === after[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  // The usual case: only contents changed. More in common than what kept its place means that
  // entries moved, as when one row was deleted and another one added.
  const kept = after.filter((v, i) => v === before[i]).length;
  if (n === m && common[0][0] <= kept) return after.map((_, i) => i);
  const out = new Array<number>(m).fill(-1);
  let i = 0;
  let j = 0;
  /** Start of the stretch since the last match. */
  let [gapI, gapJ] = [0, 0];
  const pairGap = () => {
    for (let k = 0; gapI + k < i && gapJ + k < j; k++) out[gapJ + k] = gapI + k;
  };
  while (i < n && j < m) {
    if (before[i] === after[j] && common[i][j] === common[i + 1][j + 1] + 1) {
      pairGap();
      out[j++] = i++;
      [gapI, gapJ] = [i, j];
    } else if (common[i + 1][j] >= common[i][j + 1]) i++;
    else j++;
  }
  [i, j] = [n, m];
  pairGap();
  return out;
}
