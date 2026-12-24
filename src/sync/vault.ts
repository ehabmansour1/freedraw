import type { FileData } from '@/engine/types';
import type { Need, Slice } from './slice';
import { Slice as BoardSlice, type StoredBoard } from './slice';

/** Where one board lives on this device. */
export interface Vault {
  readonly key: string;
  /**
   * Reads the needed rows, lets `work` decide and writes what it touched, as
   * one step that no other tab can interrupt. `work` must not wait for anything.
   * Returns null when the board is not here (any more).
   */
  update<T>(need: Need, work: (slice: Slice) => T): Promise<T | null>;
  /** Pictures. New ones wait for their upload. */
  files(ids: readonly string[]): Promise<FileData[]>;
  addFiles(files: readonly FileData[], upload: boolean): Promise<void>;
  uploads(): Promise<string[]>;
  uploaded(id: string): Promise<void>;
  /** All pictures wait for their upload again: the server they had been sent to does not have them any more. */
  resendFiles(): Promise<void>;
}

/** The device has no room left, or does not let this page store anything. */
export class StorageError extends Error {}

/**
 * Keeps a board in memory: for browsers without storage, for frames on other
 * sites, and as the way out when the device is full.
 */
export class MemoryVault implements Vault {
  private readonly pictures = new Map<string, FileData>();
  private readonly waiting = new Set<string>();

  constructor(
    readonly key: string,
    private readonly rows: Slice,
  ) {}

  static of(board: StoredBoard): MemoryVault {
    return new MemoryVault(board.key, new BoardSlice(board, new Map(), new Map()));
  }

  async update<T>(_need: Need, work: (slice: Slice) => T): Promise<T | null> {
    return work(this.rows);
  }

  /** Everything, for the way back to the device. */
  get content(): { slice: Slice; files: FileData[] } {
    return { slice: this.rows, files: [...this.pictures.values()] };
  }

  async files(ids: readonly string[]) {
    return ids.flatMap((id) => this.pictures.get(id) ?? []);
  }

  async addFiles(files: readonly FileData[], upload: boolean) {
    for (const file of files) {
      if (upload && !this.pictures.has(file.id)) this.waiting.add(file.id);
      this.pictures.set(file.id, file);
    }
  }

  async uploads() {
    return [...this.waiting];
  }

  async uploaded(id: string) {
    this.waiting.delete(id);
  }

  async resendFiles() {
    for (const id of this.pictures.keys()) this.waiting.add(id);
  }
}
