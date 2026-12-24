import { createCanvas, Path2D } from '@napi-rs/canvas';
import { qrCode, qrPath } from '@/board/qr';

/** Empty squares around the code, which readers need to find it. */
const QUIET = 4;
const SQUARE = 8;

/** The QR code of a link as a PNG in base64. */
export async function qrPicture(url: string): Promise<string> {
  const code = qrCode(url);
  const side = (code.length + QUIET * 2) * SQUARE;
  const canvas = createCanvas(side, side);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, side, side);
  context.scale(SQUARE, SQUARE);
  context.translate(QUIET, QUIET);
  context.fillStyle = '#1e1e1e';
  context.fill(new Path2D(qrPath(code)));
  return (await canvas.encode('png')).toString('base64');
}
