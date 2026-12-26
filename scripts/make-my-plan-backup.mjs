// Builds private/my-plan-backup.json: a backup file holding the owner's personal debt and savings plan.
// Restore it on the owner's own phone (Welcome screen or Settings > Backup and restore). It is never shipped inside the app.
// Run: node scripts/make-my-plan-backup.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const plan = JSON.parse(readFileSync(new URL('../tests/fixtures/myPlan.json', import.meta.url), 'utf8'));
const paise = (rupees) => Math.round(rupees * 100);

const accounts = plan.accounts.map((name, i) => ({ id: i + 1, name, opening_paise: 0 }));
const categories = [
  ...plan.incomeCategories.map((name) => ({ name, kind: 'income' })),
  ...plan.expenseCategories.map((name) => ({ name, kind: 'expense' })),
].map((c, i) => ({ id: i + 1, ...c }));

const debts = [];
const debt_payments = [];
plan.debts.forEach((d, i) => {
  debts.push({ id: i + 1, name: d.name, principal_paise: paise(d.principal), note: d.note, rate_pct: d.ratePct ?? 0, interest_start: d.interestStart ?? null });
  for (const [month, amount] of d.pays) {
    debt_payments.push({ id: debt_payments.length + 1, debt_id: i + 1, month, amount_paise: paise(amount), paid: 0, txn_id: null });
  }
});
const goals = plan.goals.map(([name, target], i) => ({ id: i + 1, name, target_paise: paise(target), saved_paise: 0 }));

const backup = {
  app: 'IncomeTracker',
  version: 1,
  exportedAt: new Date().toISOString(),
  tables: { accounts, categories, transactions: [], debts, debt_payments, recurring: [], recurring_log: [], budgets: [], goals, transfers: [], goal_moves: [] },
};
mkdirSync(new URL('../private/', import.meta.url), { recursive: true });
writeFileSync(new URL('../private/my-plan-backup.json', import.meta.url), JSON.stringify(backup));
console.log(`Wrote private/my-plan-backup.json: ${debts.length} debts, ${debt_payments.length} payments, ${goals.length} goals.`);
