/**
 * QR codes for share links: bytes only, versions 1 to 10, which is room for 271
 * characters. Follows ISO/IEC 18004.
 */

/** Dark squares, by row and column. */
export type QrMatrix = boolean[][];

interface Level {
  /** Two bits in the format information. */
  bits: number;
  /** Per version: check bytes in each block, and number of blocks. */
  check: readonly number[];
  blocks: readonly number[];
}

/** Readable with 15 % of it covered; the other one, with 7 %, only when the text is too long. */
const LEVELS: readonly Level[] = [
  { bits: 0, check: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] },
  { bits: 1, check: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4] },
];
/** Bytes in a code of each version, check bytes included. */
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
/** Middle of the small squares that help to straighten the picture. */
const ALIGN = [[], [18], [22], [26], [30], [34], [22, 38], [24, 42], [26, 46], [28, 50]];

/* ------------------------------------------------------------- check bytes */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const multiply = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Reed-Solomon check bytes for one block. */
export function checkBytes(data: Uint8Array, count: number): Uint8Array {
  // Highest power first; the leading 1 is left out.
  let generator = new Uint8Array([1]);
  for (let i = 0; i < count; i++) {
    const next = new Uint8Array(i + 2);
    generator.forEach((c, k) => {
      next[k] ^= c;
      next[k + 1] ^= multiply(c, EXP[i]);
    });
    generator = next;
  }
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    for (let k = 0; k < count; k++) rest[k] ^= multiply(generator[k + 1], factor);
  }
  return rest;
}

/** Appends the remainder that lets a reader repair a short number. */
function withRemainder(value: number, poly: number, bits: number): number {
  let rest = value << bits;
  for (let top = 31 - Math.clz32(poly); rest >>> bits; ) {
    rest ^= poly << (31 - Math.clz32(rest) - top);
  }
  return (value << bits) | rest;
}

/* -------------------------------------------------------------------- data */

const lengthBits = (version: number) => (version < 10 ? 8 : 16);

