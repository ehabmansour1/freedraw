import type { Editor, EditorState } from '@/editor/store';
import type { DocSettings, El } from '@/engine/types';
import { equal, mergeSettings, mergeValue } from './merge';
import { combine, commitEdits, type Edit, type MetaEdit } from './replica';
import type { Vault } from './vault';

/**
 * Keeps one editor in step with the device copy of its board. For each element
 * it remembers the last copy both had in common, so that a change from another
 * tab or from the network merges with what is being drawn here right now.
 */

interface News {
  els: El[];
  /** Elements that are gone without a tombstone. */
  gone: string[];
  title: string;
  settings: DocSettings;
}

/** What other tabs have to look at again. */
export interface Changed {
  ids: string[];
  /** Title or settings. */
  meta: boolean;
}

const sameCopy = (a: El | undefined, b: El) => a?.version === b.version && a.nonce === b.nonce;

export class Tab {
  private seen: Record<string, El>;
  private seenTitle: string;
  private seenSettings: DocSettings;
  private readonly knownFiles: Set<string>;
  /** Copies for elements that are under the pointer or being typed in. */
  private readonly waiting = new Map<string, El>();
  /** Commits and arriving news take turns; see enqueue. */
  private queue: Promise<unknown> = Promise.resolve();

  /** `held`: somebody is dragging or editing this element, so it must not jump. */
  constructor(
    private readonly editor: Editor,
    public vault: Vault,
    private readonly held: (id: string) => boolean,
  ) {
    const s = editor.getState();
    this.seen = { ...s.base };
    this.seenTitle = s.title;
    this.seenSettings = s.settings;
    this.knownFiles = new Set(Object.keys(s.files));
  }

  /** The editor shows something the device does not have yet. */
  dirty(s: EditorState = this.editor.getState()): boolean {
    if (s.title !== this.seenTitle || s.settings !== this.seenSettings) return true;
    for (const id in s.files) if (!this.knownFiles.has(id)) return true;
    for (const id in s.base) if (s.base[id] !== this.seen[id]) return true;
    return false;
  }

  /** Writes everything new to the device. Resolves to what changed there, or null when nothing was new. */
  commit(): Promise<Changed | null> {
    return this.enqueue(async () => {
      const s = this.editor.getState();
      if (!this.dirty(s)) return null;
      const fresh = Object.values(s.files).filter((file) => !this.knownFiles.has(file.id));
      if (fresh.length) {
        await this.vault.addFiles(fresh, true);
        fresh.forEach((file) => this.knownFiles.add(file.id));
      }
      const edits: Edit[] = [];
      for (const id in s.base) if (s.base[id] !== this.seen[id]) edits.push({ el: s.base[id], seen: this.seen[id] });
      const meta: MetaEdit = {
        ...(s.title !== this.seenTitle && { title: { to: s.title, seen: this.seenTitle } }),
        ...(s.settings !== this.seenSettings && { settings: { to: s.settings, seen: this.seenSettings } }),
      };
      const news = await this.vault.update(edits.map(({ el }) => el.id), (slice) => {
        const els = commitEdits(slice, edits, meta, Date.now());
        return { els, gone: [], title: slice.board.title, settings: slice.board.settings };
      });
      if (!news) return null;
      for (const { el } of edits) {
        this.seen[el.id] = el;
        // The stored copy already contains it.
        this.waiting.delete(el.id);
      }
      if (meta.title) this.seenTitle = meta.title.to;
      if (meta.settings) this.seenSettings = meta.settings.to;
      this.adopt(news);
      return { ids: edits.map(({ el }) => el.id), meta: !!(meta.title || meta.settings) };
    });
  }

  /**
   * The device copy changed: another tab or the network wrote to it. Reading it
   * again is what keeps the order right; copies sent along could be older than
   * a commit that finished in between.
   */
  pull(changed: Changed | 'all'): Promise<void> {
    return this.enqueue(async () => {
      const news = await this.vault.update(changed === 'all' ? 'all' : changed.ids, (s): News => {
        const ids = changed === 'all' ? [...new Set([...Object.keys(this.seen), ...s.els.keys()])] : changed.ids;
        return {
          els: ids.map((id) => s.els.get(id)).filter((el) => el !== undefined),
          gone: ids.filter((id) => !s.els.has(id)),
          title: s.board.title,
          settings: s.board.settings,
        };
      });
      if (news) this.adopt(news);
    });
  }

  /** The pointer is up again: elements that waited may move now. */
  release(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.waiting.size) return;
      const els = [...this.waiting.values()];
      this.waiting.clear();
      this.adopt({ els, gone: [], title: this.seenTitle, settings: this.seenSettings });
    });
  }

  /** Pictures that are stored already and only have to be shown. */
  showFiles(files: EditorState['files']) {
    for (const id in files) this.knownFiles.add(id);
    this.editor.setState((s) => ({ files: { ...s.files, ...files } }));
  }

  /**
   * One at a time: what is read while a commit is still being written would
   * otherwise be compared with a copy that is older than both.
   */
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private adopt({ els, gone, title, settings }: News) {
    const s = this.editor.getState();
    const base = { ...s.base };
    let changed = false;
    for (const stored of els) {
      const { id } = stored;
      const shown = base[id];
      if (sameCopy(shown, stored)) {
        this.seen[id] = shown;
        continue;
      }
      if (shown && this.held(id)) {
        this.waiting.set(id, stored);
        continue;
      }
      base[id] = !shown || shown === this.seen[id] ? stored : combine(this.seen[id] ?? null, shown, stored);
      this.seen[id] = stored;
      changed = true;
    }
    for (const id of gone) {
      if (!base[id] || base[id] !== this.seen[id] || this.held(id)) continue;
      delete base[id];
      delete this.seen[id];
      changed = true;
    }
    const patch: Partial<EditorState> = {};
    if (changed) {
      patch.base = base;
      patch.selection = s.selection.filter((id) => base[id] && !base[id].deleted);
    }
    if (title !== this.seenTitle) {
      patch.title = mergeValue(this.seenTitle, s.title, title);
      this.seenTitle = title;
    }
    if (!equal(settings, this.seenSettings)) {
      patch.settings = s.settings === this.seenSettings ? settings : mergeSettings(this.seenSettings, s.settings, settings);
      this.seenSettings = settings;
    }
    if (Object.keys(patch).length) this.editor.setState(patch);
  }
}
