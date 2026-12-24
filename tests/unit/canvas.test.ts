import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, makeEl } from '@/editor/actions';
import { contentBox, fitAll } from '@/editor/actions/camera';
import { insertScene, STEP } from '@/editor/actions/insert';
import { pastePoint } from '@/editor/clipboard';
import { renderCtx } from '@/editor/paint/context';
import type { Surface } from '@/editor/pointer/surface';
import { pointerPosition } from '@/editor/pointer/position';
import { createEditor, els, getEl, toScene, type Editor } from '@/editor/store';
import { follow, followed, linesAt, thicker } from '@/editor/tools/follow';
import { handTool } from '@/editor/tools/hand';
import { hitTop, pointedAt } from '@/editor/tools/pick';
import { selectTool } from '@/editor/tools/select';
import type { ToolEvent } from '@/editor/tools/types';
import { mapCamera } from '@/editor/ui/panels/minimap/map';
import { viewBox } from '@/editor/ui/panels/shared/camera';
import { openWell } from '@/editor/ui/shell/open-well';
import { boxContains } from '@/engine/geometry';
import { opsFor } from '@/engine/render';
import { bi } from '@/engine/theme';
import type { Box, El, Lang, LineEl, Pt, Scene } from '@/engine/types';

const LAPTOP = { w: 1440, h: 900 };
const PHONE = { w: 390, h: 844 };

/** Two boxes at opposite corners of an area of that size. */
function boardOf(w: number, h: number, baseLang: Lang = 'ar'): Scene {
  const from = createEditor();
  const corner = (x: number, y: number) => makeEl(from, 'shape', { x, y, w: 200, h: 100 });
  from.getState().put([corner(0, 0), corner(w - 200, h - 100)]);
  const scene = toScene(from.getState());
  return { ...scene, settings: { ...scene.settings, baseLang } };
}

const open = (scene: Scene | undefined, viewport: { w: number; h: number }) => createEditor(scene, { viewport, viewLang: scene?.settings.baseLang ?? 'ar' });

/** Where the drawing is on the screen, in CSS pixels. */
function onScreen(editor: Editor) {
  const { camera: c } = editor.getState();
  const b = contentBox(editor)!;
  return { left: (b.x - c.x) * c.z, top: (b.y - c.y) * c.z, right: (b.x + b.w - c.x) * c.z, bottom: (b.y + b.h - c.y) * c.z };
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()));
afterEach(() => vi.unstubAllGlobals());

describe('opening a board', () => {
  it('shows all of it when it can be read like that', () => {
    const editor = open(boardOf(1800, 900), LAPTOP);
    openWell(editor);
    const seen = onScreen(editor);
    expect(seen.left).toBeGreaterThan(0);
    expect(seen.right).toBeLessThan(LAPTOP.w);
    expect(seen.bottom).toBeLessThan(LAPTOP.h);
  });

  it('fills the width of the screen when a tall map would be too small', () => {
    const editor = open(boardOf(2100, 2100), LAPTOP);
    fitAll(editor);
    expect(editor.getState().camera.z).toBeLessThan(0.4);
    openWell(open(boardOf(2100, 2100), LAPTOP));
    const read = open(boardOf(2100, 2100), LAPTOP);
    openWell(read);
    expect(read.getState().camera.z).toBeGreaterThan(0.55);
    // It starts under the bar at the top, like a page.
    expect(onScreen(read).top).toBeGreaterThanOrEqual(73);
    expect(onScreen(read).top).toBeLessThan(80);
  });

  it.each(['ar', 'en'] as const)('starts on a phone at the corner where reading %s starts', (lang) => {
    const editor = open(boardOf(2400, 1200, lang), PHONE);
    openWell(editor);
    const seen = onScreen(editor);
    expect(editor.getState().camera.z).toBe(0.5);
    expect(seen.top).toBeGreaterThan(60);
    if (lang === 'ar') expect(PHONE.w - seen.right).toBeCloseTo(PHONE.w * 0.07);
    else expect(seen.left).toBeCloseTo(PHONE.w * 0.07);
  });

  it('shows a board that arrives later', () => {
    const editor = open(undefined, LAPTOP);
    openWell(editor);
    const { camera } = editor.getState();
    editor.getState().receive(boardOf(1800, 900).elements);
    expect(editor.getState().camera).not.toBe(camera);
  });

  it('stays where it is once somebody has started to draw', () => {
    const editor = open(undefined, LAPTOP);
    openWell(editor);
    const { camera, begin, put } = editor.getState();
    window.dispatchEvent(new Event('pointerdown'));
    begin();
    put([makeEl(editor, 'text', { x: 900, y: 600, w: 10, h: 30 }, { text: bi('أ') })]);
    expect(editor.getState().camera).toBe(camera);
  });
});

