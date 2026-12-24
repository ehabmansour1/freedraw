import { describe, expect, it } from 'vitest';
import { readArrival } from '@/board/use-arrival';

describe('what the address of a board asks for', () => {
  it('names a place, and what the board is opened for', () => {
    expect(readArrival('?look=-20,10,300,200')).toEqual({ look: { x: -20, y: 10, w: 300, h: 200 }, as: null, rest: '' });
    expect(readArrival('?look=1,2,3,4&as=presentation&lang=en')).toEqual({ look: { x: 1, y: 2, w: 3, h: 4 }, as: 'presentation', rest: 'lang=en' });
    expect(readArrival('?as=video').as).toBe('video');
  });

  it('ignores whatever is not one of these', () => {
    for (const look of ['', '1,2,3', '1,2,0,4', '1,2,3,-4', '1e9,0,1,1', 'a,b,c,d', '1,2,3,4,5', '99999999,0,1,1', '1.5,2,3,4'])
      expect(readArrival(`?look=${look}`), look).toEqual({ look: null, as: null, rest: '' });
    expect(readArrival('?as=board').as).toBeNull();
  });
});
