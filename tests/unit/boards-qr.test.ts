import { describe, expect, it } from 'vitest';
import { checkBytes, qrCode, qrPath, type QrMatrix } from '@/board/qr';

/**
 * A reader written from the standard on its own: it shares no table with the
 * encoder, only counts, so a mistake in one of them is not repeated in the other.
 */
const SPEC: Record<string, [check: number, blocks: number[]][]> = {
  // Data bytes of each block, versions 1 to 10, from table 9 of the standard.
  M: [
    [10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]],
    [22, [38, 38, 39, 39]], [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]],
  ],
  L: [
    [7, [19]], [10, [34]], [15, [55]], [20, [80]], [26, [108]], [18, [68, 68]], [20, [78, 78]], [24, [97, 97]], [30, [116, 116]],
    [18, [68, 68, 69, 69]],
  ],
};
/** Format words of the standard, annex C, as printed there. */
const FORMATS: Record<string, string[]> = {
  L: ['111011111000100', '111001011110011', '111110110101010', '111100010011101', '110011000101111', '110001100011000', '110110001000001', '110100101110110'],
  M: ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'],
};
const VERSIONS: Record<number, string> = { 7: '000111110010010100', 8: '001000010110111100', 9: '001001101010011001', 10: '001010010011010011' };
const CENTRES = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function read(m: QrMatrix) {
  const size = m.length;
  const version = (size - 17) / 4;
  const at = (x: number, y: number) => (m[y][x] ? '1' : '0');

  const first = [0, 1, 2, 3, 4, 5, 7, 8].map((x) => at(x, 8)).join('') + [7, 5, 4, 3, 2, 1, 0].map((y) => at(8, y)).join('');
  const second = Array.from({ length: 7 }, (_, i) => at(8, size - 1 - i)).join('') + Array.from({ length: 8 }, (_, i) => at(size - 8 + i, 8)).join('');
  expect(second).toBe(first);
  const level = Object.keys(FORMATS).find((name) => FORMATS[name].includes(first))!;
  const mask = FORMATS[level].indexOf(first);

  if (version >= 7) {
    let word = '';
    for (let i = 17; i >= 0; i--) word += at(size - 11 + (i % 3), Math.floor(i / 3));
    expect(word).toBe(VERSIONS[version]);
    let twin = '';
    for (let i = 17; i >= 0; i--) twin += at(Math.floor(i / 3), size - 11 + (i % 3));
    expect(twin).toBe(word);
  }

  const used = (x: number, y: number) => {
    if (x === 6 || y === 6) return true;
    if (x < 9 && y < 9) return true;
    if (x > size - 9 && y < 9) return true;
    if (x < 9 && y > size - 9) return true;
    if (version >= 7 && ((x > size - 12 && y < 6) || (y > size - 12 && x < 6))) return true;
    const c = CENTRES[version - 1];
    const far = c[c.length - 1];
    return c.some((cx) => c.some((cy) => {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === far) || (cx === far && cy === 6)) return false;
      return Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2;
    }));
  };
  const flipped = (i: number, j: number) => {
    const rules = [(i + j) % 2, i % 2, j % 3, (i + j) % 3, (Math.floor(i / 2) + Math.floor(j / 3)) % 2, ((i * j) % 2) + ((i * j) % 3),
      (((i * j) % 2) + ((i * j) % 3)) % 2, (((i + j) % 2) + ((i * j) % 3)) % 2];
    return rules[mask] === 0;
  };
  const bits: number[] = [];
  const columns = Array.from({ length: size }, (_, i) => i).filter((x) => x !== 6).reverse();
  for (let pair = 0; pair < columns.length; pair += 2) {
    for (let step = 0; step < size; step++) {
      const y = (pair / 2) % 2 ? step : size - 1 - step;
      for (const x of [columns[pair], columns[pair + 1]]) if (!used(x, y)) bits.push(Number(m[y][x] !== flipped(y, x)));
    }
  }
  const words = Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

  const [check, sizes] = SPEC[level][version - 1];
  expect(words.length).toBe(sizes.reduce((n, s) => n + s + check, 0));
  const blocks: number[][] = sizes.map(() => []);
  let next = 0;
  for (let i = 0; i < Math.max(...sizes); i++) sizes.forEach((s, b) => i < s && blocks[b].push(words[next++]));
  const data = blocks.flat();
  for (let i = 0; i < check; i++) blocks.forEach((block) => block.push(words[next++]));
  blocks.forEach((block) => expect(damaged(block, check)).toBe(false));

  const stream = data.map((w) => w.toString(2).padStart(8, '0')).join('');
  expect(stream.slice(0, 4)).toBe('0100');
  const width = version < 10 ? 8 : 16;
  const length = parseInt(stream.slice(4, 4 + width), 2);
  const bytes = Array.from({ length }, (_, i) => parseInt(stream.slice(4 + width + i * 8, 12 + width + i * 8), 2));
  return { version, level, mask, text: new TextDecoder().decode(new Uint8Array(bytes)) };
}

/** Multiplies the slow way, without tables. */
function times(a: number, b: number): number {
  let out = 0;
  for (let x = a, y = b; y; y >>= 1) {
    if (y & 1) out ^= x;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  return out;
}

/** A block is whole when it is zero at every root of the generator. */
function damaged(block: number[], check: number): boolean {
  let root = 1;
  for (let i = 0; i < check; i++) {
    if (block.reduce((sum, word) => times(sum, root) ^ word, 0) !== 0) return true;
    root = times(root, 2);
  }
  return false;
}

describe('QR codes', () => {
  it('computes the check bytes of the worked example', () => {
    const data = Uint8Array.from([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]);
    expect([...checkBytes(data, 10)]).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('can be read back at every length', () => {
    const seen = new Set<string>();
    for (let n = 1; n <= 271; n++) {
      const text = Array.from({ length: n }, (_, i) => String.fromCharCode(33 + ((i * 7 + n * 13) % 94))).join('');
      const { version, level, text: back } = read(qrCode(text));
      expect(back).toBe(text);
      seen.add(`${level}${version}`);
    }
    for (let v = 1; v <= 10; v++) expect(seen).toContain(`M${v}`);
    expect(seen).toContain('L10');
  });

  it('keeps Arabic letters', () => {
    expect(read(qrCode('https://example.org/لوحة')).text).toBe('https://example.org/لوحة');
  });

  it('uses every mask at some time', () => {
    const masks = new Set(Array.from({ length: 150 }, (_, i) => read(qrCode(`https://example.org/s/${i * 7919}`)).mask));
    expect(masks.size).toBeGreaterThan(5);
  });

  it('refuses text that does not fit', () => {
    expect(() => qrCode('a'.repeat(272))).toThrow(RangeError);
  });

  it('draws rows as runs of squares', () => {
    expect(qrPath([[true, true, false], [false, true, true], [false, false, false]])).toBe('M0 0h2v1h-2zM1 1h2v1h-2z');
  });
});
