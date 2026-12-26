import { describe, expect, it } from 'vitest';
import { bigExpenseAlert, budgetAlerts, median } from '../src/alerts';
import { rupees } from '../src/format';

const rs = (n: number) => n * 100;
const food = (spent: number, limit: number | null = rs(5000)) => ({ categoryId: 1, name: 'Food', limitPaise: limit, spentPaise: spent });
const never = () => 0;

describe('budget alerts', () => {
  it('warns once when a budget passes 80%', () => {
    const a = budgetAlerts([food(rs(3900))], [food(rs(4250))], '2026-12', never);
    expect(a).toHaveLength(1);
    expect(a[0].level).toBe(80);
    expect(a[0].key).toBe('alert_budget_1_2026-12');
    expect(a[0].title).toBe('Food is at 85% of its budget');
    expect(a[0].short).toBe(`Food is at 85% of budget, ${rupees(rs(750))} left`);
  });

  it('shows only the higher level when one save passes both, with the amount over', () => {
    const a = budgetAlerts([food(rs(3000))], [food(rs(5200))], '2026-12', never);
    expect(a.map((x) => x.level)).toEqual([100]);
    expect(a[0].short).toBe(`Food is ${rupees(rs(200))} over budget`);
    expect(a[0].body).toContain(`${rupees(rs(200))} over`);
  });

  it('exactly at the limit says used up', () => {
    expect(budgetAlerts([food(rs(4900))], [food(rs(5000))], '2026-12', never)[0].short).toBe('Food budget is used up');
  });

  it('stays quiet below 80%, when already past, with no budget, or when already shown', () => {
    expect(budgetAlerts([food(rs(1000))], [food(rs(3999))], '2026-12', never)).toEqual([]);
    expect(budgetAlerts([food(rs(4100))], [food(rs(4500))], '2026-12', never)).toEqual([]);
    expect(budgetAlerts([food(0, null)], [food(rs(9000), null)], '2026-12', never)).toEqual([]);
    expect(budgetAlerts([food(rs(3900))], [food(rs(4250))], '2026-12', () => 80)).toEqual([]);
    // 80% was shown earlier (then the entry was deleted): crossing 100% still warns
    expect(budgetAlerts([food(rs(3900))], [food(rs(5100))], '2026-12', () => 80).map((x) => x.level)).toEqual([100]);
  });
});

describe('bigger than usual', () => {
  const usual = [rs(300), rs(400), rs(500), rs(350), rs(450)];

  it('median', () => {
    expect(median([])).toBe(0);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(3); // rounds (2+3)/2
  });

  it('warns at 3 times the usual amount', () => {
    const a = bigExpenseAlert('Food', rs(2000), usual, 'k');
    expect(a?.title).toBe(`Bigger than usual: ${rupees(rs(2000))} on Food`);
    expect(a?.body).toBe(`Your usual Food expense is about ${rupees(rs(400))}. This one is 5 times that.`);
    expect(a?.short).toBe('5× your usual Food spend');
  });

  it('needs enough history, at least ₹1,000 and 3 times usual', () => {
    expect(bigExpenseAlert('Food', rs(2000), usual.slice(0, 4), 'k')).toBeNull();
    expect(bigExpenseAlert('Food', rs(900), [rs(100), rs(100), rs(100), rs(100), rs(100)], 'k')).toBeNull();
    expect(bigExpenseAlert('Food', rs(1100), usual, 'k')).toBeNull();
    expect(bigExpenseAlert('Rent', rs(18000), [rs(18000), rs(18000), rs(18000), rs(18000), rs(18000)], 'k')).toBeNull();
  });
});
