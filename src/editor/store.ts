import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { bakeLine } from '@/engine/connect';
import { mirrorCamera, mirrored, mirrorEl } from '@/engine/mirror';
import { DEFAULT_STYLE } from '@/engine/theme';
import { mergeEl } from '@/sync/merge';
import type {
  Align, Box, Camera, DocSettings, El, FileData, FontKey, Head, Lang, LineKind, PenMode, Pt,
  Routing, Scene, ShapeKind, Style, Theme,
} from '@/engine/types';

/**
 * Editor state. One store per open board.
 *
 * Everything the editor and its tools touch is in VIEW space: `els(state)`
 * returns the visible elements, already mirrored when the board is shown in
 * its other language, and every action accepts view-space elements. Only this
 * file knows about BASE space (what is stored and synced).
 */

export type Tool =
  | 'select' | 'lasso' | 'hand' | 'shape' | 'note' | 'text' | 'pen' | 'line' | 'eraser' | 'frame' | 'laser';

export type TextField = 'title' | 'body' | 'tag' | 'text' | 'label' | 'badge' | 'cell';

export interface EditingTarget {
  id: string;
  field: TextField;
  /** Milestone id in a timeline, "row,column" in a table. */
  item?: string;
}

/** What new elements look like. The style panel edits this when nothing is selected. */
export interface Brush extends Style {
  shape: ShapeKind;
  penMode: PenMode;
  penColor: string;
  penWidth: number;
  lineKind: LineKind;
  routing: Routing;
  startHead: Head;
  endHead: Head;
  font: FontKey;
  fontSize: number;
  align: Align;
}

/** How an AI app takes part in what others see. Only the server writes this, see src/server/mcp/live.ts. */
export interface Cue {
  /** "Look here": whoever goes along with it is brought to this part of the board, in BASE space. */
  look?: { key: number; box: Box };
  /** For the owner's running presentation: next, back, first, last, end, or the id of a slide. */
  turns?: { key: number; to: string }[];
}

export interface Peer extends Cue {
  id: string;
  name: string;
  color: string;
  /** View-independent: base-space cursor. */
  cursor: Pt | null;
  selection: string[];
  seen: number;
}

export type Mode = 'edit' | 'view' | 'present';
export type SaveStatus = 'local' | 'saving' | 'saved' | 'offline' | 'error';

interface HistoryEntry {
  before: Record<string, El | null>;
  after: Record<string, El | null>;
}

export interface EditorState {
  title: string;
  settings: DocSettings;
  /** BASE space, tombstones included. Read through els(), not directly. */
  base: Record<string, El>;
  files: Record<string, FileData>;

  viewLang: Lang;
  theme: Theme;
  camera: Camera;
  /** CSS pixels of the canvas. */
  viewport: { w: number; h: number };
  mode: Mode;
  tool: Tool;
  /** Keep the tool after drawing one element. */
  toolLocked: boolean;
  brush: Brush;
  selection: string[];
  editing: EditingTarget | null;
  /** Live marquee, view space. */
  marquee: Box | null;
  /** Alignment guides while dragging: x lines and y lines, view space. */
  guides: { x: number[]; y: number[] };
  snap: boolean;
  /** Hidden panels for a clean canvas. */
  zen: boolean;
  peers: Peer[];
  save: SaveStatus;
  /** Matches of the board search; the active one is ringed. */
  found: { ids: string[]; active: number };
  canUndo: boolean;
  canRedo: boolean;
  /** Bumps when settings or title change locally, for the sync engine. */
  metaRev: number;
}

export interface EditorActions {
  /** Creates or replaces elements (view space). One undo step, unless in a gesture. */
  put(els: El[]): void;
  /** Patches elements by id. */
  patch(ids: string[], change: Partial<El> | ((el: El) => Partial<El> | null)): void;
  remove(ids: string[]): void;
  /** Between begin and end every change is one undo step. abort() rolls it back. */
  begin(): void;
  end(): void;
  abort(): void;
  undo(): void;
  redo(): void;

  addFile(file: FileData): void;
  setTitle(title: string): void;
  setSettings(patch: Partial<DocSettings>): void;
  /** Switches the board language; the layout mirrors and the camera follows. */
  setViewLang(lang: Lang): void;

  select(ids: string[]): void;
  setTool(tool: Tool, opts?: { lock?: boolean }): void;
  setBrush(patch: Partial<Brush>): void;
  setCamera(camera: Camera): void;
  zoomAt(factor: number, screen: Pt): void;
  /** z-order of the selection. */
  reorder(ids: string[], to: 'front' | 'back' | 'forward' | 'backward' | { above: string }): void;
  /** Next z key above everything. */
  topZ(count?: number): string[];

