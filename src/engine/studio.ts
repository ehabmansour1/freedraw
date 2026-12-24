/**
 * What drawing needs from the place it runs in. A browser has all of it. The
 * server brings its own canvas and fonts, see server/draw/studio.ts.
 */
export interface Studio {
  canvas(): HTMLCanvasElement;
  path(d: string): Path2D;
  matrix(values: number[]): DOMMatrix;
  /** A picture that is ready to be drawn, made smaller when it has more pixels than `most`. */
  picture(dataUrl: string, most?: number): Promise<CanvasImageSource>;
  /** So many pixels all pictures of one drawing may have together. */
  pixels?: number;
  blob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob>;
  /** Bytes of a file in public/fonts. */
  font(file: string): Promise<Uint8Array>;
}

const browser: Studio = {
  canvas: () => document.createElement('canvas'),
  path: (d) => new Path2D(d),
  matrix: (values) => new DOMMatrix(values),
  async picture(dataUrl) {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    return image;
  },
  blob: (canvas, type, quality) =>
    new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), type, quality)),
  async font(file) {
    const res = await fetch(`/fonts/${file}`);
    if (!res.ok) throw new Error(String(res.status));
    return new Uint8Array(await res.arrayBuffer());
  },
};

let current = browser;
export const studio = (): Studio => current;
export function setStudio(other: Studio) {
  current = other;
}
