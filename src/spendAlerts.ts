import { addDays } from './bills';
import { BudgetFacts, bigExpenseAlert, budgetAlerts } from './alerts';
import { budgetFacts, categoryName, expenseAmountsIn, getSetting, mainCategoryOf, setSetting } from './db';
import { notifyNow, reminderOn } from './reminders';
import { todayIso } from './format';

export interface AlertSnapshot { month: string; facts: BudgetFacts[]; earlier: Map<number, number[]> }

// Spending alerts are on unless turned off in Settings → Reminders.
export const spendingAlertsOn = () => reminderOn('spending');

/** Call just before saving expenses: what the budgets looked like, and each category's earlier expenses. */
export function snapshotBeforeSave(categoryIds: number[], date: string): AlertSnapshot | null {
  const month = date.slice(0, 7);
  if (!spendingAlertsOn() || month !== todayIso().slice(0, 7)) return null; // only this month's spending
  const earlier = new Map<number, number[]>();
  for (const id of new Set(categoryIds.map(mainCategoryOf))) earlier.set(id, expenseAmountsIn(id, addDays(date, -90), date));
  return { month, facts: budgetFacts(categoryIds, month), earlier };
}

/**
 * Call after saving. Shows a notification for each new alert (when notifications are allowed) and
 * returns a line to add to the "saved" message, or '' when there is nothing to say.
 */
export function alertsAfterSave(snap: AlertSnapshot | null, items: { categoryId: number; amountPaise: number }[]): string {
  if (!snap) return '';
  const shown = (key: string) => Number(getSetting(key) ?? 0);
  const alerts = budgetAlerts(snap.facts, budgetFacts(items.map((i) => i.categoryId), snap.month), snap.month, shown);
  for (const it of items) {
    const main = mainCategoryOf(it.categoryId);
    const key = `alert_big_${main}_${snap.month}_${it.amountPaise}`;
    const big = bigExpenseAlert(categoryName(main), it.amountPaise, snap.earlier.get(main) ?? [], key);
    if (big && !getSetting(key)) alerts.push(big);
  }
  for (const a of alerts) {
    setSetting(a.key, String(a.level ?? 1));
    void notifyNow(a.title, a.body);
  }
  return alerts.map((a) => a.short).join('. ');
}