  /** Loads a whole board and clears the history. */
  load(scene: Scene): void;
  /** Merges elements that came from another device (BASE space). No undo step. */
  receive(els: El[], meta?: { title?: string; settings?: DocSettings }): void;
  /** Everything else that needs no logic. */
  set(patch: Partial<Omit<EditorState, 'base' | 'canUndo' | 'canRedo' | 'metaRev'>>): void;
}

export type Editor = StoreApi<EditorState & EditorActions>;

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;

export const DEFAULT_SETTINGS: DocSettings = { baseLang: 'ar', paper: 'dots', statusNames: {} };

export const DEFAULT_BRUSH: Brush = {
  ...DEFAULT_STYLE,
  shape: 'rect',
  penMode: 'pen',
  penColor: DEFAULT_STYLE.stroke,
  penWidth: 4,
  lineKind: 'flow',
  routing: 'curve',
  startHead: 'none',
  endHead: 'arrow',
  font: 'hand',
  fontSize: 22,
  align: 'center',
};

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
export const newSeed = () => (Math.random() * 2 ** 31) | 0;
const newNonce = () => (Math.random() * 2 ** 31) | 0;

export const isMirrored = (s: EditorState) => s.viewLang !== s.settings.baseLang;

const byZ = (a: El, b: El) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1);

const listCache = new WeakMap<Record<string, El>, { plain?: El[]; flipped?: El[] }>();

/** Visible elements in view space, bottom to top. Cached per document version. */
export function els(s: EditorState): El[] {
  let c = listCache.get(s.base);
  if (!c) listCache.set(s.base, (c = {}));
  const flip = isMirrored(s);
  const hit = flip ? c.flipped : c.plain;
  if (hit) return hit;
  const list = Object.values(s.base).filter((e) => !e.deleted).sort(byZ);
  if (flip) return (c.flipped = list.map(mirrored));
  return (c.plain = list);
}

/** Ids also come from other people, and every plain object already has something called `constructor`. */
const lookup = (base: Record<string, El>, id: string): El | undefined => (Object.hasOwn(base, id) ? base[id] : undefined);

/** One element in view space. */
export function getEl(s: EditorState, id: string): El | undefined {
  const e = lookup(s.base, id);
  if (!e || e.deleted) return undefined;
  return isMirrored(s) ? mirrored(e) : e;
}

const NONE: El[] = [];
const selectedCache = new WeakMap<El[], { selection: string[]; list: El[] }>();

/** The selected elements, bottom to top. Remembered, because the tools, the panels and the menus all ask on every change. */
export const selected = (s: EditorState): El[] => {
  if (!s.selection.length) return NONE;
  const all = els(s);
  const known = selectedCache.get(all);
  if (known?.selection === s.selection) return known.list;
  const ids = new Set(s.selection);
  const list = all.filter((e) => ids.has(e.id));
  selectedCache.set(all, { selection: s.selection, list });
  return list;
};

/** The board as a file, a snapshot or an export input (BASE space). */
export function toScene(s: EditorState): Scene {
  const elements = Object.values(s.base).filter((e) => !e.deleted).sort(byZ);
  const used = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.fileId] : [])));
  const files = Object.fromEntries(Object.entries(s.files).filter(([id]) => used.has(id)));
  return { format: 'freedraw', v: 1, title: s.title, settings: s.settings, elements, files };
}

/** True when `a` wins over `b`: the higher version, then the lower nonce. */
export const wins = (a: El, b: El | undefined) =>
  !b || a.version > b.version || (a.version === b.version && a.nonce < b.nonce);

const HISTORY_LIMIT = 200;

