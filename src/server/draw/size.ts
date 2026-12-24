/**
 * Width and height a picture claims in its first bytes, before anything is
 * unpacked: a small file can hold a picture that would fill the whole memory.
 */
export function pictureSize(b: Uint8Array): { w: number; h: number } | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // The size stands in the first part, "IHDR". A file that begins with another one hides its real size.
  if (b.length > 24 && view.getUint32(0) === 0x89504e47) return view.getUint32(12) === 0x49484452 ? { w: view.getUint32(16), h: view.getUint32(20) } : null;
  if (b.length > 4 && view.getUint16(0) === 0xffd8) return jpegSize(view);
  if (b.length > 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) return webpSize(view);
  return null;
}

/** The size stands in the frame header, behind any number of other segments. */
function jpegSize(view: DataView): { w: number; h: number } | null {
  for (let at = 2; at + 9 < view.byteLength; ) {
    if (view.getUint8(at) !== 0xff) return null;
    const mark = view.getUint8(at + 1);
    if (mark === 0xff) {
      at++;
      continue;
    }
    if (mark === 0) return null;
    // These have no length behind them. Reading one all the same would lead to a size somebody made up.
    if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd7)) {
      at += 2;
      continue;
    }
    const isFrame = mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc;
    if (isFrame) return { w: view.getUint16(at + 7), h: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function webpSize(view: DataView): { w: number; h: number } | null {
  const int24 = (at: number) => view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getUint8(at + 2) << 16);
  switch (view.getUint32(12)) {
    case 0x56503820: // "VP8 "
      return { w: view.getUint16(26, true) & 0x3fff, h: view.getUint16(28, true) & 0x3fff };
    case 0x5650384c: {
      // "VP8L"
      const bits = view.getUint32(21, true);
      return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 0x56503858: // "VP8X"
      return { w: int24(24) + 1, h: int24(27) + 1 };
    default:
      return null;
  }
}

/** Some 160 MB once unpacked. Photos from a phone stay below it. */
const MAX_PIXELS = 40_000_000;

export function checkedSize(bytes: Uint8Array): { w: number; h: number } | null {
  const size = pictureSize(bytes);
  return size && size.w > 0 && size.h > 0 && size.w * size.h <= MAX_PIXELS ? size : null;
}
