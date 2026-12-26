import { describe, expect, it } from 'vitest';
import type { MonthFacts } from '../src/db';
import { buildRecap, changeText, headline, previousMonth, recapText } from '../src/summary';

const rs = (n: number) => n * 100;
const facts = (o: Partial<MonthFacts>): MonthFacts => ({
  month: '2026-11', incomePaise: 0, expensePaise: 0, cats: [], entryCount: 1, spendDays: 0, biggest: null, emiPaidPaise: 0, ...o,
});

describe('monthly summary', () => {
  it('steps back a month across the year', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2026-11')).toBe('2026-10');
  });

  it('works out savings, the change from last month, top categories and daily numbers', () => {
    const cur = facts({
      incomePaise: rs(50000), expensePaise: rs(30000), spendDays: 22, emiPaidPaise: rs(6000), entryCount: 40,
      cats: [{ name: 'Food', paise: rs(12000) }, { name: 'Rent', paise: rs(10000) }, { name: 'Bills', paise: rs(5000) }, { name: 'Other', paise: rs(3000) }],
    });
    const r = buildRecap(cur, facts({ month: '2026-10', expensePaise: rs(40000) }));
    expect([r.title, r.savedPaise, r.ratePct, r.vsPrevPct, r.prevTitle]).toEqual(['November 2026', rs(20000), 40, -25, 'October']);
    expect(r.top).toEqual([{ name: 'Food', paise: rs(12000), pct: 40 }, { name: 'Rent', paise: rs(10000), pct: 33 }, { name: 'Bills', paise: rs(5000), pct: 17 }]);
    expect([r.noSpendDays, r.avgDailyPaise]).toEqual([8, rs(1000)]);
    expect(headline(r)).toBe('You saved ₹20,000');
    expect(changeText(r)).toBe('Spent 25% less than October');
    const text = recapText(r);
    expect(text).toContain('My November 2026 with Kanakku');
    expect(text).toContain('You saved ₹20,000 (40% of income)');
    expect(text).toContain('1. Food ₹12,000 (40%)');
    expect(text).toContain('Paid towards debts: ₹6,000');
  });

  it('words an overspent month, a month without income and one with nothing to compare', () => {
    const over = buildRecap(facts({ incomePaise: rs(10000), expensePaise: rs(12000) }), facts({ month: '2026-10', expensePaise: rs(10000) }));
    expect([headline(over), over.ratePct, changeText(over)]).toEqual(['You spent ₹2,000 more than you earned', -20, 'Spent 20% more than October']);
    const noIncome = buildRecap(facts({ expensePaise: rs(900) }), null);
    expect([headline(noIncome), noIncome.ratePct, changeText(noIncome)]).toEqual(['You spent ₹900', null, null]);
    expect(buildRecap(facts({ entryCount: 0 }), null).empty).toBe(true);
  });

  it('counts only the days so far in a month still running, and rounds the daily average to rupees', () => {
    const r = buildRecap(facts({ month: '2026-12', expensePaise: rs(10001), spendDays: 6 }), null, '2026-12-10');
    expect([r.partial, r.noSpendDays, r.avgDailyPaise]).toEqual([true, 4, rs(1000)]);
    expect(buildRecap(facts({ month: '2026-12', expensePaise: rs(100) }), facts({ expensePaise: rs(900) }), '2026-12-10').vsPrevPct).toBeNull();
    expect(recapText(r)).toContain('My December 2026 so far with Kanakku');
    expect(buildRecap(facts({ month: '2026-11' }), null, '2026-12-10').partial).toBe(false);
  });
});
