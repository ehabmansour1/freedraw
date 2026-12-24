import { expect, test } from '@playwright/test';
import { newPerson } from './helpers';

/**
 * What unit tests cannot see: between a route and the browser, Next still
 * changes headers and packs the answer.
 */
test('a stored version of 5 MB arrives in the browser as readable JSON @smoke', async ({ page, baseURL }) => {
  const person = newPerson();
  const headers = { origin: baseURL! };
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(path, { data, headers });
    expect(res.status(), path).toBe(200);
    return res.json();
  };
  await post('/api/auth/sign-up/email', person);
  const id = `e2e${Date.now().toString(36)}`;
  await post('/api/drawings', { id, title: 'كبيرة', settings: { baseLang: 'ar', paper: 'dots', statusNames: {} } });
  const note = (i: number) => ({
    id: `n${i}`, type: 'note', x: i, y: 0, w: 200, h: 200, angle: 0, seed: 1, stroke: '#1e1e1e', fill: '#ffec99', fillStyle: 'solid',
    strokeWidth: 1, strokeStyle: 'solid', roughness: 1, opacity: 100, groups: [], frame: null, locked: false, link: null, z: 'a0',
    version: 1, nonce: 1, updated: 1, deleted: false, title: { ar: 'ملاحظة', en: '' }, body: { ar: 'نصّ طويل '.repeat(1_000), en: '' },
    tag: '', font: 'hand', fontSize: 20, align: 'start', status: null,
  });
  for (const from of [0, 160]) {
    const elements = Array.from({ length: 160 }, (_, i) => ({ el: note(from + i), base: null }));
    await post(`/api/drawings/${id}/sync`, { client: 'c', since: 0, elements });
  }
  const { item } = await post(`/api/drawings/${id}/versions`, { name: 'أولى' });

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  const seen = await page.evaluate(async (path) => {
    const text = await (await fetch(path)).text();
    const { title, elements } = JSON.parse(text);
    return { bytes: new Blob([text]).size, title, count: elements.length, first: elements[0].title.ar };
  }, `/api/drawings/${id}/versions/${item.id}`);
  expect(seen).toMatchObject({ title: 'كبيرة', count: 320, first: 'ملاحظة' });
  expect(seen.bytes).toBeGreaterThan(5_000_000);

  await post('/api/auth/delete-user', { password: person.password });
});
