import { toScene, type Editor, type EditorState } from '@/editor/store';
import type { Pt } from '@/engine/types';
import { keepStorage } from '@/pwa/storage';
import { accountState, DEVICE, onAccountChange, scopeOf } from './account';
import { listen, tell, type Message } from './channel';
import { DeviceVault, NewerSchemaError, readBoard } from './idb';
import { watchPage } from './page';
import { PictureLoader, picturesIn } from './pictures';
import { findPlace, keepInMemory, nowStored, rowsFromEditor, type Place, type Wanted } from './places';
import { Portrait } from './portrait';
import { Remote } from './remote';
import { retryRefused } from './replica';
import { Shelter } from './shelter';
import { isUnsent, type StoredBoard } from './slice';
import { samePeers, Speaker } from './speaker';
import { saveStatus, troubleOf, type DeviceState, type NetState, type SyncState } from './status';
import { Tab, type Changed } from './tab';
import { thumbState } from './thumbs';
import type { Role } from './types';
import { MemoryVault, StorageError } from './vault';

export { BoardProblem, type Problem } from './places';
export type { SyncState, Trouble } from './status';

export interface SyncOptions extends Wanted {
  /** Shown to others on a shared board. */
  user?: { name: string } | null;
  /** A guest board moved to an account, maybe under another id. */
  onMoved?: (id: string) => void;
}

export interface SyncHandle {
  readonly role: Role;
  /** The same object until something in it changes. */
  readonly state: SyncState;
  subscribe(fn: () => void): () => void;
  /** Writes to the device and then tries to reach the server at once, whatever stopped it before. */
  flush(): Promise<void>;
  detach(): Promise<void>;
  /** False: going to another page would lose something, so ask first. What only waits to be stored is stored by detach(). */
  mayClose(): boolean;
  /** Base-space position of the pointer, null when it left the board. */
  sendCursor(p: Pt | null): void;
  /** Name others see from now on. */
  rename(name: string): void;
}

/** Commits while the pointer is down: often enough to lose little in a crash. */
const DRAWING_COMMIT = 400;
const DEVICE_RETRY = 60_000;
/** A tab hidden for longer may have been asleep and missed what the others said. */
const LONG_AWAY = 30_000;

/** Loads a board into the editor and keeps the two together until detach(). Throws BoardProblem when it cannot be opened. */
export async function attachSync(editor: Editor, o: SyncOptions): Promise<SyncHandle> {
  const place = await findPlace(o);
  const elements = (await place.vault.update('all', (s) => [...s.els.values()])) ?? [];
  const files = await place.vault.files(picturesIn(elements));
  const { title, settings } = place.board;
  o.signal?.throwIfAborted();
  editor.getState().load({ format: 'freedraw', v: 1, title, settings, elements, files: Object.fromEntries(files.map((f) => [f.id, f])) });
  return new Session(editor, place, o);
}

class Session implements SyncHandle {
  private board: StoredBoard;
  private device: DeviceState;
  private readonly tab: Tab;
  /** Both null for a guest board, which stays on this device. */
  private speaker: Speaker | null = null;
  private loader: PictureLoader | null = null;
  /** Holds the rows after the device has refused them. */
  private shelter: Shelter | null = null;
  private readonly portrait: Portrait;
  private net: NetState;
  private current: SyncState;
  private readonly watchers = new Set<() => void>();

  private readonly ends = new AbortController();
  private closed = false;
  private name: string;
  private pointerDown = false;
  private commitTimer?: ReturnType<typeof setTimeout>;
  private committedAt = 0;
  /** How long the last commit took. */
  private took = 0;
  private hiddenAt = 0;
  private deviceTried = 0;

  constructor(
    private readonly editor: Editor,
    place: Place,
    private readonly o: SyncOptions,
  ) {
    this.board = place.board;
    this.device = place.device;
    if (place.device === 'lost' && place.vault instanceof MemoryVault) this.shelter = Shelter.of(place.vault);
    this.name = o.user?.name ?? '';
    this.tab = new Tab(editor, place.vault, this.held);
    const { role, shareMode } = place.board;
    const unsent = isUnsent(place.board);
    // What was drawn before the link became one for looking only is still nowhere else.
    const stop = role === 'view' && unsent ? 'read_only' : null;
    this.net = { reach: 'ok', stop, unsent, refused: { invalid: 0, limit: 0 }, role, shareMode, assisted: false, peers: [] };
    this.portrait = this.sitForPortrait();
    this.connect();
    this.current = this.describe();
    this.editor.setState({ save: this.status(), peers: [] });
    this.watch();
    this.showPictures();
    if (this.speaker) {
      this.speaker.lead();
      tell({ type: 'ask', key: this.board.key }, this.hear);
    }
    void thumbState(place.board).then((state) => state === 'late' && !this.ends.signal.aborted && this.portrait.touch(), () => undefined);
  }

