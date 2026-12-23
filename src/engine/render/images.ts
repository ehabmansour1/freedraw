import type { FileData } from '../types';

export interface ImageSource {
  /** The decoded picture, or null while it is not there yet. */
  get(fileId: string): CanvasImageSource | null;
}

/**
 * Decodes pictures in the background and calls `onLoad` when one can be drawn.
 * `file` looks the bytes up again every time, because on a shared board they
 * often arrive after the element that shows them.
 */
export class ImageCache implements ImageSource {
  private readonly images = new Map<string, { image: HTMLImageElement; ready: boolean; done: Promise<void> }>();

  constructor(
    private readonly file: (id: string) => FileData | undefined,
    private readonly onLoad: () => void = () => {},
  ) {}

  get(fileId: string): HTMLImageElement | null {
    const entry = this.images.get(fileId) ?? this.load(fileId);
    return entry?.ready ? entry.image : null;
  }

  /** Resolves when all these pictures can be drawn or have failed. Exports wait for it. */
  async ready(fileIds: Iterable<string>): Promise<void> {
    await Promise.all(Array.from(fileIds, (id) => (this.images.get(id) ?? this.load(id))?.done));
  }

  private load(fileId: string) {
    const file = this.file(fileId);
    if (!file) return undefined;
    const image = new Image();
    image.src = file.dataUrl;
    const entry = { image, ready: false, done: Promise.resolve() };
    entry.done = image.decode().then(
      () => {
        entry.ready = true;
        this.onLoad();
      },
      () => {
        // A damaged picture keeps its placeholder instead of being tried on every frame.
      },
    );
    this.images.set(fileId, entry);
    return entry;
  }
}
