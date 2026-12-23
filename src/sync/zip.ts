/** A small writer for ZIP files, for taking all boards along at once. */

export interface ZipEntry {
  name: string;
  data: Uint8Array<ArrayBuffer>;
  at: Date;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian fields of the given sizes. */
function fields(...values: [value: number, bytes: 2 | 4][]): Uint8Array<ArrayBuffer> {
  const out = new DataView(new ArrayBuffer(values.reduce((n, [, bytes]) => n + bytes, 0)));
  let at = 0;
  for (const [value, bytes] of values) {
    if (bytes === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += bytes;
  }
  return new Uint8Array(out.buffer);
}

const dosTime = (d: Date) => (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = (d: Date) => ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();

const VERSION = 20;
/** Names are UTF-8, so Arabic ones survive. */
const UTF8 = 0x800;
const DEFLATED = 8;

async function pack(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function zip(entries: ZipEntry[]): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, data, at } of entries) {
    const label = new TextEncoder().encode(name);
    const packed = await pack(data);
    const facts = fields(
      [VERSION, 2], [UTF8, 2], [DEFLATED, 2], [dosTime(at), 2], [dosDate(at), 2],
      [crc32(data), 4], [packed.length, 4], [data.length, 4], [label.length, 2], [0, 2],
    );
    parts.push(fields([0x04034b50, 4]), facts, label, packed);
    index.push(fields([0x02014b50, 4], [VERSION, 2]), facts, fields([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), label);
    offset += 4 + facts.length + label.length + packed.length;
  }
  const size = index.reduce((n, part) => n + part.length, 0);
  const end = fields([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [size, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}
