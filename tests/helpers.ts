import { vi } from 'vitest';
import plan from './fixtures/myPlan.json';

type Db = typeof import('../src/db');
const g = globalThis as unknown as { __initialSql?: string };

// A brand-new database with only the generic starter data a new user gets.
export async function emptyDb(): Promise<Db> {
  return openDb(undefined);
}

// A new database plus the owner's personal plan (debts, payments, goals, extra categories) from the fixture.
// The app itself ships none of this; the tests use it as realistic data.
export async function freshDb(): Promise<Db> {
  const db = await openDb(undefined);
  for (const name of plan.expenseCategories) db.addCategory(name, 'expense'); // existing names are refused and skipped
  for (const name of plan.incomeCategories) db.addCategory(name, 'income');
  for (const d of plan.debts) {
    db.addDebt({ name: d.name, principalPaise: d.principal * 100, note: d.note, ratePct: d.ratePct ?? 0, interestStart: d.interestStart ?? null });
    const id = db.listDebts().find((x) => x.name === d.name)!.id;
    for (const [month, amount] of d.pays) db.addPayment(id, month as string, (amount as number) * 100);
  }
  for (const [name, target] of plan.goals) db.addGoal(name as string, (target as number) * 100);
  return db;
}

// Opens a database that already holds the given older schema/data, then upgrades it.
export async function upgradedDb(oldSql: string): Promise<Db> {
  return openDb(oldSql);
}

export async function openDb(initialSql: string | undefined, init = true): Promise<Db> {
  vi.resetModules();
  g.__initialSql = initialSql;
  const mod = await import('../src/db');
  if (init) mod.initDb();
  return mod;
}

// The database as it was before this session's changes (what is installed on the phone).
export const OLD_SCHEMA_SQL = `
CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('income','expense')), UNIQUE (name, kind));
CREATE TABLE transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('income','expense')), amount_paise INTEGER NOT NULL CHECK (amount_paise > 0), category_id INTEGER NOT NULL REFERENCES categories(id), account_id INTEGER NOT NULL REFERENCES accounts(id), date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE debts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, principal_paise INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE debt_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, debt_id INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE, month TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK (amount_paise > 0), paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE recurring (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('income','expense')), amount_paise INTEGER NOT NULL CHECK (amount_paise > 0), category_id INTEGER NOT NULL REFERENCES categories(id), account_id INTEGER NOT NULL REFERENCES accounts(id), day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 28), note TEXT NOT NULL DEFAULT '', start_month TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE recurring_log (recurring_id INTEGER NOT NULL REFERENCES recurring(id) ON DELETE CASCADE, month TEXT NOT NULL, PRIMARY KEY (recurring_id, month));
CREATE TABLE budgets (category_id INTEGER PRIMARY KEY REFERENCES categories(id), limit_paise INTEGER NOT NULL CHECK (limit_paise > 0));
CREATE TABLE goals (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, target_paise INTEGER NOT NULL DEFAULT 0, saved_paise INTEGER NOT NULL DEFAULT 0);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO accounts (name) VALUES ('Bank'), ('Cash');
INSERT INTO categories (name, kind) VALUES ('Salary','income'), ('Other income','income'), ('Rent - Chennai','expense'), ('EMI / Debt','expense'), ('Savings','expense');
INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note) VALUES
  ('income', 9600000, 1, 1, '2026-12-01', 'Salary'),
  ('expense', 1805000, 3, 1, '2026-12-02', 'Rent');
INSERT INTO debts (name, principal_paise, note) VALUES ('Gold loan - Girija', 14000000, 'old note'), ('Bhuvana', 2400000, '');
INSERT INTO debt_payments (debt_id, month, amount_paise, paid) VALUES (1, '2027-10', 15289200, 0), (2, '2027-01', 600000, 1);
INSERT INTO recurring (kind, amount_paise, category_id, account_id, day, note, start_month) VALUES ('expense', 1805000, 3, 1, 1, 'Rent', '2026-12');
INSERT INTO recurring_log (recurring_id, month) VALUES (1, '2026-12');
INSERT INTO goals (name, target_paise, saved_paise) VALUES ('Emergency fund', 15315000, 500000);
INSERT INTO settings (key, value) VALUES ('last_backup', '2026-12-20');
`;
