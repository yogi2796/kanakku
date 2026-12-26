import { describe, expect, it } from 'vitest';
import type { MonthFacts, YearFacts } from '../src/db';
import { buildRecap, buildYearRecap, changeText, headline, previousMonth, recapText, yearChangeText, yearText } from '../src/summary';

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

const yfacts = (o: Partial<YearFacts>): YearFacts => ({
  year: '2026', incomePaise: 0, expensePaise: 0, cats: [], entryCount: 1, spendDays: 0, biggest: null, emiPaidPaise: 0, goalSavedPaise: 0,
  months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, incomePaise: 0, expensePaise: 0 })),
  ...o,
});
const withMonths = (rows: [number, number, number][]) =>
  yfacts({}).months.map((m) => {
    const r = rows.find(([mm]) => Number(m.month.slice(5)) === mm);
    return r ? { ...m, incomePaise: rs(r[1]), expensePaise: rs(r[2]) } : m;
  });

describe('year in review', () => {
  it('finds the best and the costliest month, the change from last year and yearly numbers', () => {
    const cur = yfacts({
      incomePaise: rs(600000), expensePaise: rs(480000), spendDays: 300, goalSavedPaise: rs(40000),
      cats: [{ name: 'Rent', paise: rs(216000) }, { name: 'Food', paise: rs(120000) }],
      months: withMonths([[3, 50000, 30000], [10, 50000, 70000], [12, 50000, 45000]]),
    });
    const r = buildYearRecap(cur, yfacts({ year: '2025', expensePaise: rs(400000) }));
    expect([r.savedPaise, r.ratePct, r.vsPrevPct, r.partial]).toEqual([rs(120000), 20, 20, false]);
    expect(r.bestMonth).toEqual({ label: 'Mar', savedPaise: rs(20000) });
    expect(r.costliestMonth).toEqual({ label: 'Oct', expensePaise: rs(70000) });
    expect([r.months.length, r.noSpendDays, r.avgMonthlyPaise, r.sinceMonth]).toEqual([12, 306 - 300, rs(48000), 'Mar']); // counted from March, the first month with entries
    expect(yearChangeText(r)).toBe('Spent 20% more than 2025');
    const text = yearText(r);
    expect(text).toContain('My 2026 (since Mar) with Kanakku');
    expect(text).toContain('Best month: Mar, kept ₹20,000');
    expect(text).toContain('Put into savings goals: ₹40,000');
  });

  it('counts a year still running only up to today, and does not compare it', () => {
    const r = buildYearRecap(yfacts({ expensePaise: rs(110000), spendDays: 200, months: withMonths([[1, 0, 10000]]) }), yfacts({ year: '2025', expensePaise: rs(100000) }), '2026-11-15');
    expect([r.partial, r.months.length, r.vsPrevPct, r.noSpendDays, r.avgMonthlyPaise]).toEqual([true, 11, null, 319 - 200, rs(10000)]);
    expect(yearText(r)).toContain('My 2026 so far with Kanakku');
  });

  it('counts from the first month with entries when the year started late', () => {
    const r = buildYearRecap(yfacts({ expensePaise: rs(60000), spendDays: 100, months: withMonths([[7, 50000, 10000], [12, 50000, 50000]]) }), null, '2026-12-26');
    // July 1 to December 26 is 179 days; six months counted
    expect([r.sinceMonth, r.avgMonthlyPaise, r.noSpendDays]).toEqual(['Jul', rs(10000), 179 - 100]);
    expect(yearText(r)).toContain('My 2026 (since Jul) so far with Kanakku');
  });

  it('has no best month when no month kept money, and is empty without entries', () => {
    const r = buildYearRecap(yfacts({ months: withMonths([[5, 0, 900]]) }), null);
    expect([r.bestMonth, r.costliestMonth?.label]).toEqual([null, 'May']);
    expect(buildYearRecap(yfacts({ entryCount: 0 }), null).empty).toBe(true);
  });
});