  /* ----------------------------------------------------------------- state */

  get role() {
    return this.net.role;
  }
  get state() {
    return this.current;
  }

  subscribe(fn: () => void) {
    this.watchers.add(fn);
    return () => void this.watchers.delete(fn);
  }

  private status = () => saveStatus(this.net, this.device, this.speaker !== null);

  private describe(): SyncState {
    const place = this.o.shareToken ? 'link' : this.speaker ? 'account' : 'device';
    const { role, shareMode } = this.net;
    return { place, role, shareMode, trouble: troubleOf(this.net, this.device, this.speaker !== null) };
  }

  /** Shows a change of the state everywhere. `mine`: this tab found it out, so the others have to hear it. */
  private setNet(patch: Partial<NetState>, mine = true) {
    this.net = { ...this.net, ...patch };
    if (mine && this.speaker?.leads && !(this.tab.vault instanceof MemoryVault)) tell({ type: 'net', key: this.board.key, net: this.net }, this.hear);
    if (this.closed) return;
    const s = this.editor.getState();
    const save = this.status();
    const peers = samePeers(s.peers, this.net.peers) ? s.peers : this.net.peers;
    if (save !== s.save || peers !== s.peers) this.editor.setState({ save, peers });
    // A message above the board moves it, which must not happen in the middle of a stroke.
    if (this.pointerDown) return;
    const next = this.describe();
    if (JSON.stringify(next) === JSON.stringify(this.current)) return;
    this.current = next;
    this.watchers.forEach((fn) => fn());
  }

  /** Points everything at the place where the board is stored now. */
  private connect() {
    this.speaker?.yield();
    this.speaker = this.loader = null;
    const { scope, id } = this.board;
    if (scope === DEVICE) return;
    const at = { id, token: this.o.shareToken };
    this.loader = new PictureLoader(at, (files) => this.tab.showFiles(files));
    this.speaker = new Speaker(new Remote(this.tab.vault, at), this.name, {
      key: () => this.board.key,
      client: () => this.board.client,
      vault: () => this.tab.vault,
      net: () => this.net,
      setNet: (patch) => this.setNet(patch),
      selection: () => this.editor.getState().selection,
      presenting: () => this.editor.getState().mode === 'present',
      received: (changed) => this.received(changed),
      settled: () => this.settled(),
      vanished: () => this.vanished(),
      failed: (error) => this.loseDevice(error),
    });
  }

  /* ---------------------------------------------------------------- events */

  private watch() {
    const { signal } = this.ends;
    watchPage({
      pointer: (down) => {
        this.pointerDown = down;
        if (down) return;
        // Runs after the tool has finished its own work on this event.
        queueMicrotask(() => void this.commit().then(() => this.tab.release()));
        this.setNet({}, false);
      },
      active: () => this.speaker?.wake(false),
      arrive: () => this.speaker?.wake(true),
      online: () => void this.speaker?.again(),
      leave: (closing) => void this.leave(closing),
      comeBack: () => this.comeBack(),
      mayClose: () => {
        const safe = this.isSafe();
        if (!safe) void this.commit();
        return safe;
      },
    }, signal);
    const stops = [this.editor.subscribe(this.changed), listen(this.hear), onAccountChange(this.accountChanged)];
    signal.addEventListener('abort', () => stops.forEach((stop) => stop()));
  }

  /** What is stored in this browser, or has reached the server, survives this page. */
  mayClose = () => !(this.tab.vault instanceof MemoryVault) || (this.speaker !== null && !this.net.unsent && !this.tab.dirty());
  private isSafe = () => !this.tab.dirty() && this.mayClose();

  /** Somebody is dragging it or typing in it here, so it must not change under their hands. */
  private held = (id: string): boolean => {
    const { editing, selection } = this.editor.getState();
    return editing?.id === id || (this.pointerDown && selection.includes(id));
  };

  private changed = (s: EditorState, before: EditorState) => {
    if (before.editing && !s.editing) void this.commit().then(() => this.tab.release());
    if (s.selection !== before.selection) this.speaker?.selected();
    if (s.base === before.base && s.title === before.title && s.settings === before.settings && s.files === before.files) return;
    if (this.commitTimer) return;
    // Thousands of elements that are dragged together take long to write, so that happens seldom until they are dropped.
    const pace = Math.min(5_000, Math.max(DRAWING_COMMIT, this.took * 20));
    const wait = this.pointerDown || s.editing ? Math.max(0, this.committedAt + pace - Date.now()) : 0;
    this.commitTimer = setTimeout(() => void this.commit(), wait);
  };

