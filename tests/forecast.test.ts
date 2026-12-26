import { describe, expect, it } from 'vitest';
import { FlowItem, computeForecast, monthEndOf } from '../src/forecast';

const rs = (n: number) => n * 100;
const out = (date: string, label: string, amount: number, source: FlowItem['source'], cat: number | null = null): FlowItem =>
  ({ date, label, amountPaise: rs(amount), dir: 'out', source, mainCategoryId: cat });

describe('cash-flow forecast', () => {
  it('finds the month end, leap years included', () => {
    expect(monthEndOf('2026-12-26')).toBe('2026-12-31');
    expect(monthEndOf('2028-02-03')).toBe('2028-02-29');
  });

  it('keeps what savings goals still need this month out of free money, and a Savings budget counts it once', () => {
    const f = computeForecast({
      today: '2027-01-10', monthEnd: '2027-01-31', startPaise: rs(20000), basis: 'month',
      items: [out('2027-01-31', 'Bike', 6000, 'goal', 11)],
      budgets: [{ mainCategoryId: 11, name: 'Savings', limitPaise: rs(8000), spentPaise: rs(1000) }], // 7,000 left, 6,000 of it is the goal
    });
    expect(f.goalsPaise).toBe(rs(6000));
    expect(f.budgetLeftPaise).toBe(rs(1000));
    expect(f.freePaise).toBe(rs(13000));
  });

  it('adds money now and income still coming, and takes away bills, EMIs, recurring payments and budgets', () => {
    const f = computeForecast({
      today: '2026-12-26', monthEnd: '2026-12-31', startPaise: rs(20000), basis: 'accounts',
      items: [
        { date: '2026-12-30', label: 'Freelance', amountPaise: rs(5000), dir: 'in', source: 'recurring', mainCategoryId: null },
        out('2026-12-28', 'Netflix', 649, 'bill', 8),
        out('2026-12-29', 'Bike EMI', 4000, 'debt', 9),
        out('2026-12-31', 'Rent', 8000, 'recurring', 3),
      ],
      budgets: [
        { mainCategoryId: 1, name: 'Food', limitPaise: rs(6000), spentPaise: rs(4800) }, // 1,200 left
        { mainCategoryId: 3, name: 'Rent', limitPaise: rs(8000), spentPaise: 0 }, // all of it is the recurring rent
        { mainCategoryId: 2, name: 'Transport', limitPaise: rs(1000), spentPaise: rs(1500) }, // over: nothing left
      ],
    });
    expect([f.incomeLeftPaise, f.billsPaise, f.debtsPaise, f.recurringOutPaise]).toEqual([rs(5000), rs(649), rs(4000), rs(8000)]);
    expect(f.budgetRows).toEqual([{ name: 'Food', leftPaise: rs(1200) }]);
    expect(f.freePaise).toBe(rs(20000 + 5000 - 649 - 4000 - 8000 - 1200)); // 11,151
    expect(f.daysLeft).toBe(6);
    expect(f.perDayPaise).toBe(rs(1858)); // 11,151 / 6, whole rupees down
    expect(f.days).toHaveLength(6);
    expect(f.days[f.days.length - 1].balancePaise).toBe(f.freePaise); // the path ends at the free amount
    expect(f.shortOn).toBeNull();
  });

  it('moves overdue items to today, ignores ones after the month, and finds the day money runs short', () => {
    const f = computeForecast({
      today: '2026-12-26', monthEnd: '2026-12-31', startPaise: rs(3000), basis: 'month',
      items: [
        out('2026-11-01', 'Old EMI', 2000, 'debt'),
        out('2026-12-27', 'EB', 1500, 'bill'),
        { date: '2026-12-30', label: 'Salary', amountPaise: rs(40000), dir: 'in', source: 'recurring', mainCategoryId: null },
        out('2027-01-02', 'Next month', 999, 'bill'),
      ],
      budgets: [],
    });
    expect(f.items.map((i) => [i.label, i.date, !!i.overdue])).toEqual([
      ['Old EMI', '2026-12-26', true], ['EB', '2026-12-27', false], ['Salary', '2026-12-30', false],
    ]);
    expect(f.shortOn).toBe('2026-12-27'); // 3,000 - 2,000 - 1,500 before the salary arrives
    expect(f.lowest).toEqual({ date: '2026-12-27', balancePaise: rs(-500) });
    expect(f.freePaise).toBe(rs(39500));
  });

  it('shows no daily amount when the month is already short', () => {
    const f = computeForecast({ today: '2026-12-31', monthEnd: '2026-12-31', startPaise: rs(100), basis: 'accounts', items: [out('2026-12-31', 'Rent', 500, 'recurring')], budgets: [] });
    expect([f.freePaise, f.perDayPaise, f.daysLeft, f.shortOn]).toEqual([rs(-400), 0, 1, '2026-12-31']);
  });
});