describe('opening a board to read', () => {
  it('still shows a board that arrives after a click on the empty paper', () => {
    const editor = open(undefined, LAPTOP);
    editor.getState().set({ mode: 'view' });
    openWell(editor);
    const { camera } = editor.getState();
    window.dispatchEvent(new Event('pointerdown'));
    editor.getState().receive(boardOf(1800, 900).elements);
    expect(editor.getState().camera).not.toBe(camera);
  });
});

describe('fitting', () => {
  it.each([
    ['a phone', 390, 844, 74, 126],
    ['a phone on its side', 844, 390, 74, 126],
    ['a small laptop', 1280, 720, 74, 74],
  ])('keeps the drawing between the bars of %s', (_, w, h, top, bottom) => {
    for (const scene of [boardOf(2400, 400), boardOf(400, 2400)]) {
      const editor = open(scene, { w, h });
      fitAll(editor);
      const seen = onScreen(editor);
      expect(seen.top).toBeGreaterThanOrEqual(top - 1e-6);
      expect(h - seen.bottom).toBeGreaterThanOrEqual(bottom - 1e-6);
      expect(seen.left).toBeGreaterThan(20);
      expect(w - seen.right).toBeGreaterThan(20);
    }
  });

  it('uses the whole screen when the bars are hidden', () => {
    const bars = open(boardOf(400, 2400), LAPTOP);
    const zen = open(boardOf(400, 2400), LAPTOP);
    zen.setState({ zen: true });
    for (const editor of [bars, zen]) fitAll(editor);
    expect(zen.getState().camera.z).toBeGreaterThanOrEqual(bars.getState().camera.z);
  });
});

describe('lines from other people', () => {
  it.each(['constructor', '__proto__', 'toString'])('may be bound to something called %s', (id) => {
    const editor = open(undefined, LAPTOP);
    const line = makeEl(editor, 'line', { x: 0, y: 0, w: 100, h: 50 }, { pts: [0, 0, 100, 50], start: { id, fx: 0.5, fy: 0.5 } }) as LineEl;
    editor.getState().put([line]);
    const s = editor.getState();
    expect(getEl(s, id)).toBeUndefined();
    expect(Object.values(contentBox(editor)!).every(Number.isFinite)).toBe(true);
    expect(opsFor(line, renderCtx(s)).length).toBeGreaterThan(0);
    s.remove([line.id]);
    expect(els(editor.getState())).toHaveLength(0);
  });
});

