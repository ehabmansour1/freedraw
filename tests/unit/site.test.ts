import { describe, expect, it } from 'vitest';
import { between, daysLeft, sorted, viewOf } from '@/app/boards/sorting';
import { recognize } from '@/engine/simplify';
import type { Pt } from '@/engine/types';
import { authMessage, isCancelled } from '@/site/auth-messages';
import { emailProblem, newPasswordProblem } from '@/site/checks';
import { BOARDS, counted, waitTime } from '@/site/count';
import { deviceName } from '@/site/device-name';
import { cleanEl, inkEl, onTop, rubbed, sceneOfPage, type Nib } from '@/site/landing/ink';
import { HOME, loginPath, nextPath } from '@/site/next-path';
import { strengthOf } from '@/site/strength';

describe('nextPath', () => {
  it('keeps pages of this site with their query', () => {
    expect(nextPath('/d/abc')).toBe('/d/abc');
    expect(nextPath('/boards?view=trash#top')).toBe('/boards?view=trash#top');
    expect(nextPath('/new?template=mindmap')).toBe('/new?template=mindmap');
  });

  it.each([
    null, '', 'boards', 'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '\\\\evil.example', 'javascript:alert(1)',
    '/x/..//evil.example', '/x/../\\/evil.example', '/login', '/login?next=/login', '/api/auth/sign-out',
  ])('answers with the boards for %j', (next) => {
    expect(nextPath(next)).toBe(HOME);
  });

  it('writes only what differs from the usual way in', () => {
    expect(loginPath('in')).toBe('/login');
    expect(loginPath('in', HOME)).toBe('/login');
    expect(loginPath('up', '/account')).toBe('/login?mode=up&next=%2Faccount');
  });
});

describe('counting', () => {
  it.each([
    [0, '0 لوحة'], [1, 'لوحة واحدة'], [2, 'لوحتان'], [3, '3 لوحات'], [10, '10 لوحات'], [11, '11 لوحة'], [100, '100 لوحة'], [103, '103 لوحات'],
  ])('%i in Arabic', (n, words) => expect(counted(n, 'ar', BOARDS)).toBe(words));

  it('counts in English', () => {
    expect(counted(1, 'en', BOARDS)).toBe('1 board');
    expect(counted(4, 'en', BOARDS)).toBe('4 boards');
  });

  it('never tells people to come back too early', () => {
    expect(waitTime(0.2, 'ar')).toBe('ثانية');
    expect(waitTime(41.3, 'ar')).toBe('42 ثانية');
    expect(waitTime(91, 'ar')).toBe('دقيقتين');
    expect(waitTime(840.5, 'en')).toBe('15 minutes');
  });
});

describe('messages', () => {
  it('names the seconds of a rate limit', () => {
    expect(authMessage({ status: 429, wait: 8 }, 'ar')).toContain('8 ثوانٍ');
    expect(authMessage({ status: 429 }, 'en')).toMatch(/wait a little/i);
  });

  it('does not say which part of a login was wrong', () => {
    const say = (code: string) => authMessage({ code, status: 401 }, 'ar');
    expect(say('USER_NOT_FOUND')).toBe(say('INVALID_EMAIL_OR_PASSWORD'));
  });

  it('tells "no answer" from "an unknown answer"', () => {
    expect(authMessage({}, 'en')).toMatch(/offline/);
    expect(authMessage({ code: 'SOMETHING_NEW', status: 500 }, 'en')).toMatch(/went wrong/);
  });

  it('stays silent when the passkey window was closed', () => {
    expect(isCancelled({ code: 'AUTH_CANCELLED' })).toBe(true);
    expect(isCancelled({ code: 'PASSKEY_NOT_FOUND' })).toBe(false);
  });
});

describe('forms', () => {
  it('checks the email', () => {
    expect(emailProblem(' ', 'en')).toMatch(/Enter/);
    expect(emailProblem('name@example', 'ar')).toContain('name@example.com');
    expect(emailProblem(' name@example.com ', 'ar')).toBeNull();
  });

  it('checks a new password', () => {
    expect(newPasswordProblem('1234567', 'en')).toMatch(/8/);
    expect(newPasswordProblem('قهوة الصباح', 'en')).toBeNull();
  });

  it.each([
    ['short', 0], ['password1', 1], ['12345678', 1], ['aaaaaaaaaaaa', 1], ['abababab', 1], ['kindling7', 2], ['حصان بطارية دبوس', 3], ['correct horse battery', 3],
  ] as const)('strength of %s', (password, strength) => expect(strengthOf(password)).toBe(strength));
});