export function createEditor(scene?: Scene, init?: Partial<EditorState>): Editor {
  let past: HistoryEntry[] = [];
  let future: HistoryEntry[] = [];
  /** First-seen state of every element touched by the current gesture. */
  let gesture: Record<string, El | null> | null = null;

  return createStore<EditorState & EditorActions>()((set, get) => {
    const settings = scene?.settings ?? DEFAULT_SETTINGS;

    /** Writes base-space elements, stamping versions, and records history. */
    function write(next: El[], record = true) {
      if (!next.length) return;
      const base = { ...get().base };
      const before: Record<string, El | null> = {};
      const after: Record<string, El | null> = {};
      const now = Date.now();
      for (const el of next) {
        const old = base[el.id];
        const stamped = { ...el, version: (old?.version ?? 0) + 1, nonce: newNonce(), updated: now } as El;
        // The same element twice in one call is still one change.
        if (!(el.id in before)) before[el.id] = old ?? null;
        after[el.id] = stamped;
        base[el.id] = stamped;
      }
      if (!record) return set({ base });
      if (gesture) {
        for (const id in before) if (!(id in gesture)) gesture[id] = before[id];
        return set({ base });
      }
      commit({ before, after });
      set({ base, canUndo: true, canRedo: false });
    }

    function commit(entry: HistoryEntry) {
      past.push(entry);
      if (past.length > HISTORY_LIMIT) past.shift();
      future = [];
    }

    /**
     * Goes from one side of a history entry to the other as a new change, so it
     * also syncs. Only the fields that differ between the two sides are written:
     * undoing my move must not undo the title somebody else typed meanwhile, nor
     * bring back an element they deleted.
     */
    function restore(from: Record<string, El | null>, to: Record<string, El | null>) {
      const { base, selection } = get();
      const next = Object.entries(to).flatMap(([id, el]) => {
        const cur = base[id];
        if (!el) return cur ? [{ ...cur, deleted: true } as El] : [];
        if (!cur) return [el];
        const old = from[id];
        if (!old) return [{ ...cur, deleted: false } as El];
        // Merged like any other two copies: cells, rows and milestones of others stay, and a table stays whole.
        return [{ ...mergeEl(old, el, cur), deleted: old.deleted === el.deleted ? cur.deleted : el.deleted } as El];
      });
      write(next, false);
      const now = get().base;
      set({ selection: selection.filter((id) => now[id] && !now[id].deleted), editing: null });
    }

    const toBase = (el: El): El => (isMirrored(get()) ? mirrorEl(el) : el);

    return {
      title: scene?.title ?? '',
      settings,
      base: Object.fromEntries((scene?.elements ?? []).map((e) => [e.id, e])),
      files: scene?.files ?? {},
      viewLang: settings.baseLang,
      theme: 'light',
      camera: { x: 0, y: 0, z: 1 },
      viewport: { w: 1, h: 1 },
      mode: 'edit',
      tool: 'select',
      toolLocked: false,
      brush: DEFAULT_BRUSH,
      selection: [],
      editing: null,
      marquee: null,
      guides: { x: [], y: [] },
      snap: true,
      zen: false,
      peers: [],
      save: 'local',
      found: { ids: [], active: 0 },
      canUndo: false,
      canRedo: false,
      metaRev: 0,
      ...init,

      put: (list) => write(list.map(toBase)),

      patch(ids, change) {
        const s = get();
        const next: El[] = [];
        for (const id of ids) {
          const el = getEl(s, id);
          if (!el) continue;
          const p = typeof change === 'function' ? change(el) : change;
          if (p) next.push(toBase({ ...el, ...p } as El));
        }
        write(next);
      },

      remove(ids) {
        const { base, selection } = get();
        const gone = new Set(ids);
        /** The next frame around that stays: what lay in a card on a slide lies on the slide now. */
        const around = (frame: string | null): string | null => {
          const seen = new Set<string>();
          for (let id = frame; id && base[id] && !base[id].deleted && !seen.has(id); id = base[id].frame) {
            if (!gone.has(id)) return id;
            seen.add(id);
          }
          return null;
        };
        const next: El[] = ids.flatMap((id) => (base[id] && !base[id].deleted ? [{ ...base[id], deleted: true } as El] : []));
        // Lines keep their place when what they pointed at disappears.
        for (const el of Object.values(base)) {
          if (el.deleted || gone.has(el.id)) continue;
          const loose = el.type === 'line' && ((el.start && gone.has(el.start.id)) || (el.end && gone.has(el.end.id)));
          const orphan = el.frame && gone.has(el.frame);
          if (!loose && !orphan) continue;
          // Bound ends are computed while drawing, so fix them in place first.
          const c = { ...(loose && el.type === 'line' ? bakeLine(el, (id) => lookup(base, id), (id) => gone.has(id)) : el) } as El;
          if (orphan) c.frame = around(el.frame);
          if (c.type === 'line') {
            if (c.start && gone.has(c.start.id)) c.start = null;
            if (c.end && gone.has(c.end.id)) c.end = null;
          }
          next.push(c);
        }
        write(next);
        set({ selection: selection.filter((id) => !gone.has(id)), editing: null });
      },

      begin() {
        gesture ??= {};
      },
      end() {
        const g = gesture;
        gesture = null;
        if (!g || !Object.keys(g).length) return;
        const { base } = get();
        const after: Record<string, El | null> = {};
        const before: Record<string, El | null> = {};
        for (const id in g) {
          // Created and thrown away inside one gesture: nothing to undo.
          if (!g[id] && base[id]?.deleted) continue;
          before[id] = g[id];
          after[id] = base[id] ?? null;
        }
        if (!Object.keys(after).length) return;
        commit({ before, after });
        set({ canUndo: true, canRedo: false });
      },
      abort() {
        const g = gesture;
        gesture = null;
        if (g && Object.keys(g).length) restore(get().base, g);
      },

      undo() {
        if (gesture) get().end();
        const h = past.pop();
        if (!h) return;
        future.push(h);
        restore(h.after, h.before);
        set({ canUndo: past.length > 0, canRedo: true });
      },
      redo() {
        if (gesture) get().end();
        const h = future.pop();
        if (!h) return;
        past.push(h);
        restore(h.before, h.after);
        set({ canUndo: true, canRedo: future.length > 0 });
      },

      addFile: (file) => set((s) => ({ files: { ...s.files, [file.id]: file } })),
      setTitle: (title) => set((s) => ({ title, metaRev: s.metaRev + 1 })),
      setSettings(p) {
        const s = get();
        const next = { ...s.settings, ...p };
        // The base language is fixed once there is content: changing it would flip the board.
        if (Object.values(s.base).some((e) => !e.deleted)) next.baseLang = s.settings.baseLang;
        set({ settings: next, metaRev: s.metaRev + 1 });
      },

      setViewLang(viewLang) {
        const s = get();
        if (viewLang === s.viewLang) return;
        set({ viewLang, camera: mirrorCamera(s.camera, s.viewport.w), marquee: null, guides: { x: [], y: [] }, editing: null });
      },

      select: (selection) => set({ selection }),
      setTool: (tool, o) =>
        set((s) => ({ tool, toolLocked: o?.lock ?? false, editing: null, selection: tool === 'select' || tool === 'hand' ? s.selection : [] })),
      setBrush: (p) => set((s) => ({ brush: { ...s.brush, ...p } })),
      setCamera: (camera) => set({ camera }),

      zoomAt(factor, p) {
        const { camera: c } = get();
        const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.z * factor));
        set({ camera: { x: c.x + p.x / c.z - p.x / z, y: c.y + p.y / c.z - p.y / z, z } });
      },

      reorder(ids, to) {
        const { base } = get();
        const list = Object.values(base).filter((e) => !e.deleted).sort(byZ);
        const move = new Set(ids);
        const picked = list.filter((e) => move.has(e.id));
        const rest = list.filter((e) => !move.has(e.id));
        if (!picked.length || !rest.length) return;
        let at: number;
        if (to === 'front') at = rest.length;
        else if (to === 'back') at = 0;
        else if (typeof to === 'object') at = rest.findIndex((e) => e.id === to.above) + 1;
        else {
          const edge = to === 'forward' ? picked[picked.length - 1] : picked[0];
          const below = rest.filter((e) => byZ(e, edge) < 0).length;
          at = Math.min(rest.length, Math.max(0, below + (to === 'forward' ? 1 : -1)));
        }
        const all = [...rest.slice(0, at), ...picked, ...rest.slice(at)];
        // Already there: an undo step that changes nothing would only confuse.
        if (all.every((e, i) => e === list[i])) return;
        const lo = rest[at - 1]?.z ?? null;
        const hi = rest[at]?.z ?? null;
        if (lo === null || hi === null || lo < hi) {
          const keys = generateNKeysBetween(lo, hi, picked.length);
          return write(picked.map((e, i) => ({ ...e, z: keys[i] })));
        }
        // Two devices picked the same key: there is no room between, so renumber.
        const keys = generateNKeysBetween(null, null, all.length);
        write(all.map((e, i) => ({ ...e, z: keys[i] })));
      },

      topZ(count = 1) {
        let top: string | null = null;
        for (const e of Object.values(get().base)) if (top === null || e.z > top) top = e.z;
        return count === 1 ? [generateKeyBetween(top, null)] : generateNKeysBetween(top, null, count);
      },

      load(next) {
        past = [];
        future = [];
        gesture = null;
        set({
          title: next.title,
          settings: next.settings,
          base: Object.fromEntries(next.elements.map((e) => [e.id, e])),
          files: next.files,
          viewLang: next.settings.baseLang,
          selection: [],
          editing: null,
          canUndo: false,
          canRedo: false,
        });
      },

      receive(list, meta) {
        const s = get();
        const base = { ...s.base };
        let changed = false;
        for (const el of list) {
          if (!wins(el, base[el.id])) continue;
          base[el.id] = el;
          changed = true;
        }
        const patch: Partial<EditorState> = {};
        if (changed) {
          patch.base = base;
          patch.selection = s.selection.filter((id) => base[id] && !base[id].deleted);
        }
        if (meta?.title !== undefined && meta.title !== s.title) patch.title = meta.title;
        if (meta?.settings) patch.settings = meta.settings;
        if (Object.keys(patch).length) set(patch);
      },

      set: (p) => set(p),
    };
  });
}
