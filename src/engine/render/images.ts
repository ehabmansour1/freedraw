import { studio } from '../studio';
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
  private readonly images = new Map<string, { image: CanvasImageSource | null; done: Promise<void> }>();

  constructor(
    private readonly file: (id: string) => FileData | undefined,
    private readonly onLoad: () => void = () => {},
    /** Pixels that one picture may have. */
    private readonly most?: number,
  ) {}

  get(fileId: string): CanvasImageSource | null {
    return (this.images.get(fileId) ?? this.load(fileId))?.image ?? null;
  }

  /** Resolves when all these pictures can be drawn or have failed. Exports wait for it. */
  async ready(fileIds: Iterable<string>): Promise<void> {
    await Promise.all(Array.from(fileIds, (id) => (this.images.get(id) ?? this.load(id))?.done));
  }

  private load(fileId: string) {
    const file = this.file(fileId);
    if (!file) return undefined;
    const entry: { image: CanvasImageSource | null; done: Promise<void> } = { image: null, done: Promise.resolve() };
    entry.done = studio().picture(file.dataUrl, this.most).then(
      (image) => {
        entry.image = image;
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