describe('deviceName', () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  it.each([
    [chrome, 'Chrome على Windows'],
    [`${chrome} Edg/140.0`, 'Edge على Windows'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'Safari على iPhone'],
    ['Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36', 'Samsung Internet على Android'],
    ['curl/8', 'جهاز غير معروف'],
    [null, 'جهاز غير معروف'],
  ])('reads %s', (agent, name) => expect(deviceName(agent, 'ar')).toBe(name));
});

describe('order of the boards', () => {
  const board = (id: string, title: string, updatedAt: number, createdAt: number) => ({
    id, title, updatedAt, createdAt, count: 1, starred: false, trashedAt: null, shareMode: 'off' as const, shareToken: null, thumb: null,
    place: 'device' as const, pending: false,
  });
  const boards = [board('a', 'خطة 10', 1, 9), board('b', '', 3, 1), board('c', 'خطة 2', 2, 5), board('d', 'أفكار', 4, 2)];
  const ids = (order: 'changed' | 'created' | 'title') => sorted(boards, order, 'ar').map((b) => b.id).join('');

  it('sorts by time and by name', () => {
    expect(ids('changed')).toBe('dbca');
    expect(ids('created')).toBe('acdb');
    // Numbers as numbers, boards without a name at the end.
    expect(ids('title')).toBe('dcab');
  });

  it('finds everything between two boards', () => {
    expect(between(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(between(['a', 'b'], 'gone', 'b')).toEqual(['b']);
  });

  it('counts the days until the trash is emptied', () => {
    const day = 86_400_000;
    expect(daysLeft(0, 30, 0)).toBe(30);
    expect(daysLeft(0, 30, 28.5 * day)).toBe(2);
    expect(daysLeft(0, 30, 40 * day)).toBe(1);
  });

  it('reads the view from the address', () => {
    expect(viewOf('trash')).toBe('trash');
    expect(viewOf('everything')).toBe('all');
  });
});

describe('drawing on the home page', () => {
  const pen: Nib = { mode: 'pen', color: '#1971c2', width: 4 };
  const stroke = (points: Pt[]) => points.flatMap((p) => [p.x, p.y, 0.5]);
  const line = stroke(Array.from({ length: 30 }, (_, i) => ({ x: 100 + i * 4, y: 50 })));

  it('stores ink like the editor does: points inside a box', () => {
    const el = inkEl(line, pen);
    expect([el.x, el.y, el.w]).toEqual([100, 50, 116]);
    expect(el.pts.slice(0, 2)).toEqual([0, 0]);
    expect(el).toMatchObject({ type: 'pen', stroke: '#1971c2', strokeWidth: 4 });
  });

  it('turns a rough circle into an ellipse', () => {
    const round = Array.from({ length: 60 }, (_, i) => ({ x: 200 + 50 * Math.cos((i / 59) * 2 * Math.PI), y: 200 + 48 * Math.sin((i / 59) * 2 * Math.PI) }));
    const found = recognize(stroke(round));
    expect(found && cleanEl(found, pen)).toMatchObject({ type: 'shape', kind: 'ellipse', stroke: '#1971c2' });
  });

  it('puts new ink on top and rubs out what the eraser touches', () => {
    const a = onTop([], inkEl(line, pen));
    const b = onTop([a], inkEl(line.map((v, i) => (i % 3 === 1 ? v + 100 : v)), pen));
    expect(b.z > a.z).toBe(true);
    const all = [a, b];
    expect(rubbed(all, { x: 150, y: 150 }, 5)).toEqual([a]);
    expect(rubbed(all, { x: 150, y: 100 }, 5)).toBe(all);
    expect(sceneOfPage(all, 'en', 'Mine')).toMatchObject({ format: 'freedraw', title: 'Mine', settings: { baseLang: 'en' } });
  });
});
