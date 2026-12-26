import { rupees } from './format';
import { tr } from './i18n';

// Spending alerts shown after saving an expense: a budget nearly or fully used, or an expense much
// bigger than usual for its category. Pure functions; src/spendAlerts.ts reads the data and shows them.

export interface BudgetFacts { categoryId: number; name: string; limitPaise: number | null; spentPaise: number }

export interface SpendAlert {
  /** Setting key that remembers this alert was shown, so it is shown once (per category per month). */
  key: string;
  /** For a budget alert, the level reached (80 or 100); saved under key. */
  level?: number;
  title: string;
  body: string;
  /** One line for the toast after saving. */
  short: string;
}

export const BUDGET_LEVELS = [100, 80];
/** An expense is "bigger than usual" at 3 times the category's usual amount, and at least ₹1,000. */
export const BIG_FACTOR = 3;
export const BIG_MIN_PAISE = 100000;
/** Needs this many earlier expenses in the category to know what is usual. */
export const BIG_MIN_HISTORY = 5;

const pct = (spent: number, limit: number) => Math.floor((spent * 100) / limit);

/**
 * Budget levels crossed by this save: compares each category before and after. Returns at most one
 * alert per category (the highest level), skipping levels already shown this month (shownLevel).
 */
export function budgetAlerts(
  before: BudgetFacts[],
  after: BudgetFacts[],
  month: string,
  shownLevel: (key: string) => number,
): SpendAlert[] {
  const out: SpendAlert[] = [];
  for (const a of after) {
    if (!a.limitPaise || a.limitPaise <= 0) continue;
    const b = before.find((x) => x.categoryId === a.categoryId);
    const was = pct(b?.spentPaise ?? 0, a.limitPaise);
    const now = pct(a.spentPaise, a.limitPaise);
    const key = `alert_budget_${a.categoryId}_${month}`;
    const level = BUDGET_LEVELS.find((l) => was < l && now >= l);
    if (level === undefined || shownLevel(key) >= level) continue;
    const left = a.limitPaise - a.spentPaise;
    if (level === 100) {
      const over = -left;
      out.push({
        key, level,
        title: tr('{name} budget used up', { name: a.name }),
        body: tr('{spentPaise} of {limitPaise} spent this month{v}.', { spentPaise: rupees(a.spentPaise), limitPaise: rupees(a.limitPaise), v: over > 0 ? tr(', {over} over', { over: rupees(over) }) : '' }),
        short: over > 0 ? tr('{name} is {over} over budget', { name: a.name, over: rupees(over) }) : tr('{name} budget is used up', { name: a.name }),
      });
    } else {
      out.push({
        key, level,
        title: tr('{name} is at {now}% of its budget', { name: a.name, now: now }),
        body: tr('{spentPaise} of {limitPaise} spent. {left} left for the rest of the month.', { spentPaise: rupees(a.spentPaise), limitPaise: rupees(a.limitPaise), left: rupees(left) }),
        short: tr('{name} is at {now}% of budget, {left} left', { name: a.name, now: now, left: rupees(left) }),
      });
    }
  }
  return out;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** "Bigger than usual": compares with the median of the category's earlier expenses. */
export function bigExpenseAlert(name: string, amountPaise: number, earlierPaise: number[], key: string): SpendAlert | null {
  if (earlierPaise.length < BIG_MIN_HISTORY || amountPaise < BIG_MIN_PAISE) return null;
  const usual = median(earlierPaise);
  if (usual <= 0 || amountPaise < usual * BIG_FACTOR) return null;
  const times = Math.floor(amountPaise / usual);
  return {
    key,
    title: tr('Bigger than usual: {amountPaise} on {name}', { amountPaise: rupees(amountPaise), name: name }),
    body: tr('Your usual {name} expense is about {usual}. This one is {times} times that.', { name: name, usual: rupees(usual), times: times }),
    short: tr('{times}× your usual {name} spend', { times: times, name: name }),
  };
}
