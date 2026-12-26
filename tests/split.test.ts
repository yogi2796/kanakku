import { describe, expect, it } from 'vitest';
import { customSplit, equalSplit, namesText } from '../src/split';

const rs = (n: number) => n * 100;

describe('splitting a bill', () => {
  it('shares equally in whole rupees, the rest to you', () => {
    expect(equalSplit(rs(2000), 3, true)).toEqual({ mePaise: rs(500), friendsPaise: [rs(500), rs(500), rs(500)] });
    expect(equalSplit(rs(1000), 2, true)).toEqual({ mePaise: rs(334), friendsPaise: [rs(333), rs(333)] });
    expect(equalSplit(100050, 2, true).mePaise).toBe(33450); // ₹1,000.50 → 333 + 333 + 334.50
  });

  it('when you paid only for them, the leftover goes to the first friends', () => {
    expect(equalSplit(rs(1000), 3, false)).toEqual({ mePaise: 0, friendsPaise: [rs(334), rs(333), rs(333)] });
    const r = equalSplit(100050, 2, false);
    expect(r.friendsPaise.reduce((a, b) => a + b, 0)).toBe(100050);
  });

  it('typed amounts leave the rest to you, and refuse too much', () => {
    expect(customSplit(rs(2000), [rs(800), rs(700)])).toEqual({ mePaise: rs(500), friendsPaise: [rs(800), rs(700)] });
    expect(customSplit(rs(1000), [rs(800), rs(700)])).toMatch(/more than the total/);
    expect(customSplit(rs(1000), [rs(800), 0])).toMatch(/every friend/);
  });

  it('names people in a short line', () => {
    expect(namesText(['Ravi'])).toBe('Ravi');
    expect(namesText(['Ravi', 'Priya'])).toBe('Ravi and Priya');
    expect(namesText(['Ravi', 'Priya', 'Arun', 'Meena', 'Sam'])).toBe('Ravi, Priya and 3 others');
  });
});
