import { describe, expect, it } from 'vitest';
import { checkedSize, pictureSize } from '@/server/draw/size';

/** The size of a picture, read before it is unpacked. A file must not be able to say something else than what it holds. */

const bytes = (...parts: (number[] | string)[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p)));
const int16 = (v: number) => [v >> 8, v & 255];
const int32 = (v: number) => [...int16(v >>> 16), ...int16(v & 65_535)];
const png = (first: string, w: number, h: number) => bytes([0x89], 'PNG\r\n\x1a\n', int32(13), first, int32(w), int32(h), [8, 6, 0, 0, 0]);
const frame = (w: number, h: number) => [0xff, 0xc0, ...int16(11), 8, ...int16(h), ...int16(w), 1, 1, 0x11, 0];

describe('pictures', () => {
  it('tell their size', () => {
    expect(pictureSize(png('IHDR', 640, 480))).toEqual({ w: 640, h: 480 });
    expect(pictureSize(bytes([0xff, 0xd8], [0xff, 0xe0, ...int16(4), 0, 0], frame(300, 200)))).toEqual({ w: 300, h: 200 });
    expect(pictureSize(bytes('GIF89a', new Array<number>(40).fill(0)))).toBeNull();
  });

  it('cannot hide it', () => {
    // Another part in front of the real header, with a harmless size in it.
    expect(pictureSize(png('tEXt', 10, 10))).toBeNull();
    // Marks without a length: read as a segment, the two bytes behind one would lead past the real size.
    const trick = bytes([0xff, 0xd8], [0xff, 0x01], frame(30_000, 30_000), frame(10, 10));
    expect(pictureSize(trick)).toEqual({ w: 30_000, h: 30_000 });
    expect(pictureSize(bytes([0xff, 0xd8], [0xff, 0xd0], frame(30_000, 30_000)))).toEqual({ w: 30_000, h: 30_000 });
    expect(pictureSize(bytes([0xff, 0xd8], [0xff, 0x00], frame(10, 10)))).toBeNull();
    expect(checkedSize(trick)).toBeNull();
  });
});
