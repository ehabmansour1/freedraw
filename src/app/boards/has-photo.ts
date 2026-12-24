/**
 * Whether the picture of a board shows a photo. On a dark desk the pictures are
 * turned from white paper to dark paper, and a photo would become a negative.
 *
 * Seen from far away a drawing is nearly all paper: its lines are thin and its
 * fills are pale. Only something like a photo has whole dark areas.
 */

const W = 40;
const H = 25;
/** Darker than the middle grey … */
const DARK = 0.5 * 255;
/** … on this much of the picture. Drawings stay below half a per cent, a photo has twenty. */
const SHARE = 0.02;

/** Red, green, blue and alpha of every pixel in a row, on white paper. */
export function hasDarkAreas(rgba: ArrayLike<number>): boolean {
  let dark = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114 < DARK) dark++;
  }
  return dark > (rgba.length / 4) * SHARE;
}

export function hasPhoto(img: HTMLImageElement): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  return hasDarkAreas(ctx.getImageData(0, 0, W, H).data);
}
