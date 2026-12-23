import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { getDb } from '@/server/db';
import { drawing, element } from '@/server/schema';
import type { DrawingMeta } from '@/sync/types';
import { freshDatabase, shape, signUp } from './server-kit';

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  cleanUp = await freshDatabase();
});
afterAll(() => cleanUp());

const DAY = 24 * 60 * 60_000;

it('throws away what has been in the trash for 30 days, and only that', async () => {
  const [owner, other] = [await signUp('سلمى'), await signUp('عمر')];
  const [old, recent, kept] = [await owner.board('قديمة'), await owner.board('حديثة'), await owner.board('باقية')];
  const foreign = await other.board('ليست لها');
  await owner.sync(old, { elements: [shape('s1')] });
  const db = await getDb();
  const trash = (id: string, days: number) => db.update(drawing).set({ trashedAt: Date.now() - days * DAY }).where(eq(drawing.id, id));
  await trash(old, 31);
  await trash(recent, 29);
  await trash(foreign, 31);

  const list = async (view: string) => (await owner.call<{ items: DrawingMeta[] }>('GET', `/api/drawings?view=${view}`)).data.items.map((b) => b.id);
  expect(await list('trash')).toEqual([recent]);
  expect(await list('all')).toEqual([kept]);
  expect((await db.select({ id: drawing.id }).from(drawing)).map((b) => b.id).sort()).toEqual([recent, kept, foreign].sort());
  expect(await db.select().from(element).where(eq(element.drawingId, old))).toEqual([]);
});