  private hear = (message: Message) => {
    if (message.type === 'list' || message.type === 'picture' || message.key !== this.board.key) return;
    if (message.type === 'moved') return void this.move(message.to);
    if (message.type === 'changed') {
      void this.pull(message.changed);
      return this.speaker?.sendSoon(false);
    }
    const leads = !!this.speaker?.leads;
    if (message.type === 'ask' && leads) {
      this.setNet({});
      // Whoever opens a board wants to see it as it is now.
      void this.speaker?.run(true);
    }
    if (message.type === 'net' && !leads) this.setNet(message.net, false);
  };

  private accountChanged = () => {
    const { account, expired } = accountState();
    if (this.net.stop === 'signed_out' && account && !expired && scopeOf(account) === this.board.scope) void this.speaker?.again();
  };

  private async leave(closing: boolean) {
    this.hiddenAt ||= Date.now();
    const { speaker } = this;
    if (speaker) speaker.remote.leaving = true;
    if (closing) speaker?.farewell();
    await this.commit();
    await speaker?.run(false);
    await this.portrait.make(true);
    // Another tab may take over. This one asks for its turn when it is shown again.
    if (document.hidden) speaker?.yield();
  }

  private comeBack() {
    const away = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
    this.hiddenAt = 0;
    if (away > LONG_AWAY) void this.pull('all');
    if (!this.speaker) return;
    this.speaker.remote.leaving = false;
    this.speaker.lead();
    this.speaker.wake(true);
  }

  /* ---------------------------------------------------------------- device */

  private async commit(): Promise<void> {
    clearTimeout(this.commitTimer);
    this.commitTimer = undefined;
    this.committedAt = Date.now();
    try {
      const changed = await this.tab.commit();
      this.took = Date.now() - this.committedAt;
      if (changed) this.stored(changed);
      else if (this.tab.dirty() && !this.commitTimer) await this.vanished();
    } catch (error) {
      await this.loseDevice(error);
      return this.commit();
    }
    if (this.device === 'lost' && Date.now() - this.deviceTried > DEVICE_RETRY) await this.regainDevice();
  }

  private stored(changed: Changed) {
    tell({ type: 'changed', key: this.board.key, changed }, this.hear);
    if (this.device === 'ok') void keepStorage();
    this.portrait.touch();
    this.speaker?.sendSoon(true);
    // Undo or an older version may bring back a picture this page has not loaded.
    const { base, files } = this.editor.getState();
    const isBlank = (id: string) => base[id]?.type === 'image' && !base[id].deleted && !files[base[id].fileId];
    if (changed.ids.some(isBlank)) this.showPictures();
  }

  private async pull(changed: Changed | 'all') {
    try {
      await this.tab.pull(changed);
    } catch (error) {
      await this.loseDevice(error);
    }
    this.showPictures();
  }

  private async received(changed: Changed | null) {
    if (!changed) return this.showPictures();
    await this.pull(changed);
    tell({ type: 'changed', key: this.board.key, changed }, this.hear);
    this.portrait.touch();
  }

  private settled() {
    const { invalid, limit } = this.net.refused;
    if (this.device === 'lost' && !invalid && !limit) void this.shelter?.clear().catch(() => undefined);
    void this.portrait.send();
  }

  /** The device refuses to store anything more. Drawing and sending go on from memory. */
  private async loseDevice(error: unknown) {
    if (!(error instanceof StorageError || error instanceof NewerSchemaError)) throw error;
    if (this.tab.vault instanceof MemoryVault) return;
    const rows = await readBoard(this.board.key).catch(() => null);
    this.shelter = Shelter.open(rows, this.editor, this.board);
    await this.useMemory(this.shelter.vault, true);
    this.device = error instanceof NewerSchemaError ? 'newer' : 'lost';
    // Somebody who leaves the board all the same finds it again, as long as this page is open.
    if (this.device === 'lost') keepInMemory(this.shelter.vault);
    this.deviceTried = Date.now();
    this.takeTurn();
    this.setNet({});
  }

  /** Whether this tab may speak depends on where its rows are. */
  private takeTurn() {
    this.speaker?.yield();
    this.speaker?.lead();
  }

