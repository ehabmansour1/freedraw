import { beforeAll, describe, expect, it } from 'vitest';
import { resolveLine } from '@/engine/connect';
import { boxHit, elBox } from '@/engine/geometry';
import { mirrored } from '@/engine/mirror';
import type { Bi, Box, El, Scene } from '@/engine/types';
import { parseScene } from '@/export/validate';
import { elementSchema, settingsSchema } from '@/server/validate';
import { findTemplate, TEMPLATES } from '@/templates';

const ARABIC = /[\u0621-\u064A]/;
const scenes = new Map<string, Scene>();
beforeAll(async () => {
  for (const t of TEMPLATES) scenes.set(t.id, await t.build());
});

/** Every pair of texts of an element. */
function wordsOf(el: El): Bi[] {
  switch (el.type) {
    case 'shape': return [el.title, el.body, ...(el.badge ? [el.badge.text] : [])];
    case 'note': return [el.title, el.body];
    case 'text': return [el.text];
    case 'line': return [el.label];
    case 'frame': return [el.title];
    case 'image': return [el.alt];
    case 'timeline': return [el.title, ...el.items.flatMap((m) => [m.title, m.body])];
    case 'table': return el.cells.flat();
    default: return [];
  }
}

const shrunk = (b: Box, by: number): Box => ({ x: b.x + by, y: b.y + by, w: b.w - by * 2, h: b.h - by * 2 });
const holds = (a: Box, b: Box) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;

it('has a gallery with every kind of work in it', () => {
  expect(TEMPLATES.length).toBeGreaterThanOrEqual(14);
  expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  expect(new Set(TEMPLATES.map((t) => t.category))).toEqual(new Set(['projects', 'teaching', 'planning', 'ideas']));
  for (const { name, description } of TEMPLATES) {
    for (const words of [name, description]) {
      expect(words.ar).toMatch(ARABIC);
      expect(words.en).toMatch(/^[\x20-\x7E]+$/);
    }
  }
  expect(findTemplate(TEMPLATES[3].id)).toBe(TEMPLATES[3]);
  expect(findTemplate('nothing')).toBeUndefined();
});

describe.each(TEMPLATES.map((t) => [t.id, t.name.en] as const))('%s', (id) => {
  const scene = () => scenes.get(id)!;

  it('is a board like any other', () => {
    expect(scene().settings.baseLang).toBe('ar');
    expect(settingsSchema.safeParse(scene().settings).success).toBe(true);
    for (const el of scene().elements) expect(elementSchema.safeParse(el).error?.issues ?? []).toEqual([]);
    expect(parseScene(scene())).toEqual(scene());
    expect(new Set(scene().elements.map((e) => e.id)).size).toBe(scene().elements.length);
  });

  it('says everything in both languages', () => {
    for (const el of scene().elements) {
      for (const { ar, en } of wordsOf(el)) {
        expect(!ar.trim(), `${el.id}: "${ar}" and "${en}"`).toBe(!en.trim());
        // Exclamation marks and pictures of faces are not the voice of this app.
        expect(ar + en).not.toMatch(/[!\p{Extended_Pictographic}]/u);
      }
    }
  });

  it('ties its arrows to what they connect', () => {
    const els = new Map(scene().elements.map((e) => [e.id, e]));
    for (const el of scene().elements) {
      if (el.type !== 'line') continue;
      for (const [end, tip] of [[el.start, 0], [el.end, -1]] as const) {
        if (!end) continue;
        const target = els.get(end.id)!;
        const p = resolveLine(el, (x) => els.get(x)).points.at(tip)!;
        expect(boxHit(shrunk(elBox(target), -14), p), `${el.id} ends far from ${end.id}`).toBe(true);
      }
      if (el.endHead !== 'none' && (el.start || el.end)) expect(el.start && el.end, `${el.id} is tied on one side only`).toBeTruthy();
    }
  });

  it('keeps boxes apart, in both languages', () => {
    for (const els of [scene().elements, scene().elements.map(mirrored)]) {
      const solid = els.filter((e) => (e.type === 'shape' || e.type === 'note' || e.type === 'table' || e.type === 'timeline' || e.type === 'legend') && !e.angle);
      solid.forEach((a, i) => {
        for (const b of solid.slice(0, i)) {
          // One inside the other is a drawing, such as a number in a circle; half over the edge is a mistake.
          if (boxHit(shrunk(a, 2), shrunk(b, 2))) expect(holds(a, b) || holds(b, a), `${a.id} and ${b.id} overlap`).toBe(true);
        }
      });
    }
  });

  it('keeps everything inside its frame', () => {
    const frames = new Map(scene().elements.flatMap((e) => (e.type === 'frame' ? [[e.id, e]] : [])));
    for (const el of scene().elements) {
      if (el.frame && el.type !== 'line') expect(holds(frames.get(el.frame)!, elBox(el)), `${el.id} sticks out of ${el.frame}`).toBe(true);
    }
  });
});
