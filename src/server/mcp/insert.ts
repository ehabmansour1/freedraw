import { insertScene } from '@/editor/actions/insert';
import { homesOf } from '@/editor/actions/units';
import { els, type Editor } from '@/editor/store';
import { boundsOf } from '@/engine/geometry';
import { statusesOn } from '@/engine/render/board';
import type { Bi, Binding, El, Scene, StatusKey } from '@/engine/types';
import { equal } from '@/sync/merge';
import { cornerFor } from './flow';
import { mainBox } from './outline';

/** The items with the arrows that run between them. Whoever names two shapes hardly thinks of what connects them. */
export function withArrows({ elements }: Scene, ids: string[]): string[] {
  const all = new Map(elements.map((el) => [el.id, el]));
  const chosen = new Set(ids);
  const comes = (end: Binding | null) => {
    const el = all.get(end?.id ?? '');
    return !!el && [el.id, ...homesOf(el, (id) => all.get(id))].some((id) => chosen.has(id));
  };
  const between = elements.filter((el) => el.type === 'line' && !el.deleted && !chosen.has(el.id) && comes(el.start) && comes(el.end));
  return [...ids, ...between.map((el) => el.id)];
}

/** Statuses that are called something else on this board than in the drawing that was put on it. */
export function renamed(editor: Editor, { elements, settings }: Scene): string[] {
  const { statusNames: ours } = editor.getState().settings;
  const used = statusesOn(elements.filter((el) => !el.deleted));
  return (Object.entries(settings.statusNames) as [StatusKey, Bi][])
    .filter(([status, name]) => used.has(status) && !equal(name, ours[status]))
    .map(([status, name]) => `Where this comes from, the status "${status}" is called "${name.ar || name.en}". This board uses it already and keeps its own name for it.`);
}

/** Puts a whole drawing on a board: with its top left corner at a place, or beside what is there. Returns what is new. */
export function putScene(editor: Editor, scene: Scene, { x, y }: { x?: number; y?: number }): El[] {
  const before = editor.getState();
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const size = boundsOf(scene.elements.filter((el) => !el.deleted), (id) => byId.get(id));
  if (!size) return [];
  const corner = cornerFor(mainBox(before), before.viewLang);
  const left = x ?? (before.viewLang === 'ar' ? corner.x - size.w : corner.x);
  const known = new Set(els(before).map((el) => el.id));
  insertScene(editor, scene, { x: left + size.w / 2, y: (y ?? corner.y) + size.h / 2 });
  return els(editor.getState()).filter((el) => !known.has(el.id));
}