/** The bytes of all blocks in the order they are drawn, or null when the text does not fit. */
function codewords(text: Uint8Array, version: number, level: Level): Uint8Array | null {
  const check = level.check[version - 1];
  const count = level.blocks[version - 1];
  const total = TOTAL[version - 1];
  const room = total - check * count;
  if (text.length * 8 + 4 + lengthBits(version) > room * 8) return null;

  const bits: number[] = [];
  const add = (value: number, size: number) => {
    for (let i = size - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  add(4, 4);
  add(text.length, lengthBits(version));
  text.forEach((byte) => add(byte, 8));
  add(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = new Uint8Array(room);
  bits.forEach((bit, i) => (data[i >> 3] |= bit << (7 - (i & 7))));
  for (let i = bits.length / 8, pad = 0xec; i < room; i++, pad ^= 0xec ^ 0x11) data[i] = pad;

  const short = Math.floor(room / count);
  const longs = room % count;
  const blocks: Uint8Array[] = [];
  for (let i = 0, at = 0; i < count; i++) {
    const size = short + (i >= count - longs ? 1 : 0);
    blocks.push(data.subarray(at, (at += size)));
  }
  const checks = blocks.map((block) => checkBytes(block, check));
  const out: number[] = [];
  for (let i = 0; i <= short; i++) for (const block of blocks) if (i < block.length) out.push(block[i]);
  for (let i = 0; i < check; i++) for (const block of checks) out.push(block[i]);
  return Uint8Array.from(out);
}

/* ----------------------------------------------------------------- drawing */

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** null: not drawn yet. */
type Draft = (boolean | null)[][];

function frame(version: number): Draft {
  const size = version * 4 + 17;
  const m: Draft = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const square = (cx: number, cy: number, reach: number, dark: (distance: number) => boolean) => {
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (m[y]?.[x] !== undefined) m[y][x] = dark(Math.max(Math.abs(x - cx), Math.abs(y - cy)));
      }
    }
  };
  for (let i = 8; i < size - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  const last = size - 4;
  for (const [x, y] of [[3, 3], [last, 3], [3, last]]) square(x, y, 4, (d) => d !== 2 && d !== 4);
  const spots = version === 1 ? [] : [6, ...ALIGN[version - 1]];
  const end = spots[spots.length - 1];
  for (const x of spots) {
    for (const y of spots) {
      const inCorner = (x === 6 && y === 6) || (x === 6 && y === end) || (x === end && y === 6);
      if (!inCorner) square(x, y, 2, (d) => d !== 1);
    }
  }
  if (version >= 7) {
    const info = withRemainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      m[b][a] = m[a][b] = ((info >>> i) & 1) === 1;
    }
  }
  return m;
}

/** Which way to read the code: the level and the mask, written twice. */
function writeFormat(m: Draft, level: Level, mask: number) {
  const size = m.length;
  const info = withRemainder((level.bits << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const dark = ((info >>> i) & 1) === 1;
    if (i < 8) m[8][size - 1 - i] = dark;
    else m[size - 15 + i][8] = dark;
    const near = i < 6 ? i : i < 8 ? i + 1 : 14 - i;
    if (i < 8) m[near][8] = dark;
    else m[8][i === 8 ? 7 : near] = dark;
  }
  m[size - 8][8] = true;
}

/** Fills the rest in columns of two, from the bottom right corner up and down. */
function writeData(m: Draft, free: (x: number, y: number) => boolean, bytes: Uint8Array, mask: number) {
  const size = m.length;
  let i = 0;
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    // The column of the dotted line is skipped.
    if (right === 6) right--;
    for (let step = 0; step < size; step++) {
      const y = up ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (!free(x, y)) continue;
        const bit = i < bytes.length * 8 && ((bytes[i >> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
        m[y][x] = bit !== MASKS[mask](x, y);
      }
    }
    up = !up;
  }
}

/** How hard a picture is to read. The mask with the lowest value wins. */
function penalty(m: QrMatrix): number {
  const size = m.length;
  let sum = 0;
  let dark = 0;
  const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]))];
  for (const line of lines) {
    for (let i = 0, run = 0; i < size; i++) {
      run = i && line[i] === line[i - 1] ? run + 1 : 1;
      if (run === 5) sum += 3;
      else if (run > 5) sum++;
    }
    const text = line.map((d) => (d ? 1 : 0)).join('');
    for (const like of ['10111010000', '00001011101']) {
      for (let at = text.indexOf(like); at >= 0; at = text.indexOf(like, at + 1)) sum += 40;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) sum += 3;
    }
  }
  return sum + 10 * Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5);
}

function draw(version: number, level: Level, bytes: Uint8Array): QrMatrix {
  let best: { m: Draft; value: number } | null = null;
  for (let mask = 0; mask < MASKS.length; mask++) {
    const m = frame(version);
    writeFormat(m, level, mask);
    const taken = m.map((row) => row.map((square) => square !== null));
    writeData(m, (x, y) => !taken[y][x], bytes, mask);
    const value = penalty(m as QrMatrix);
    if (!best || value < best.value) best = { m, value };
  }
  return best!.m as QrMatrix;
}

/** Throws when the text is longer than 271 bytes. */
export function qrCode(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  for (const level of LEVELS) {
    for (let version = 1; version <= TOTAL.length; version++) {
      const words = codewords(bytes, version, level);
      if (words) return draw(version, level, words);
    }
  }
  throw new RangeError('too long for a QR code');
}

/** The dark squares as one SVG path, one unit per square. */
export const qrPath = (m: QrMatrix): string =>
  m
    .flatMap((row, y) =>
      row.flatMap((dark, x) => {
        if (!dark || row[x - 1]) return [];
        const end = row.indexOf(false, x);
        const w = (end < 0 ? row.length : end) - x;
        return [`M${x} ${y}h${w}v1h-${w}z`];
      }),
    )
    .join('');
