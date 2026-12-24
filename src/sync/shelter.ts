import type { Editor } from '@/editor/store';
import { DeviceVault, getBoard, removeBoard, writeBoard } from './idb';
import { ifFree } from './locks';
import { rowsFromEditor } from './places';
import { commitEdits, type Edit } from './replica';
import { newPushId, type Slice, type StoredBoard } from './slice';
import { MemoryVault } from './vault';

/** Changes with everything another tab may do to the rows of a board. */
const stampOf = ({ updatedAt, since, unsent, link }: StoredBoard) => [updatedAt, since, unsent, link].join('/');

/**
 * Keeps the work of one tab in memory while the device takes nothing more, and
 * brings it back afterwards. The device may refuse one tab and still serve
 * another one, so rows that somebody else went on with are never thrown away.
 */
export class Shelter {
  private static readonly known = new WeakMap<MemoryVault, Shelter>();

  /** `left`: what the rows on the device looked like when this tab left them, null when there are none of ours. */
  private constructor(
    readonly vault: MemoryVault,
    private left: string | null = null,
  ) {
    Shelter.known.set(vault, this);
  }

  /** For a board that is in memory already. Opened again on the same page, it goes on in the shelter it had. */
  static of = (vault: MemoryVault): Shelter => Shelter.known.get(vault) ?? new Shelter(vault);

  /** For a tab that has just been refused. `stored`: what the device still has, if it can be read. */
  static open(stored: Slice | null, editor: Editor, board: StoredBoard): Shelter {
    const rows = stored ?? rowsFromEditor(editor, board);
    const left = stored && stampOf(stored.board);
    // For the server this is somebody else than the tabs that share the device copy.
    // Only a push without an answer needs the old name, or it would be stored twice.
    if (!rows.board.sending) rows.setBoard({ client: newPushId() });
    return new Shelter(new MemoryVault(board.key, rows), left);
  }

  /** The server has everything. The rows here are older than that; opened again, they could undo later changes. */
  async clear(): Promise<void> {
    if (this.left === null) return;
    const { key } = this.vault;
    await ifFree(key, async () => {
      const board = await getBoard(key);
      if (board && stampOf(board) === this.left) await removeBoard(key);
      this.left = null;
    });
  }

  /** Fails with a StorageError while the device still refuses. `key`: where the board is now. */
  async back(key = this.vault.key): Promise<void> {
    const { slice, files } = this.vault.content;
    const waiting = await this.vault.uploads();
    const board = await getBoard(key);
    if (key === this.vault.key && (!board || stampOf(board) === this.left)) return writeBoard(slice, files, waiting);

    // Another tab went on with it: what was done here is added like the edits of any tab.
    const device = new DeviceVault(key);
    await device.addFiles(files.filter((file) => waiting.includes(file.id)), true);
    const edits: Edit[] = [...slice.pending].flatMap(([id, { base }]) => {
      const el = slice.els.get(id);
      return el ? [{ el, seen: base ?? undefined }] : [];
    });
    const { title, titleBase, settings, settingsBase } = slice.board;
    await device.update(edits.map(({ el }) => el.id), (s) => {
      commitEdits(s, edits, {
        ...(titleBase !== null && { title: { to: title, seen: titleBase } }),
        ...(settingsBase && { settings: { to: settings, seen: settingsBase } }),
      }, Date.now());
    });
  }
}