/** The tools with a mouse, and no page around them. */
function handsOn(editor: Editor, make: typeof selectTool | typeof handTool, pointer: ToolEvent['pointer'] = 'mouse') {
  const edited: string[] = [];
  const surface: Surface = {
    editor,
    redraw: () => {},
    px: (n) => n / editor.getState().camera.z,
    view: () => renderCtx(editor.getState()),
    coarse: () => pointer === 'touch',
    reach: () => 5,
    predicted: () => [],
    setFaded: () => {},
    edit: (target) => void edited.push(`${target.id} ${target.field}`),
    animate: () => {},
  };
  const used = make(surface);
  const event = (at: Pt, clicks = 1): ToolEvent => {
    const point = { ...at, sx: at.x, sy: at.y, pressure: 0.5, time: 0 };
    return { at: point, trail: [point], pointer, mods: { shift: false, alt: false, mod: false }, clicks };
  };
  return {
    edited,
    hover: (at: Pt) => used.hover?.(event(at), surface),
    out: () => used.out?.(),
    click(at: Pt, clicks = 1) {
      used.down?.(event(at, clicks), surface);
      used.up?.(event(at, clicks), surface);
    },
    drag(from: Pt, to: Pt, clicks = 1) {
      used.down?.(event(from, clicks), surface);
      used.move?.(event({ x: from.x + 10, y: from.y }), surface);
      used.move?.(event(to), surface);
      used.up?.(event(to), surface);
    },
  };
}

const hollow = (editor: Editor, box: Box, o: Partial<El> = {}) => {
  const el = makeEl(editor, 'shape', box, { fillStyle: 'none', status: null, ...o } as Partial<El>);
  editor.getState().put([el]);
  return el.id;
};

describe('an outlined box', () => {
  const BOX = { x: 100, y: 100, w: 240, h: 120 };
  const MIDDLE = { x: 180, y: 190 };
  let editor: Editor;
  beforeEach(() => {
    editor = open(undefined, LAPTOP);
  });
  const selection = () => editor.getState().selection;

  it('is selected and moved from its inside', () => {
    const id = hollow(editor, BOX);
    const mouse = handsOn(editor, selectTool);
    mouse.click(MIDDLE);
    expect(selection()).toEqual([id]);
    editor.getState().select([]);
    editor.getState().set({ snap: false });
    mouse.drag(MIDDLE, { x: MIDDLE.x + 60, y: MIDDLE.y + 40 });
    expect(getEl(editor.getState(), id)).toMatchObject({ x: 160, y: 140 });
  });

  it('is written in with a double click', () => {
    const id = hollow(editor, BOX);
    const mouse = handsOn(editor, selectTool);
    mouse.click(MIDDLE);
    mouse.click(MIDDLE, 2);
    expect(mouse.edited).toEqual([`${id} title`]);
    expect(els(editor.getState())).toHaveLength(1);
  });

  it('follows the second press of a double click too, also after Escape', () => {
    const id = hollow(editor, BOX);
    const mouse = handsOn(editor, selectTool);
    editor.getState().set({ snap: false });
    mouse.click(MIDDLE);
    editor.getState().select([]);
    mouse.drag(MIDDLE, { x: MIDDLE.x + 60, y: MIDDLE.y }, 2);
    expect(getEl(editor.getState(), id)).toMatchObject({ x: 160, y: 100 });
  });

  it('lets through what lies outside its form', () => {
    hollow(editor, BOX, { kind: 'ellipse' } as Partial<El>);
    expect(pointedAt(editor.getState(), { x: 106, y: 106 }, 2)).toBeNull();
    expect(pointedAt(editor.getState(), { x: 220, y: 160 }, 2)).not.toBeNull();
  });

  it('stays paper when it stands around other things, which still have an inside', () => {
    hollow(editor, { x: 0, y: 0, w: 900, h: 600 });
    const small = hollow(editor, BOX);
    const s = editor.getState();
    expect(pointedAt(s, { x: 600, y: 400 }, 5)).toBeNull();
    expect(pointedAt(s, MIDDLE, 5)?.id).toBe(small);
  });

  it('is looked through when it is locked, except by the menu', () => {
    const id = hollow(editor, BOX, { locked: true });
    expect(pointedAt(editor.getState(), MIDDLE, 5)).toBeNull();
    expect(pointedAt(editor.getState(), MIDDLE, 5, { locked: true })?.id).toBe(id);
  });

  it('is not touched by the eraser in its middle', () => {
    hollow(editor, BOX);
    expect(hitTop(editor.getState(), MIDDLE, 5)).toBeNull();
  });
});

