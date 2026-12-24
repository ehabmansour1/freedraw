import { beforeEach, describe, expect, it } from 'vitest';
import { align, connect, duplicate, makeEl, quickConnect, wrapInFrame } from '@/editor/actions';
import { frameMembers } from '@/editor/actions/units';
import { payloadOf } from '@/editor/clipboard/payload';
import { createEditor, els, getEl, type Editor } from '@/editor/store';
import type { El, FrameEl, LineEl } from '@/engine/types';

/** A card on a slide: a frame in a frame. Whatever happens to the card, what is on the slide stays on the slide. */

let e: Editor;
const at = (id: string) => getEl(e.getState(), id)!;
const home = (id: string) => at(id).frame;
const add = (type: 'shape' | 'frame', x: number, y: number, w: number, h: number, frame: string | null = null) => {
  const el = { ...makeEl(e, type, { x, y, w, h }), frame } as El;
  e.getState().put([el]);
  return el.id;
};
const pick = (...ids: string[]) => e.getState().select(ids);
const lines = () => els(e.getState()).filter((el): el is LineEl => el.type === 'line');
/** So many things come along when the slide is duplicated. */
const onSlide = () => {
  const before = els(e.getState()).length;
  pick(slide);
  duplicate(e);
  return els(e.getState()).length - before;
};

let slide: string, card: string, a: string, b: string, c: string;
beforeEach(() => {
  e = createEditor(undefined, { viewport: { w: 1000, h: 800 }, viewLang: 'en' });
  slide = add('frame', 0, 0, 1000, 600);
  [a, b, c] = [100, 300, 700].map((x) => add('shape', x, 200, 100, 60, slide));
  pick(a, b);
  wrapInFrame(e);
  e.getState().set({ editing: null });
  [card] = e.getState().selection;
});

it('starts with a card on the slide', () => {
  expect([home(card), home(a), home(b), home(c)]).toEqual([slide, card, card, slide]);
  expect(onSlide()).toBe(5);
});

describe('wrapping', () => {
  it('takes a chosen card as a whole, together with what lies beside it', () => {
    pick(card, a, b, c);
    wrapInFrame(e);
    const [outer] = e.getState().selection;
    expect([home(outer), home(card), home(c), home(a), home(b)]).toEqual([slide, outer, outer, card, card]);
    const order = [slide, outer, card, a].map((id) => at(id).z);
    expect(order).toEqual([...order].sort());
  });

  it('stays on the slide when only some of the things lie in a card', () => {
    pick(b, c);
    wrapInFrame(e);
    expect(home(e.getState().selection[0])).toBe(slide);
  });
});

describe('the slide keeps', () => {
  it('what lay in a card that is deleted', () => {
    connect(e, a, b);
    e.getState().remove([card]);
    expect([home(a), home(b), home(lines()[0].id)]).toEqual([slide, slide, slide]);
    e.getState().remove([slide]);
    expect([home(a), home(c)]).toEqual([null, null]);
  });

  it('what falls out of a card that gets smaller, with its arrows', () => {
    connect(e, a, b);
    const small = { ...at(card), w: 150 } as FrameEl;
    e.getState().put([small]);
    e.getState().put(frameMembers(e.getState(), small));
    expect([home(a), home(b), home(lines()[0].id)]).toEqual([card, slide, slide]);
    // Large again, it takes back what lies in it now.
    const large = { ...small, w: 1000 } as FrameEl;
    e.getState().put([large]);
    e.getState().put(frameMembers(e.getState(), large));
    expect([home(b), home(c), home(lines()[0].id)]).toEqual([card, card, card]);
  });

  it('an arrow from a card to something beside it', () => {
    connect(e, b, c);
    expect(home(lines()[0].id)).toBe(slide);
    pick(b);
    quickConnect(e, 'down');
    e.getState().end();
    const [node] = e.getState().selection;
    expect(lines().map((el) => el.frame)).toEqual([slide, home(node) === card ? card : slide]);
    expect(onSlide()).toBe(8);
  });
});

it('a frame that lies in a frame of its own is not taken apart', () => {
  const other = add('frame', 2000, 0, 400, 400);
  const inside = add('shape', 2100, 100, 50, 50, other);
  const large = { ...at(slide), w: 3000 } as FrameEl;
  e.getState().put([large]);
  e.getState().put(frameMembers(e.getState(), large));
  expect([home(inside), home(other)]).toEqual([other, null]);
});

it('gives what is in a card no turn of its own when the slide is lined up', () => {
  const above = add('shape', 1500, -300, 50, 50);
  pick(slide, a, above);
  align(e, 'top');
  expect([at(slide).y, at(a).y, home(a)]).toEqual([-300, -100, card]);
});

it('copies a locked slide with everything on it', () => {
  e.getState().patch([slide], () => ({ locked: true }));
  pick(slide);
  expect(JSON.parse(payloadOf(e.getState())!.json).elements).toHaveLength(5);
});