  /** The rows are gone without a word: signed out or deleted in another tab. What is on the screen stays. */
  private async vanished(): Promise<void> {
    const { vault } = this.tab;
    // Unless the board just moved to an account: then the message about it is on its way.
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (this.tab.vault !== vault) return this.commit();
    await this.useMemory(new MemoryVault(this.board.key, rowsFromEditor(this.editor, this.board)), false);
    this.setNet({ stop: 'gone', unsent: true });
  }

  private async useMemory(memory: MemoryVault, upload: boolean) {
    await memory.addFiles(Object.values(this.editor.getState().files), upload);
    this.tab.vault = memory;
    this.speaker?.remote.use(memory);
  }

  private async regainDevice() {
    if (!(await this.leaveShelter(this.board.key))) return;
    const device = new DeviceVault(this.board.key);
    this.tab.vault = device;
    this.speaker?.remote.use(device);
    this.takeTurn();
    this.setNet({});
    // Another tab may have gone on with the rows here.
    await this.pull('all');
  }

  /** Brings what is only in memory to the device. False while that still fails. */
  private async leaveShelter(key: string): Promise<boolean> {
    this.deviceTried = Date.now();
    try {
      await this.shelter?.back(key);
    } catch (error) {
      if (error instanceof StorageError || error instanceof NewerSchemaError) return false;
      throw error;
    }
    this.shelter = null;
    this.device = 'ok';
    nowStored(this.board.key);
    return true;
  }

  /** The guest board went to an account, in this tab or in another one. */
  private async move(to: { key: string; scope: string; id: string }) {
    // Work that is only in this page has to come along first.
    if (this.shelter && !(await this.leaveShelter(to.key))) return;
    const newId = to.id !== this.board.id;
    this.board = { ...this.board, ...to, remote: true };
    this.tab.vault = new DeviceVault(to.key);
    this.connect();
    this.setNet({ role: 'owner', stop: null });
    if (newId) this.o.onMoved?.(to.id);
    await this.commit();
    await this.pull('all');
    this.speaker?.lead();
  }

  private showPictures() {
    const { base, files } = this.editor.getState();
    const missing = picturesIn(Object.values(base)).filter((id) => !files[id]);
    if (missing.length) void this.findPictures(missing).catch(() => {
      // A picture that cannot be stored is shown all the same and fetched again next time.
    });
  }

  private async findPictures(missing: string[]) {
    const found = Object.fromEntries((await this.tab.vault.files(missing)).map((f) => [f.id, f]));
    if (Object.keys(found).length) this.tab.showFiles(found);
    const rest = missing.filter((id) => !found[id]);
    if (rest.length) await this.loader?.load(this.tab.vault, rest);
  }

  private sitForPortrait() {
    return new Portrait({
      key: () => this.board.key,
      scene: () => toScene(this.editor.getState()),
      ready: () => !this.pointerDown && !this.o.memory && this.device === 'ok' && this.net.role !== 'view' && this.speaker?.leads !== false,
      remote: () => (this.speaker?.leads && !this.net.unsent && this.net.role !== 'view' && this.device === 'ok' ? this.speaker.remote : null),
      done: (rev) => {
        if (rev !== undefined) void this.tab.vault.update([], (s) => s.setBoard({ thumbRev: rev })).catch(() => undefined);
        tell({ type: 'picture', key: this.board.key });
      },
    });
  }

  /* ---------------------------------------------------------------- handle */

  sendCursor(p: Pt | null) {
    this.speaker?.point(p);
  }

  rename(name: string) {
    if (name === this.name) return;
    this.name = name;
    this.speaker?.rename(name);
  }

  async flush() {
    if (this.device === 'lost') await this.regainDevice();
    await this.commit();
    // Room may have come from another board, a version or a picture, of which this board hears nothing.
    if (this.speaker) await this.tab.vault.update('unsent', retryRefused).catch(() => null);
    const { speaker } = this;
    await speaker?.again();
    if (!speaker || speaker.leads) return;
    // Another window speaks for this board. Asked, it sends at once and tells how that went.
    tell({ type: 'ask', key: this.board.key }, this.hear);
    for (let i = 0; i < 30 && this.net.unsent && !this.net.stop; i++) await new Promise((resolve) => setTimeout(resolve, 100));
  }

  async detach() {
    if (this.ends.signal.aborted) return;
    this.ends.abort();
    await this.commit();
    this.closed = true;
    const { speaker, portrait } = this;
    if (speaker) speaker.remote.leaving = true;
    // The page may go on to another board; the rest finishes behind its back.
    void (async () => {
      await speaker?.run(false);
      await portrait.make(true);
      portrait.stop();
      speaker?.yield();
    })();
  }
}