describe('following the lines of an element', () => {
  let editor: Editor;
  let ids: string[];
  beforeEach(() => {
    editor = open(undefined, LAPTOP);
    ids = [0, 400, 800].map((x) => hollow(editor, { x, y: 0, w: 200, h: 100 }));
    connect(editor, ids[0], ids[1]);
    connect(editor, ids[1], ids[2]);
    editor.getState().select([]);
  });
  const now = () => followed(editor).getState().id;
  const over = (i: number) => ({ x: 400 * i + 60, y: 70 });

  it('starts under the mouse and ends where it leaves', () => {
    const mouse = handsOn(editor, selectTool);
    mouse.hover(over(1));
    expect(now()).toBe(ids[1]);
    expect(linesAt(els(editor.getState()), ids[1])).toHaveLength(2);
    mouse.hover(over(0));
    expect(linesAt(els(editor.getState()), now()!)).toHaveLength(1);
    mouse.out();
    expect(now()).toBeNull();
  });

  it('is on for readers, with the hand, and with a tap of a finger', () => {
    const editing = handsOn(editor, handTool);
    editing.hover(over(1));
    expect(now()).toBeNull();
    editor.getState().set({ mode: 'view' });
    editing.hover(over(1));
    expect(now()).toBe(ids[1]);
    follow(editor, null);
    const finger = handsOn(editor, handTool, 'touch');
    finger.click(over(2));
    expect(now()).toBe(ids[2]);
    finger.click(over(2));
    expect(now()).toBeNull();
  });

  it('draws the same line with a stronger stroke, once', () => {
    const s = editor.getState();
    const [line] = linesAt(els(s), ids[0]);
    const ops = opsFor(line, renderCtx(s));
    const strong = thicker(ops);
    expect(strong).toHaveLength(ops.length);
    const width = (list: typeof ops) => Math.max(...list.map((op) => (op.t === 'path' && op.stroke ? (op.sw ?? 1) : 0)));
    expect(width(strong)).toBeCloseTo(width(ops) * 1.8);
    expect(thicker(ops)).toBe(strong);
  });
});

describe('the small map', () => {
  it.each([[300, 200], [6000, 2500], [40_000, 90_000]])('has room for a drawing of %d by %d', (w, h) => {
    const [size, content] = [{ w: 208, h: 132 }, { x: -500, y: 70, w, h }];
    const seen = viewBox(mapCamera(content, size), size);
    const grown = { x: seen.x - 1, y: seen.y - 1, w: seen.w + 2, h: seen.h + 2 };
    expect(boxContains(grown, content)).toBe(true);
    expect(seen.w / w < 1.01 || seen.h / h < 1.01 || mapCamera(content, size).z === 1).toBe(true);
  });
});

describe('pasting several times', () => {
  it('puts each copy a step further while the pointer rests', () => {
    const editor = open(undefined, LAPTOP);
    const at = { x: 300, y: 200 };
    pointerPosition(editor).setState({ last: at });
    expect(pastePoint(editor)).toEqual(at);
    // Against the reading direction there would be no room at the edge of an Arabic board.
    expect(pastePoint(editor)).toEqual({ x: 300 - STEP, y: 200 + STEP });
    expect(pastePoint(editor)).toEqual({ x: 300 - 2 * STEP, y: 200 + 2 * STEP });
    pointerPosition(editor).setState({ last: { x: 500, y: 200 } });
    expect(pastePoint(editor)).toEqual({ x: 500, y: 200 });
  });
});

describe('a template on an empty board', () => {
  it('opens like a board, and never larger than it was drawn', () => {
    const editor = open(undefined, LAPTOP);
    insertScene(editor, boardOf(500, 300));
    expect(editor.getState().camera.z).toBe(1);
    const wide = open(undefined, PHONE);
    insertScene(wide, boardOf(2400, 1200));
    expect(wide.getState().camera.z).toBe(0.5);
  });
});
