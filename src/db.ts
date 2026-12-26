import * as SQLite from 'expo-sqlite';
import { nextDueDate } from './bills';
import { FlowItem, ForecastInput, monthEndOf } from './forecast';
import { addMonths, goalPlan } from './goals';
import { rupees } from './format';
import { tr } from './i18n';

// Money is stored as whole paise (integer) so totals never drift.
export type Kind = 'income' | 'expense';

// A category with a parentId is a sub-category (e.g. Movies under Entertainment). Only two levels.
export interface Category { id: number; name: string; kind: Kind; parentId: number | null }
export interface Account { id: number; name: string }
export interface Txn {
  id: number;
  kind: Kind;
  amountPaise: number;
  categoryId: number;
  categoryName: string;
  accountId: number;
  accountName: string;
  date: string; // YYYY-MM-DD
  note: string;
  tag: string;
  hasReceipt?: number; // 1 when the entry has a receipt photo
}

const db = SQLite.openDatabaseSync('incometracker.db');

function addColumnIfMissing(table: string, column: string, ddl: string): void {
  const cols = db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}

// Older installs limited the recurring day to 1-28. SQLite cannot change a CHECK, so rebuild the table.
function widenRecurringDayLimit(): void {
  const row = db.getFirstSync<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'recurring'");
  if (!row || !row.sql.includes('BETWEEN 1 AND 28')) return;
  db.execSync(`
      CREATE TABLE recurring_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        category_id INTEGER NOT NULL REFERENCES categories(id),
        account_id INTEGER NOT NULL REFERENCES accounts(id),
        day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
        note TEXT NOT NULL DEFAULT '',
        start_month TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO recurring_new SELECT id, kind, amount_paise, category_id, account_id, day, note, start_month, active FROM recurring;
      DROP TABLE recurring;
      ALTER TABLE recurring_new RENAME TO recurring;
    `);
}

// Version 5 adds sub-categories: a parent_id column, and names only need to be unique within their
// parent (so "Other" can sit under both Food and Bills). The old UNIQUE (name, kind) is part of the
// table, so the table is rebuilt; the ids stay the same, so entries, budgets and recurring items keep
// pointing at the right category.
function addSubCategories(): void {
  const cols = db.getAllSync<{ name: string }>('PRAGMA table_info(categories)');
  if (!cols.some((c) => c.name === 'parent_id')) {
    db.execSync(`
      CREATE TABLE categories_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
        parent_id INTEGER REFERENCES categories(id)
      );
      INSERT INTO categories_new (id, name, kind) SELECT id, name, kind FROM categories;
      DROP TABLE categories;
      ALTER TABLE categories_new RENAME TO categories;
    `);
  }
  db.execSync('CREATE UNIQUE INDEX IF NOT EXISTS categories_name_in_parent ON categories (kind, COALESCE(parent_id, 0), name)');
}

// Bump this whenever the tables change. A database with a lower number gets a safety copy, then the upgrade.
export const SCHEMA_VERSION = 11;

export function schemaVersion(): number {
  return db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
}

type SafetyCopyHook = (json: string, fromVersion: number) => void;
let safetyCopyHook: SafetyCopyHook | null = null;

// The app registers a function that stores the JSON (as a file) before an upgrade changes anything.
export function setSafetyCopyHook(fn: SafetyCopyHook | null): void {
  safetyCopyHook = fn;
}

function tableExists(name: string): boolean {
  return !!db.getFirstSync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", name);
}

// Opens the database. For an existing install that needs an upgrade, a safety copy is saved first and the
// whole upgrade runs in one transaction, so a failure leaves the data exactly as it was.
export function initDb(): void {
  const from = schemaVersion();
  const existingInstall = tableExists('accounts');
  if (tableExists('accounts') && from < SCHEMA_VERSION && safetyCopyHook) {
    try {
      safetyCopyHook(exportAll(), from);
    } catch {
      // A failed safety copy must not stop the app from opening.
    }
  }
  db.execSync('PRAGMA journal_mode = WAL;');
  try {
    db.withTransactionSync(applySchema);
  } catch (e) {
    throw new Error(`The database could not be upgraded and was left unchanged. ${e instanceof Error ? e.message : String(e)}`);
  }
  // Someone who already uses the app never sees the first-run welcome screen.
  if (existingInstall && getSetting('welcomed') === null) setSetting('welcomed', '1');
  db.execSync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

function applySchema(): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
      parent_id INTEGER REFERENCES categories(id)
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_txn_date ON transactions(date);
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      principal_paise INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS debt_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debt_id INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      paid INTEGER NOT NULL DEFAULT 0,
      txn_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS recurring (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
      note TEXT NOT NULL DEFAULT '',
      start_month TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS recurring_log (
      recurring_id INTEGER NOT NULL REFERENCES recurring(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      PRIMARY KEY (recurring_id, month)
    );
    CREATE TABLE IF NOT EXISTS budgets (
      category_id INTEGER PRIMARY KEY REFERENCES categories(id),
      limit_paise INTEGER NOT NULL CHECK (limit_paise > 0)
    );
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      target_paise INTEGER NOT NULL DEFAULT 0,
      saved_paise INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_account INTEGER NOT NULL REFERENCES accounts(id),
      to_account INTEGER NOT NULL REFERENCES accounts(id),
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS goal_moves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      goal_id INTEGER NOT NULL REFERENCES goals(id),
      amount_paise INTEGER NOT NULL,
      txn_id INTEGER,
      date TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'bill' CHECK (kind IN ('bill','subscription')),
      amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
      variable INTEGER NOT NULL DEFAULT 0,
      freq TEXT NOT NULL DEFAULT 'monthly',
      next_due TEXT NOT NULL,
      anchor_day INTEGER NOT NULL,
      category_id INTEGER REFERENCES categories(id),
      account_id INTEGER REFERENCES accounts(id),
      remind_days INTEGER NOT NULL DEFAULT 2,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS lent (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      date TEXT NOT NULL,
      due_date TEXT,
      account_id INTEGER REFERENCES accounts(id),
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS splits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      total_paise INTEGER NOT NULL CHECK (total_paise > 0),
      date TEXT NOT NULL,
      txn_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS lent_repayments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lent_id INTEGER NOT NULL REFERENCES lent(id) ON DELETE CASCADE,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      date TEXT NOT NULL,
      account_id INTEGER REFERENCES accounts(id),
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS bill_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
      due_date TEXT NOT NULL,
      paid_on TEXT,
      amount_paise INTEGER NOT NULL DEFAULT 0,
      skipped INTEGER NOT NULL DEFAULT 0,
      txn_id INTEGER
    );
  `);
  // Older installs: add the column that links a paid debt payment to its expense entry.
  const payCols = db.getAllSync<{ name: string }>('PRAGMA table_info(debt_payments)');
  if (!payCols.some((c) => c.name === 'txn_id')) db.execSync('ALTER TABLE debt_payments ADD COLUMN txn_id INTEGER');
  addColumnIfMissing('accounts', 'opening_paise', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('debts', 'rate_pct', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('debts', 'interest_start', 'TEXT');
  addColumnIfMissing('transactions', 'tag', "TEXT NOT NULL DEFAULT ''");
  // v6: what kind of debt it is, the day of the month payments fall due, and whether paying adds an expense.
  addColumnIfMissing('debts', 'type', "TEXT NOT NULL DEFAULT 'other'");
  addColumnIfMissing('debts', 'due_day', 'INTEGER');
  addColumnIfMissing('debts', 'log_expense', 'INTEGER NOT NULL DEFAULT 1');
  // v9: a savings goal can have a month to reach it by, its own icon and colour, and can be closed.
  addColumnIfMissing('goals', 'target_month', 'TEXT');
  addColumnIfMissing('goals', 'icon', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('goals', 'color', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('goals', 'closed_at', 'TEXT');
  // v10: money lent as a friend's share of a bill you paid points at that split.
  addColumnIfMissing('lent', 'split_id', 'INTEGER');
  // v11: an entry can have a receipt photo (the address of a file in the app's receipts folder).
  addColumnIfMissing('transactions', 'receipt', 'TEXT');
  widenRecurringDayLimit();
  addSubCategories();
  seedDefaults();
}

// Generic starter accounts and categories for a new install (only when the tables are empty).
function seedDefaults(): void {
  const hasAccounts = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM accounts');
  if (!hasAccounts || hasAccounts.n === 0) {
    for (const name of ['Bank', 'Cash']) {
      db.runSync('INSERT INTO accounts (name) VALUES (?)', name);
    }
  }
  const hasCats = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
  if (!hasCats || hasCats.n === 0) {
    // 'EMI / Debt', 'Savings' and 'Other income' are also used by the debt and goal features.
    const income = ['Salary', 'Business', 'Other income'];
    const expense = [
      'Food',
      'Transport',
      'Rent',
      'Bills',
      'Shopping',
      'Health',
      'Education',
      'Entertainment',
      'EMI / Debt',
      'Savings',
      'Other',
    ];
    for (const name of income) db.runSync('INSERT INTO categories (name, kind) VALUES (?, ?)', name, 'income');
    for (const name of expense) db.runSync('INSERT INTO categories (name, kind) VALUES (?, ?)', name, 'expense');
  }
}

export interface Debt {
  id: number;
  name: string;
  principalPaise: number;
  note: string;
  plannedPaise: number;
  paidPaise: number;
  nextMonth: string | null;
  ratePct: number;
  interestStart: string | null;
  type: string; // a DebtType key, see src/debtTypes.ts
  dueDay: number | null; // 1-31
  logExpense: boolean; // marking a payment paid adds an expense entry
  nextPaise: number | null; // amount of the next unpaid payment
}
export interface DebtPayment { id: number; month: string; amountPaise: number; paid: boolean }

export function listDebts(): Debt[] {
  return db
    .getAllSync<Omit<Debt, 'logExpense'> & { logExpense: number }>(
      `SELECT d.id, d.name, d.principal_paise AS principalPaise, d.note, d.rate_pct AS ratePct, d.interest_start AS interestStart,
              d.type, d.due_day AS dueDay, d.log_expense AS logExpense,
              COALESCE((SELECT SUM(amount_paise) FROM debt_payments p WHERE p.debt_id = d.id), 0) AS plannedPaise,
              COALESCE((SELECT SUM(amount_paise) FROM debt_payments p WHERE p.debt_id = d.id AND p.paid = 1), 0) AS paidPaise,
              (SELECT MIN(month) FROM debt_payments p WHERE p.debt_id = d.id AND p.paid = 0) AS nextMonth,
              (SELECT amount_paise FROM debt_payments p WHERE p.debt_id = d.id AND p.paid = 0 ORDER BY month, id LIMIT 1) AS nextPaise
         FROM debts d ORDER BY d.id`,
    )
    .map((d) => ({ ...d, logExpense: d.logExpense === 1 }));
}

export function listDebtPayments(debtId: number): DebtPayment[] {
  return db
    .getAllSync<{ id: number; month: string; amountPaise: number; paid: number }>(
      'SELECT id, month, amount_paise AS amountPaise, paid FROM debt_payments WHERE debt_id = ? ORDER BY month, id',
      debtId,
    )
    .map((p) => ({ ...p, paid: p.paid === 1 }));
}

// Ticking a payment records an expense (today, first account, "EMI / Debt" category) and links it;
// unticking removes that expense again so Home's totals stay right.
export function setPaymentPaid(id: number, paid: boolean, todayIso: string): void {
  db.withTransactionSync(() => {
    const p = db.getFirstSync<{ month: string; amount_paise: number; txn_id: number | null; name: string; log_expense: number }>(
      'SELECT p.month, p.amount_paise, p.txn_id, d.name, d.log_expense FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.id = ?',
      id,
    );
    if (!p) return;
    if (paid) {
      if (p.txn_id !== null) return;
      // Some debts (often credit cards, whose purchases are already entered as expenses) add no entry.
      if (p.log_expense === 0) {
        db.runSync('UPDATE debt_payments SET paid = 1 WHERE id = ?', id);
        return;
      }
      const cat =
        db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND name = 'EMI / Debt' AND parent_id IS NULL") ??
        db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND parent_id IS NULL ORDER BY id");
      const acc = db.getFirstSync<{ id: number }>('SELECT id FROM accounts ORDER BY id');
      if (!cat || !acc) {
        db.runSync('UPDATE debt_payments SET paid = 1 WHERE id = ?', id);
        return;
      }
      const r = db.runSync(
        "INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note) VALUES ('expense', ?, ?, ?, ?, ?)",
        p.amount_paise, cat.id, acc.id, todayIso, `Debt: ${p.name} (${p.month})`,
      );
      db.runSync('UPDATE debt_payments SET paid = 1, txn_id = ? WHERE id = ?', r.lastInsertRowId, id);
    } else {
      if (p.txn_id !== null) db.runSync('DELETE FROM transactions WHERE id = ?', p.txn_id);
      db.runSync('UPDATE debt_payments SET paid = 0, txn_id = NULL WHERE id = ?', id);
    }
  });
}

// Main categories in the order they were added, each followed by its own sub-categories.
export function getCategories(kind: Kind): Category[] {
  return db.getAllSync<Category>(
    `SELECT id, name, kind, parent_id AS parentId FROM categories WHERE kind = ?
      ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, id`,
    kind,
  );
}

// How a category is shown on its own: "Entertainment › Movies" for a sub-category.
export const SUB_SEPARATOR = ' \u203a ';
const FULL_NAME = `CASE WHEN pc.id IS NULL THEN c.name ELSE pc.name || '${SUB_SEPARATOR}' || c.name END`;
const PARENT_JOIN = 'LEFT JOIN categories pc ON pc.id = c.parent_id';
// Matches a category and, for a main category, all its sub-categories.
const IN_FAMILY = '(SELECT id FROM categories WHERE id = ? OR parent_id = ?)';

export function getAccounts(): Account[] {
  return db.getAllSync<Account>('SELECT id, name FROM accounts ORDER BY id');
}

// Returns an error message, or null on success.
function guard(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    const msg = String(e);
    if (msg.includes('UNIQUE')) return tr('That name already exists.');
    return tr('Something went wrong. Please try again.');
  }
}

// parentId makes it a sub-category of that main category.
export function addCategory(name: string, kind: Kind, parentId: number | null = null): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  if (parentId !== null) {
    const parent = db.getFirstSync<{ kind: Kind; parent_id: number | null }>('SELECT kind, parent_id FROM categories WHERE id = ?', parentId);
    if (!parent || parent.kind !== kind) return tr('That main category no longer exists.');
    if (parent.parent_id !== null) return tr('A sub-category cannot have its own sub-categories.');
  }
  return guard(() => db.runSync('INSERT INTO categories (name, kind, parent_id) VALUES (?, ?, ?)', n, kind, parentId));
}

// Puts a category under a main category (parentId), or makes it a main category again (null).
// Its entries move with it. A category that has its own sub-categories cannot go under another one,
// and a budget only exists on main categories, so a main category's budget is removed when it moves under one.
export function moveCategory(id: number, parentId: number | null): string | null {
  const c = db.getFirstSync<{ name: string; kind: Kind; parent_id: number | null }>('SELECT name, kind, parent_id FROM categories WHERE id = ?', id);
  if (!c) return tr('That category no longer exists.');
  if (c.parent_id === parentId) return null;
  if (parentId !== null) {
    if (parentId === id) return tr('A category cannot go under itself.');
    const parent = db.getFirstSync<{ name: string; kind: Kind; parent_id: number | null }>('SELECT name, kind, parent_id FROM categories WHERE id = ?', parentId);
    if (!parent || parent.kind !== c.kind) return tr('That main category no longer exists.');
    if (parent.parent_id !== null) return tr('Pick a main category, not a sub-category.');
    if (categorySubCount(id) > 0) return tr('{name} has its own sub-categories. Move or delete them first.', { name: c.name });
  }
  return guard(() =>
    db.withTransactionSync(() => {
      db.runSync('UPDATE categories SET parent_id = ? WHERE id = ?', parentId, id);
      if (parentId !== null) db.runSync('DELETE FROM budgets WHERE category_id = ?', id);
    }),
  );
}

export function hasBudget(categoryId: number): boolean {
  return !!db.getFirstSync('SELECT 1 FROM budgets WHERE category_id = ?', categoryId);
}

export function categorySubCount(id: number): number {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?', id)?.n ?? 0;
}

export function renameCategory(id: number, name: string): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  return guard(() => db.runSync('UPDATE categories SET name = ? WHERE id = ?', n, id));
}

export function categoryUseCount(id: number): number {
  const t = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', id)?.n ?? 0;
  const r = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM recurring WHERE category_id = ?', id)?.n ?? 0;
  const b = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM bills WHERE category_id = ?', id)?.n ?? 0;
  return t + r + b;
}

export function deleteCategory(id: number): void {
  db.runSync('DELETE FROM categories WHERE id = ?', id);
}

export function addAccount(name: string): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  return guard(() => db.runSync('INSERT INTO accounts (name) VALUES (?)', n));
}

export function renameAccount(id: number, name: string): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  return guard(() => db.runSync('UPDATE accounts SET name = ? WHERE id = ?', n, id));
}

export function accountUseCount(id: number): number {
  const t = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions WHERE account_id = ?', id)?.n ?? 0;
  const r = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM recurring WHERE account_id = ?', id)?.n ?? 0;
  const x = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transfers WHERE from_account = ? OR to_account = ?', id, id)?.n ?? 0;
  const b = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM bills WHERE account_id = ?', id)?.n ?? 0;
  const l = db.getFirstSync<{ n: number }>(
    'SELECT (SELECT COUNT(*) FROM lent WHERE account_id = ?) + (SELECT COUNT(*) FROM lent_repayments WHERE account_id = ?) AS n', id, id,
  )?.n ?? 0;
  return t + r + x + b + l;
}

export interface Recurring {
  id: number;
  kind: Kind;
  amountPaise: number;
  categoryId: number;
  categoryName: string;
  accountId: number;
  accountName: string;
  day: number;
  note: string;
  active: boolean;
}

export function listRecurring(): Recurring[] {
  return db
    .getAllSync<Omit<Recurring, 'active'> & { active: number }>(
      `SELECT r.id, r.kind, r.amount_paise AS amountPaise, r.category_id AS categoryId, ${FULL_NAME} AS categoryName,
              r.account_id AS accountId, a.name AS accountName, r.day, r.note, r.active
         FROM recurring r JOIN categories c ON c.id = r.category_id ${PARENT_JOIN} JOIN accounts a ON a.id = r.account_id
        ORDER BY r.day, r.id`,
    )
    .map((r) => ({ ...r, active: r.active === 1 }));
}

export function addRecurring(r: {
  kind: Kind;
  amountPaise: number;
  categoryId: number;
  accountId: number;
  day: number;
  note: string;
}): void {
  db.runSync(
    'INSERT INTO recurring (kind, amount_paise, category_id, account_id, day, note, start_month) VALUES (?, ?, ?, ?, ?, ?, ?)',
    r.kind, r.amountPaise, r.categoryId, r.accountId, r.day, r.note, localMonth(),
  );
}

export function updateRecurring(
  id: number,
  r: { kind: Kind; amountPaise: number; categoryId: number; accountId: number; day: number; note: string },
): void {
  db.runSync(
    'UPDATE recurring SET kind = ?, amount_paise = ?, category_id = ?, account_id = ?, day = ?, note = ? WHERE id = ?',
    r.kind, r.amountPaise, r.categoryId, r.accountId, r.day, r.note, id,
  );
}

// Resuming starts again from the current month, so the months it was paused are not filled in afterwards.
export function setRecurringActive(id: number, active: boolean): void {
  if (active) db.runSync('UPDATE recurring SET active = 1, start_month = ? WHERE id = ?', localMonth(), id);
  else db.runSync('UPDATE recurring SET active = 0 WHERE id = ?', id);
}

export function deleteRecurring(id: number): void {
  db.runSync('DELETE FROM recurring_log WHERE recurring_id = ?', id);
  db.runSync('DELETE FROM recurring WHERE id = ?', id);
}

function localMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Creates an entry for every active recurring item whose due date (since its start month)
// has arrived and has not been created yet. Returns how many entries were added.
export function applyDueRecurring(todayIso: string): number {
  const thisMonth = todayIso.slice(0, 7);
  let added = 0;
  db.withTransactionSync(() => {
    const items = db.getAllSync<{
      id: number; kind: Kind; amount_paise: number; category_id: number; account_id: number;
      day: number; note: string; start_month: string;
    }>('SELECT id, kind, amount_paise, category_id, account_id, day, note, start_month FROM recurring WHERE active = 1');
    for (const it of items) {
      let [y, m] = it.start_month.split('-').map(Number);
      for (;;) {
        const month = `${y}-${String(m).padStart(2, '0')}`;
        if (month > thisMonth) break;
        const day = Math.min(it.day, new Date(y, m, 0).getDate()); // short months use their last day
        const date = `${month}-${String(day).padStart(2, '0')}`;
        if (date <= todayIso) {
          const res = db.runSync('INSERT OR IGNORE INTO recurring_log (recurring_id, month) VALUES (?, ?)', it.id, month);
          if (res.changes > 0) {
            db.runSync(
              'INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note) VALUES (?, ?, ?, ?, ?, ?)',
              it.kind, it.amount_paise, it.category_id, it.account_id, date, it.note ? `${it.note} (recurring)` : 'Recurring',
            );
            added++;
          }
        }
        m++;
        if (m > 12) { m = 1; y++; }
      }
    }
  });
  return added;
}

export function deleteAccount(id: number): void {
  db.runSync('DELETE FROM accounts WHERE id = ?', id);
}

export interface TxnInput {
  kind: Kind;
  amountPaise: number;
  categoryId: number;
  accountId: number;
  date: string;
  note: string;
  tag?: string;
}

export function addTransaction(t: TxnInput): number {
  return Number(db.runSync(
    'INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note, tag) VALUES (?, ?, ?, ?, ?, ?, ?)',
    t.kind, t.amountPaise, t.categoryId, t.accountId, t.date, t.note, (t.tag ?? '').trim(),
  ).lastInsertRowId);
}

// ---------- Receipt photos ----------
export function getReceipt(txnId: number): string | null {
  return db.getFirstSync<{ r: string | null }>('SELECT receipt AS r FROM transactions WHERE id = ?', txnId)?.r ?? null;
}

export function setReceipt(txnId: number, uri: string | null): void {
  db.runSync('UPDATE transactions SET receipt = ? WHERE id = ?', uri, txnId);
}

/** Ids of the entries that have a receipt photo (for the camera mark in lists). */
export function entriesWithReceipts(): Set<number> {
  return new Set(db.getAllSync<{ id: number }>('SELECT id FROM transactions WHERE receipt IS NOT NULL').map((r) => r.id));
}

export function receiptsInUse(): string[] {
  return db.getAllSync<{ r: string }>('SELECT receipt AS r FROM transactions WHERE receipt IS NOT NULL').map((x) => x.r);
}

// Entries from a bank statement, saved all-or-nothing. Returns their ids so the import can be undone.
export function addImportedEntries(entries: TxnInput[]): number[] {
  const ids: number[] = [];
  db.withTransactionSync(() => {
    for (const t of entries) {
      const r = db.runSync(
        'INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note, tag) VALUES (?, ?, ?, ?, ?, ?, ?)',
        t.kind, t.amountPaise, t.categoryId, t.accountId, t.date, t.note, (t.tag ?? '').trim(),
      );
      ids.push(Number(r.lastInsertRowId));
    }
  });
  return ids;
}

/** Removes entries added by an import (Undo). Entries linked to debts or goals are handled as by deleteTransaction. */
export function deleteImportedEntries(ids: number[]): void {
  for (const id of ids) deleteTransaction(id);
}

// One bill shared between several categories: the parts must add up to the total. Saved all-or-nothing.
export function addSplitTransactions(
  t: Omit<TxnInput, 'amountPaise' | 'categoryId'>,
  parts: { categoryId: number; amountPaise: number }[],
  totalPaise: number,
): string | null {
  if (parts.length < 2) return tr('Add at least two parts.');
  if (parts.some((p) => !Number.isInteger(p.amountPaise) || p.amountPaise <= 0)) return tr('Every part needs an amount.');
  const sum = parts.reduce((a, p) => a + p.amountPaise, 0);
  if (sum !== totalPaise) return tr('The parts must add up to the total.');
  const n = parts.length;
  db.withTransactionSync(() => {
    parts.forEach((p, i) => {
      addTransaction({ ...t, categoryId: p.categoryId, amountPaise: p.amountPaise, note: `${t.note ? t.note + ' ' : ''}(split ${i + 1}/${n})` });
    });
  });
  return null;
}

// Copies an entry to another date (usually today). Returns false when the entry does not exist.
export function duplicateTransaction(id: number, dateIso: string): boolean {
  const r = db.runSync(
    `INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note, tag)
     SELECT kind, amount_paise, category_id, account_id, ?, note, tag FROM transactions WHERE id = ?`,
    dateIso, id,
  );
  return r.changes > 0;
}

export interface Template { kind: Kind; amountPaise: number; categoryId: number; categoryName: string; accountId: number; note: string; tag: string }

// The entries you repeat most recently, one per distinct combination, for one-tap re-entry.
export function recentTemplates(kind: Kind, limit = 6): Template[] {
  return db.getAllSync<Template>(
    `SELECT t.kind, t.amount_paise AS amountPaise, t.category_id AS categoryId, ${FULL_NAME} AS categoryName,
            t.account_id AS accountId, t.note, t.tag
       FROM transactions t JOIN categories c ON c.id = t.category_id ${PARENT_JOIN}
      WHERE t.kind = ? AND t.note NOT LIKE '%(recurring)' AND t.note NOT LIKE '%(split %'
      GROUP BY t.category_id, t.account_id, t.amount_paise, t.note, t.tag
      ORDER BY MAX(t.id) DESC LIMIT ?`,
    kind, limit,
  );
}

export function listTags(): string[] {
  return db.getAllSync<{ tag: string }>("SELECT tag FROM transactions WHERE tag <> '' GROUP BY tag ORDER BY MAX(id) DESC").map((r) => r.tag);
}

export function expenseByTag(monthPrefix: string): { name: string; paise: number }[] {
  return db.getAllSync<{ name: string; paise: number }>(
    `SELECT tag AS name, SUM(amount_paise) AS paise FROM transactions
      WHERE kind = 'expense' AND tag <> '' AND date LIKE ? GROUP BY tag ORDER BY paise DESC`,
    `${monthPrefix}%`,
  );
}

// Deleting an expense that came from a debt payment also marks that payment as unpaid.
export function deleteTransaction(id: number): void {
  db.withTransactionSync(() => {
    db.runSync('UPDATE debt_payments SET paid = 0, txn_id = NULL WHERE txn_id = ?', id);
    db.runSync('DELETE FROM goal_moves WHERE txn_id = ?', id);
    db.runSync('UPDATE bill_payments SET txn_id = NULL WHERE txn_id = ?', id); // the bill stays paid; only its entry goes
    db.runSync('UPDATE splits SET txn_id = NULL WHERE txn_id = ?', id); // the friends still owe their shares
    db.runSync('DELETE FROM transactions WHERE id = ?', id);
  });
}

export function updateTransaction(id: number, t: TxnInput): void {
  db.runSync(
    'UPDATE transactions SET kind = ?, amount_paise = ?, category_id = ?, account_id = ?, date = ?, note = ?, tag = ? WHERE id = ?',
    t.kind, t.amountPaise, t.categoryId, t.accountId, t.date, t.note, (t.tag ?? '').trim(), id,
  );
  db.runSync('UPDATE goal_moves SET amount_paise = CASE WHEN amount_paise < 0 THEN -? ELSE ? END WHERE txn_id = ?', t.amountPaise, t.amountPaise, id);
}

export function listTransactions(monthPrefix?: string): Txn[] {
  const where = monthPrefix ? 'WHERE t.date LIKE ?' : '';
  const args = monthPrefix ? [`${monthPrefix}%`] : [];
  return db.getAllSync<Txn>(
    `SELECT t.id, t.kind, t.amount_paise AS amountPaise, t.category_id AS categoryId,
            ${FULL_NAME} AS categoryName, t.account_id AS accountId, a.name AS accountName,
            t.date, t.note, t.tag, (t.receipt IS NOT NULL) AS hasReceipt
       FROM transactions t
       JOIN categories c ON c.id = t.category_id ${PARENT_JOIN}
       JOIN accounts a ON a.id = t.account_id
       ${where}
      ORDER BY t.date DESC, t.id DESC`,
    ...args,
  );
}

export function monthSummary(monthPrefix: string): { incomePaise: number; expensePaise: number } {
  const row = db.getFirstSync<{ income: number | null; expense: number | null }>(
    `SELECT
       SUM(CASE WHEN kind = 'income' THEN amount_paise END) AS income,
       SUM(CASE WHEN kind = 'expense' THEN amount_paise END) AS expense
     FROM transactions WHERE date LIKE ?`,
    `${monthPrefix}%`,
  );
  return { incomePaise: row?.income ?? 0, expensePaise: row?.expense ?? 0 };
}

export function expenseByCategory(monthPrefix: string): { name: string; paise: number }[] {
  return db.getAllSync<{ name: string; paise: number }>(
    `SELECT m.name AS name, SUM(t.amount_paise) AS paise
       FROM transactions t JOIN categories c ON c.id = t.category_id JOIN categories m ON m.id = COALESCE(c.parent_id, c.id)
      WHERE t.kind = 'expense' AND t.date LIKE ?
      GROUP BY m.id ORDER BY paise DESC`,
    `${monthPrefix}%`,
  );
}

// ---------- Settings (key/value) ----------
export function getSetting(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  db.runSync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

// ---------- Budgets ----------
export interface BudgetRow { categoryId: number; name: string; limitPaise: number | null; spentPaise: number }

export function budgetRows(monthPrefix: string): BudgetRow[] {
  return db.getAllSync<BudgetRow>(
    `SELECT c.id AS categoryId, c.name AS name, b.limit_paise AS limitPaise,
            COALESCE((SELECT SUM(t.amount_paise) FROM transactions t JOIN categories tc ON tc.id = t.category_id
                       WHERE COALESCE(tc.parent_id, tc.id) = c.id AND t.kind = 'expense' AND t.date LIKE ?), 0) AS spentPaise
       FROM categories c LEFT JOIN budgets b ON b.category_id = c.id
      WHERE c.kind = 'expense' AND c.parent_id IS NULL ORDER BY c.id`,
    `${monthPrefix}%`,
  );
}

/** The main category of a category (itself when it is a main category). */
export function mainCategoryOf(categoryId: number): number {
  const r = db.getFirstSync<{ id: number }>('SELECT COALESCE(parent_id, id) AS id FROM categories WHERE id = ?', categoryId);
  return r?.id ?? categoryId;
}

/** Budget and spending this month for the main categories of the given categories (for spending alerts). */
export function budgetFacts(categoryIds: number[], monthPrefix: string): BudgetRow[] {
  const mains = new Set(categoryIds.map(mainCategoryOf));
  return budgetRows(monthPrefix).filter((r) => mains.has(r.categoryId));
}

/** Amounts of the expenses in a main category (and its sub-categories) dated from `since` to `until`. */
export function expenseAmountsIn(mainCategoryId: number, since: string, until: string): number[] {
  return db
    .getAllSync<{ a: number }>(
      `SELECT t.amount_paise AS a FROM transactions t JOIN categories c ON c.id = t.category_id
        WHERE t.kind = 'expense' AND COALESCE(c.parent_id, c.id) = ? AND t.date >= ? AND t.date <= ?`,
      mainCategoryId, since, until,
    )
    .map((r) => r.a);
}

export function categoryName(categoryId: number): string {
  return db.getFirstSync<{ name: string }>('SELECT name FROM categories WHERE id = ?', categoryId)?.name ?? '';
}

export function setBudget(categoryId: number, limitPaise: number | null): void {
  if (limitPaise === null) db.runSync('DELETE FROM budgets WHERE category_id = ?', categoryId);
  else
    db.runSync(
      'INSERT INTO budgets (category_id, limit_paise) VALUES (?, ?) ON CONFLICT(category_id) DO UPDATE SET limit_paise = excluded.limit_paise',
      categoryId,
      limitPaise,
    );
}

// ---------- Savings goals ----------
export interface Goal {
  id: number;
  name: string;
  targetPaise: number;
  savedPaise: number;
  startPaise: number; // an amount typed in before money moves were recorded
  targetMonth: string | null; // YYYY-MM
  icon: string; // Ionicons name; '' = pick one from the name
  color: string; // '' = pick one from the name
  closedAt: string | null;
  monthPaise: number; // net saved this month (only when listGoals is given today)
  recentPaise: number; // net saved over the last three months (only when listGoals is given today)
  firstMonth: string | null; // month of the first money moved in
}
export interface GoalOpts { targetMonth?: string | null; icon?: string; color?: string }
export interface GoalMove { id: number; amountPaise: number; date: string; txnId: number | null; accountName: string | null }

export function listGoals(today?: string): Goal[] {
  const month = today ? today.slice(0, 7) : '0000-00';
  const from = today ? `${addMonths(month, -2)}-01` : '9999-99-99';
  return db.getAllSync<Goal>(
    `SELECT g.id, g.name, g.target_paise AS targetPaise, g.saved_paise AS startPaise,
            g.saved_paise + COALESCE((SELECT SUM(m.amount_paise) FROM goal_moves m WHERE m.goal_id = g.id), 0) AS savedPaise,
            g.target_month AS targetMonth, g.icon, g.color, g.closed_at AS closedAt,
            COALESCE((SELECT SUM(m.amount_paise) FROM goal_moves m WHERE m.goal_id = g.id AND m.date LIKE ?), 0) AS monthPaise,
            COALESCE((SELECT SUM(m.amount_paise) FROM goal_moves m WHERE m.goal_id = g.id AND m.date >= ?), 0) AS recentPaise,
            (SELECT substr(MIN(m.date), 1, 7) FROM goal_moves m WHERE m.goal_id = g.id) AS firstMonth
       FROM goals g ORDER BY g.id`,
    `${month}%`, from,
  );
}

export function addGoal(name: string, targetPaise: number, opts: GoalOpts = {}): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  if (opts.targetMonth && targetPaise <= 0) return tr('Enter a target amount to save by a month.');
  return guard(() =>
    db.runSync(
      'INSERT INTO goals (name, target_paise, target_month, icon, color) VALUES (?, ?, ?, ?, ?)',
      n, targetPaise, opts.targetMonth ?? null, opts.icon ?? '', opts.color ?? '',
    ),
  );
}

export function goalIdByName(name: string): number | null {
  return db.getFirstSync<{ id: number }>('SELECT id FROM goals WHERE name = ?', name.trim())?.id ?? null;
}

// Options left out keep their current value.
export function updateGoal(id: number, name: string, targetPaise: number, opts: GoalOpts = {}): string | null {
  const n = name.trim();
  if (!n) return tr('Enter a name.');
  const cur = db.getFirstSync<{ target_month: string | null; icon: string; color: string }>('SELECT target_month, icon, color FROM goals WHERE id = ?', id);
  if (!cur) return tr('That goal no longer exists.');
  const month = opts.targetMonth === undefined ? cur.target_month : opts.targetMonth;
  if (month && targetPaise <= 0) return tr('Enter a target amount to save by a month.');
  return guard(() =>
    db.runSync(
      'UPDATE goals SET name = ?, target_paise = ?, target_month = ?, icon = ?, color = ? WHERE id = ?',
      n, targetPaise, month, opts.icon ?? cur.icon, opts.color ?? cur.color, id,
    ),
  );
}

// A closed goal is kept with its history but leaves the active list and the forecast. null opens it again.
export function setGoalClosed(id: number, closedAt: string | null): void {
  db.runSync('UPDATE goals SET closed_at = ? WHERE id = ?', closedAt, id);
}

// Putting money into a goal records a "Savings" expense; taking it out records "Other income".
// Both entries are linked, so deleting or editing them in Entries keeps the goal balance right.
// Returns an error message, or null on success.
export function moveGoalMoney(goalId: number, deltaPaise: number, date: string, accountId: number | null = null): string | null {
  const goal = listGoals().find((g) => g.id === goalId);
  if (!goal) return tr('That goal no longer exists.');
  if (deltaPaise === 0) return tr('Enter an amount.');
  if (deltaPaise < 0 && -deltaPaise > goal.savedPaise) return tr('Only {savedPaise} is saved in this goal.', { savedPaise: rupees(goal.savedPaise) });
  const kind: Kind = deltaPaise > 0 ? 'expense' : 'income';
  const catId = categoryIdByName(kind, deltaPaise > 0 ? 'Savings' : 'Other income');
  const accId = accountId ?? firstAccountId();
  if (catId === null || accId === null) return tr('Add a category and an account first.');
  db.withTransactionSync(() => {
    const t = db.runSync(
      'INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note) VALUES (?, ?, ?, ?, ?, ?)',
      kind, Math.abs(deltaPaise), catId, accId, date, `${deltaPaise > 0 ? 'Saved to' : 'Taken from'} ${goal.name}`,
    );
    db.runSync('INSERT INTO goal_moves (goal_id, amount_paise, txn_id, date) VALUES (?, ?, ?, ?)', goalId, deltaPaise, t.lastInsertRowId, date);
  });
  return null;
}

// Newest first.
export function listGoalMoves(goalId: number): GoalMove[] {
  return db.getAllSync<GoalMove>(
    `SELECT m.id, m.amount_paise AS amountPaise, m.date, m.txn_id AS txnId, a.name AS accountName
       FROM goal_moves m LEFT JOIN transactions t ON t.id = m.txn_id LEFT JOIN accounts a ON a.id = t.account_id
      WHERE m.goal_id = ? ORDER BY m.date DESC, m.id DESC`,
    goalId,
  );
}

// Removes a move and the entry it made.
export function deleteGoalMove(id: number): void {
  const m = db.getFirstSync<{ txn_id: number | null }>('SELECT txn_id FROM goal_moves WHERE id = ?', id);
  if (!m) return;
  if (m.txn_id !== null) deleteTransaction(m.txn_id);
  db.runSync('DELETE FROM goal_moves WHERE id = ?', id);
}

function categoryIdByName(kind: Kind, name: string): number | null {
  const row =
    db.getFirstSync<{ id: number }>('SELECT id FROM categories WHERE kind = ? AND name = ? AND parent_id IS NULL', kind, name) ??
    db.getFirstSync<{ id: number }>('SELECT id FROM categories WHERE kind = ? AND parent_id IS NULL ORDER BY id', kind);
  return row?.id ?? null;
}

function firstAccountId(): number | null {
  return db.getFirstSync<{ id: number }>('SELECT id FROM accounts ORDER BY id')?.id ?? null;
}

// Entries already recorded for the goal stay in the list; only the goal and its links go.
export function deleteGoal(id: number): void {
  db.runSync('DELETE FROM goal_moves WHERE goal_id = ?', id);
  db.runSync('DELETE FROM goals WHERE id = ?', id);
}

// ---------- Reports ----------
export function monthlyTotals(endMonth: string, count: number): { month: string; incomePaise: number; expensePaise: number }[] {
  let [y, m] = endMonth.split('-').map(Number);
  const out: { month: string; incomePaise: number; expensePaise: number }[] = [];
  for (let i = 0; i < count; i++) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    out.unshift({ month, ...monthSummary(month) });
    m--;
    if (m < 1) { m = 12; y--; }
  }
  return out;
}

// ---------- Reports over any date range (from and to are YYYY-MM-DD, both included) ----------
export interface NamedAmount { name: string; paise: number }
export interface MonthTotals { month: string; incomePaise: number; expensePaise: number }

export function rangeSummary(from: string, to: string): { incomePaise: number; expensePaise: number; count: number } {
  const row = db.getFirstSync<{ income: number | null; expense: number | null; n: number }>(
    `SELECT SUM(CASE WHEN kind = 'income' THEN amount_paise END) AS income,
            SUM(CASE WHEN kind = 'expense' THEN amount_paise END) AS expense,
            COUNT(*) AS n
       FROM transactions WHERE date BETWEEN ? AND ?`,
    from, to,
  );
  return { incomePaise: row?.income ?? 0, expensePaise: row?.expense ?? 0, count: row?.n ?? 0 };
}

// Totals per main category; entries filed under a sub-category count towards its main category.
export function byCategoryRange(kind: Kind, from: string, to: string): (NamedAmount & { categoryId: number; count: number })[] {
  return db.getAllSync<NamedAmount & { categoryId: number; count: number }>(
    `SELECT m.id AS categoryId, m.name AS name, SUM(t.amount_paise) AS paise, COUNT(*) AS count
       FROM transactions t JOIN categories c ON c.id = t.category_id JOIN categories m ON m.id = COALESCE(c.parent_id, c.id)
      WHERE t.kind = ? AND t.date BETWEEN ? AND ?
      GROUP BY m.id ORDER BY paise DESC`,
    kind, from, to,
  );
}

// Inside one main category: a row per sub-category, plus one for entries filed under the main category itself.
export function bySubCategoryRange(mainId: number, from: string, to: string): (NamedAmount & { categoryId: number; count: number; general: boolean })[] {
  return db
    .getAllSync<NamedAmount & { categoryId: number; count: number; general: number }>(
      `SELECT c.id AS categoryId, c.name AS name, SUM(t.amount_paise) AS paise, COUNT(*) AS count, c.parent_id IS NULL AS general
         FROM transactions t JOIN categories c ON c.id = t.category_id
        WHERE t.category_id IN ${IN_FAMILY} AND t.date BETWEEN ? AND ?
        GROUP BY c.id ORDER BY paise DESC`,
      mainId, mainId, from, to,
    )
    .map((r) => ({ ...r, general: r.general === 1 }));
}

export function expenseByTagRange(from: string, to: string): NamedAmount[] {
  return db.getAllSync<NamedAmount>(
    `SELECT tag AS name, SUM(amount_paise) AS paise FROM transactions
      WHERE kind = 'expense' AND tag <> '' AND date BETWEEN ? AND ? GROUP BY tag ORDER BY paise DESC`,
    from, to,
  );
}

// Income and spending for each month from fromMonth to toMonth (YYYY-MM), oldest first; months with nothing are 0.
export function monthTotalsBetween(fromMonth: string, toMonth: string, categoryId?: number): MonthTotals[] {
  const rows = db.getAllSync<{ month: string; income: number | null; expense: number | null }>(
    `SELECT substr(date, 1, 7) AS month,
            SUM(CASE WHEN kind = 'income' THEN amount_paise END) AS income,
            SUM(CASE WHEN kind = 'expense' THEN amount_paise END) AS expense
       FROM transactions
      WHERE substr(date, 1, 7) BETWEEN ? AND ? ${categoryId === undefined ? '' : `AND category_id IN ${IN_FAMILY}`}
      GROUP BY month`,
    ...(categoryId === undefined ? [fromMonth, toMonth] : [fromMonth, toMonth, categoryId, categoryId]),
  );
  const found = new Map(rows.map((r) => [r.month, r]));
  const out: MonthTotals[] = [];
  let [y, m] = fromMonth.split('-').map(Number);
  for (let guardN = 0; guardN < 600; guardN++) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month > toMonth) break;
    const r = found.get(month);
    out.push({ month, incomePaise: r?.income ?? 0, expensePaise: r?.expense ?? 0 });
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

export function transactionsBetween(from: string, to: string, categoryId?: number): Txn[] {
  return db.getAllSync<Txn>(
    `SELECT t.id, t.kind, t.amount_paise AS amountPaise, t.category_id AS categoryId,
            ${FULL_NAME} AS categoryName, t.account_id AS accountId, a.name AS accountName,
            t.date, t.note, t.tag, (t.receipt IS NOT NULL) AS hasReceipt
       FROM transactions t
       JOIN categories c ON c.id = t.category_id ${PARENT_JOIN}
       JOIN accounts a ON a.id = t.account_id
      WHERE t.date BETWEEN ? AND ? ${categoryId === undefined ? '' : `AND t.category_id IN ${IN_FAMILY}`}
      ORDER BY t.date DESC, t.id DESC`,
    ...(categoryId === undefined ? [from, to] : [from, to, categoryId, categoryId]),
  );
}

export interface DebtReport {
  paidPaise: number; // everything in the 'EMI / Debt' category in the range
  byDebt: (NamedAmount & { count: number })[]; // ticked debt payments whose expense falls in the range
  otherPaise: number; // EMI / Debt entries not linked to a debt (typed in by hand)
  plannedPaise: number; // payments planned for the months in the range
  plannedPaidPaise: number;
  unpaid: { name: string; month: string; amountPaise: number }[];
  planned: { name: string; month: string; amountPaise: number; paid: boolean }[]; // every planned payment in the range
  stillToPayPaise: number; // all unpaid planned payments, any month
}

export function debtReport(from: string, to: string): DebtReport {
  const emi = db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND name = 'EMI / Debt' AND parent_id IS NULL");
  const paid = emi
    ? db.getFirstSync<{ s: number | null }>(
        `SELECT SUM(amount_paise) AS s FROM transactions WHERE kind = 'expense' AND category_id IN ${IN_FAMILY} AND date BETWEEN ? AND ?`,
        emi.id, emi.id, from, to,
      )?.s ?? 0
    : 0;
  const byDebt = db.getAllSync<NamedAmount & { count: number }>(
    `SELECT d.name AS name, SUM(t.amount_paise) AS paise, COUNT(*) AS count
       FROM debt_payments p JOIN debts d ON d.id = p.debt_id JOIN transactions t ON t.id = p.txn_id
      WHERE p.paid = 1 AND t.date BETWEEN ? AND ?
      GROUP BY d.id ORDER BY paise DESC`,
    from, to,
  );
  // Linked payments filed under another category are still debt payments; count them in the total too.
  const linkedOutside = emi
    ? db.getFirstSync<{ s: number | null }>(
        `SELECT SUM(t.amount_paise) AS s FROM debt_payments p JOIN transactions t ON t.id = p.txn_id
          WHERE p.paid = 1 AND t.date BETWEEN ? AND ? AND t.category_id NOT IN ${IN_FAMILY}`,
        from, to, emi.id, emi.id,
      )?.s ?? 0
    : byDebt.reduce((s, d) => s + d.paise, 0);
  const total = paid + linkedOutside;
  const linked = byDebt.reduce((s, d) => s + d.paise, 0);
  const planned = db.getAllSync<{ name: string; month: string; amountPaise: number; paid: number }>(
    `SELECT d.name AS name, p.month, p.amount_paise AS amountPaise, p.paid
       FROM debt_payments p JOIN debts d ON d.id = p.debt_id
      WHERE p.month BETWEEN ? AND ? ORDER BY p.month, d.name`,
    from.slice(0, 7), to.slice(0, 7),
  );
  const still = db.getFirstSync<{ s: number | null }>('SELECT SUM(amount_paise) AS s FROM debt_payments WHERE paid = 0')?.s ?? 0;
  return {
    paidPaise: total,
    byDebt,
    otherPaise: Math.max(0, total - linked),
    plannedPaise: planned.reduce((s, p) => s + p.amountPaise, 0),
    plannedPaidPaise: planned.filter((p) => p.paid).reduce((s, p) => s + p.amountPaise, 0),
    unpaid: planned.filter((p) => !p.paid).map(({ name, month, amountPaise }) => ({ name, month, amountPaise })),
    planned: planned.map((p) => ({ name: p.name, month: p.month, amountPaise: p.amountPaise, paid: !!p.paid })),
    stillToPayPaise: still,
  };
}

export interface SavingsReport {
  earnedPaise: number; // income, not counting money taken back out of goals
  spentPaise: number; // expenses, not counting money put aside in 'Savings'
  keptPaise: number; // earned - spent
  putAsidePaise: number; // 'Savings' entries minus money taken out of goals
  goalInPaise: number;
  goalOutPaise: number;
  byGoal: { name: string; inPaise: number; outPaise: number; savedPaise: number; targetPaise: number }[];
}

export function savingsReport(from: string, to: string): SavingsReport {
  const sum = rangeSummary(from, to);
  const savingsCat = db.getFirstSync<{ s: number | null }>(
    `SELECT SUM(t.amount_paise) AS s FROM transactions t JOIN categories c ON c.id = t.category_id
       JOIN categories m ON m.id = COALESCE(c.parent_id, c.id)
      WHERE t.kind = 'expense' AND m.name = 'Savings' AND t.date BETWEEN ? AND ?`,
    from, to,
  )?.s ?? 0;
  const moves = db.getAllSync<{ goalId: number; inP: number | null; outP: number | null }>(
    `SELECT goal_id AS goalId,
            SUM(CASE WHEN amount_paise > 0 THEN amount_paise END) AS inP,
            SUM(CASE WHEN amount_paise < 0 THEN -amount_paise END) AS outP
       FROM goal_moves WHERE date BETWEEN ? AND ? GROUP BY goal_id`,
    from, to,
  );
  const goalIn = moves.reduce((s, m) => s + (m.inP ?? 0), 0);
  const goalOut = moves.reduce((s, m) => s + (m.outP ?? 0), 0);
  const earned = sum.incomePaise - goalOut;
  const spent = sum.expensePaise - savingsCat;
  const byId = new Map(moves.map((m) => [m.goalId, m]));
  return {
    earnedPaise: earned,
    spentPaise: spent,
    keptPaise: earned - spent,
    putAsidePaise: savingsCat - goalOut,
    goalInPaise: goalIn,
    goalOutPaise: goalOut,
    byGoal: listGoals().map((g) => ({
      name: g.name,
      inPaise: byId.get(g.id)?.inP ?? 0,
      outPaise: byId.get(g.id)?.outP ?? 0,
      savedPaise: g.savedPaise,
      targetPaise: g.targetPaise,
    })),
  };
}

// ---------- Backup and restore ----------
const BACKUP_TABLES = [
  'accounts', 'categories', 'transactions', 'debts', 'debt_payments',
  'recurring', 'recurring_log', 'budgets', 'goals', 'transfers', 'goal_moves', 'bills', 'bill_payments', 'splits', 'lent', 'lent_repayments',
];
// Tables added after the first release: an older backup may not have them.
const OPTIONAL_TABLES = ['transfers', 'goal_moves', 'bills', 'bill_payments', 'lent', 'lent_repayments', 'splits'];

export function exportAll(): string {
  const tables: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) tables[t] = tableExists(t) ? db.getAllSync(`SELECT * FROM ${t}`) : [];
  return JSON.stringify({ app: 'IncomeTracker', version: 1, exportedAt: new Date().toISOString(), tables });
}

// Replaces all data with the backup. Returns an error message, or null on success.
export function importAll(json: string): string | null {
  let data: { app?: string; tables?: Record<string, Record<string, unknown>[]> };
  try {
    data = JSON.parse(json);
  } catch {
    return tr('This file is not a valid backup.');
  }
  if (data.app !== 'IncomeTracker' || !data.tables) return tr('This file is not a Kanakku backup.');
  for (const t of BACKUP_TABLES) {
    if (!Array.isArray(data.tables[t])) {
      if (OPTIONAL_TABLES.includes(t)) data.tables[t] = [];
      else return tr('The backup is missing "{t}".', { t: t });
    }
  }
  try {
    db.withTransactionSync(() => {
      for (const t of [...BACKUP_TABLES].reverse()) db.runSync(`DELETE FROM ${t}`);
      for (const t of BACKUP_TABLES) {
        for (const row of data.tables![t]) {
          const cols = Object.keys(row);
          if (!cols.every((c) => /^[a-z_]+$/.test(c))) throw new Error('bad column');
          db.runSync(
            `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
            ...(cols.map((c) => row[c]) as (string | number | null)[]),
          );
        }
      }
    });
  } catch {
    return tr('The backup could not be restored. Your current data was left unchanged.');
  }
  return null;
}

// Erases everything the app stores in its database and puts back the generic starter categories and accounts.
// The PIN, reminders and files are removed by deleteEverything in src/privacy.ts.
export function deleteAllData(): void {
  db.withTransactionSync(() => {
    for (const t of [...BACKUP_TABLES].reverse()) db.runSync(`DELETE FROM ${t}`);
    db.runSync('DELETE FROM settings');
    seedDefaults();
  });
}

// True when nothing has been entered yet: no entries, debts, bills, goals, money lent or recurring items.
export function appIsEmpty(): boolean {
  return ['transactions', 'debts', 'bills', 'goals', 'lent', 'recurring', 'transfers'].every(
    (t) => (db.getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`)?.n ?? 0) === 0,
  );
}

// Removes every entry and item and puts back the starting categories and accounts.
// Unlike deleteAllData, settings (PIN, theme, language, reminders) are kept.
export function clearAllEntries(): void {
  db.withTransactionSync(() => {
    for (const t of [...BACKUP_TABLES].reverse()) db.runSync(`DELETE FROM ${t}`);
    db.runSync("DELETE FROM settings WHERE key LIKE 'alert_%' OR key = 'import_account'");
    seedDefaults();
  });
}

// ---------- Debts: editing and interest ----------
export interface DebtInput {
  name: string;
  principalPaise: number; // amount borrowed; the credit limit for a credit card
  note: string;
  ratePct: number;
  interestStart: string | null;
  type?: string;
  dueDay?: number | null;
  logExpense?: boolean;
}

const debtExtras = (d: DebtInput): [string, number | null, number] => [
  d.type ?? 'other',
  d.dueDay && d.dueDay >= 1 && d.dueDay <= 31 ? Math.round(d.dueDay) : null,
  d.logExpense === false ? 0 : 1,
];

export function addDebt(d: DebtInput): string | null {
  return guard(() =>
    db.runSync(
      'INSERT INTO debts (name, principal_paise, note, rate_pct, interest_start, type, due_day, log_expense) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      d.name, d.principalPaise, d.note, d.ratePct, d.interestStart, ...debtExtras(d),
    ),
  );
}

export function updateDebt(id: number, d: DebtInput): string | null {
  return guard(() =>
    db.runSync(
      'UPDATE debts SET name = ?, principal_paise = ?, note = ?, rate_pct = ?, interest_start = ?, type = ?, due_day = ?, log_expense = ? WHERE id = ?',
      d.name, d.principalPaise, d.note, d.ratePct, d.interestStart, ...debtExtras(d), id,
    ),
  );
}

// The id of a debt by its (unique) name, or null.
export function debtIdByName(name: string): number | null {
  return db.getFirstSync<{ id: number }>('SELECT id FROM debts WHERE name = ?', name)?.id ?? null;
}

// Every month from `from` to `to`, both included ("YYYY-MM"). Empty when `to` is before `from`.
export function monthRange(from: string, to: string): string[] {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  const n = (ty - fy) * 12 + (tm - fm) + 1;
  const out: string[] = [];
  for (let i = 0; i < Math.min(n, 600); i++) {
    const k = fy * 12 + (fm - 1) + i;
    out.push(`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`);
  }
  return out;
}

// The monthly EMI for a loan repaid over `months` at a yearly rate (reducing balance), rounded up to a rupee.
export function emiFor(principalPaise: number, ratePct: number, months: number): number {
  if (months <= 0 || principalPaise <= 0) return 0;
  const p = principalPaise / 100;
  const r = ratePct / 1200;
  const emi = r === 0 ? p / months : (p * r * (1 + r) ** months) / ((1 + r) ** months - 1);
  return Math.ceil(emi - 1e-9) * 100;
}

// Adds one payment of `amountPaise` for every month from `from` to `to`. Months that already have a payment
// for this debt are left alone. Returns how many were added and skipped.
export function addPaymentSchedule(debtId: number, from: string, to: string, amountPaise: number): { added: number; skipped: number } {
  const have = new Set(db.getAllSync<{ month: string }>('SELECT month FROM debt_payments WHERE debt_id = ?', debtId).map((r) => r.month));
  let added = 0;
  let skipped = 0;
  db.withTransactionSync(() => {
    for (const m of monthRange(from, to)) {
      if (have.has(m)) skipped++;
      else {
        db.runSync('INSERT INTO debt_payments (debt_id, month, amount_paise) VALUES (?, ?, ?)', debtId, m, amountPaise);
        added++;
      }
    }
  });
  return { added, skipped };
}

// Removes the debt, its payments and any expense entries those payments created.
export function deleteDebt(id: number): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM transactions WHERE id IN (SELECT txn_id FROM debt_payments WHERE debt_id = ? AND txn_id IS NOT NULL)', id);
    db.runSync('DELETE FROM debt_payments WHERE debt_id = ?', id);
    db.runSync('DELETE FROM debts WHERE id = ?', id);
  });
}

export function addPayment(debtId: number, month: string, amountPaise: number): void {
  db.runSync('INSERT INTO debt_payments (debt_id, month, amount_paise) VALUES (?, ?, ?)', debtId, month, amountPaise);
}

export function updatePayment(id: number, month: string, amountPaise: number): void {
  db.withTransactionSync(() => {
    db.runSync('UPDATE debt_payments SET month = ?, amount_paise = ? WHERE id = ?', month, amountPaise, id);
    db.runSync(
      'UPDATE transactions SET amount_paise = ? WHERE id = (SELECT txn_id FROM debt_payments WHERE id = ? AND txn_id IS NOT NULL)',
      amountPaise, id,
    );
  });
}

export function deletePayment(id: number): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM transactions WHERE id = (SELECT txn_id FROM debt_payments WHERE id = ? AND txn_id IS NOT NULL)', id);
    db.runSync('DELETE FROM debt_payments WHERE id = ?', id);
  });
}

// Simple interest, counting months inclusively from the start month to the payment month, in whole rupees.
export function payoffWithInterest(principalPaise: number, ratePct: number, startMonth: string, payMonth: string): number {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [py, pm] = payMonth.split('-').map(Number);
  const months = Math.max(0, (py - sy) * 12 + (pm - sm) + 1);
  const interestRupees = Math.round(((principalPaise / 100) * ratePct * months) / 1200);
  return principalPaise + interestRupees * 100;
}

// For a debt with a rate and a single unpaid payment, sets that payment to principal plus interest.
// Returns false when the debt does not qualify.
export function recalcInterest(debtId: number): boolean {
  const d = db.getFirstSync<{ principal_paise: number; rate_pct: number; interest_start: string | null }>(
    'SELECT principal_paise, rate_pct, interest_start FROM debts WHERE id = ?', debtId,
  );
  const pays = db.getAllSync<{ id: number; month: string; paid: number }>('SELECT id, month, paid FROM debt_payments WHERE debt_id = ?', debtId);
  if (!d || d.rate_pct <= 0 || !d.interest_start || pays.length !== 1 || pays[0].paid === 1) return false;
  updatePayment(pays[0].id, pays[0].month, payoffWithInterest(d.principal_paise, d.rate_pct, d.interest_start, pays[0].month));
  return true;
}

// ---------- Account balances and transfers ----------
export interface AccountBalance { id: number; name: string; openingPaise: number; balancePaise: number }
export interface Transfer { id: number; fromName: string; toName: string; amountPaise: number; date: string; note: string }

export function listAccountBalances(): AccountBalance[] {
  return db.getAllSync<AccountBalance>(
    `SELECT a.id, a.name, a.opening_paise AS openingPaise,
            a.opening_paise
            + COALESCE((SELECT SUM(CASE WHEN t.kind = 'income' THEN t.amount_paise ELSE -t.amount_paise END) FROM transactions t WHERE t.account_id = a.id), 0)
            - COALESCE((SELECT SUM(x.amount_paise) FROM transfers x WHERE x.from_account = a.id), 0)
            + COALESCE((SELECT SUM(x.amount_paise) FROM transfers x WHERE x.to_account = a.id), 0)
            - COALESCE((SELECT SUM(l.amount_paise) FROM lent l WHERE l.account_id = a.id), 0)
            + COALESCE((SELECT SUM(r.amount_paise) FROM lent_repayments r WHERE r.account_id = a.id), 0) AS balancePaise
       FROM accounts a ORDER BY a.id`,
  );
}

export function setOpeningBalance(accountId: number, paise: number): void {
  db.runSync('UPDATE accounts SET opening_paise = ? WHERE id = ?', paise, accountId);
}

export function addTransfer(t: { fromId: number; toId: number; amountPaise: number; date: string; note: string }): string | null {
  if (t.fromId === t.toId) return tr('Choose two different accounts.');
  db.runSync(
    'INSERT INTO transfers (from_account, to_account, amount_paise, date, note) VALUES (?, ?, ?, ?, ?)',
    t.fromId, t.toId, t.amountPaise, t.date, t.note,
  );
  return null;
}

export function listTransfers(): Transfer[] {
  return db.getAllSync<Transfer>(
    `SELECT x.id, f.name AS fromName, t.name AS toName, x.amount_paise AS amountPaise, x.date, x.note
       FROM transfers x JOIN accounts f ON f.id = x.from_account JOIN accounts t ON t.id = x.to_account
      ORDER BY x.date DESC, x.id DESC LIMIT 30`,
  );
}

export function deleteTransfer(id: number): void {
  db.runSync('DELETE FROM transfers WHERE id = ?', id);
}

// ---------- Reminder support ----------
export interface DueDebtMonth { month: string; items: { name: string; amountPaise: number }[] }

// Unpaid debt payments from the given month onward, grouped by month.
export function unpaidDebtMonths(fromMonth: string): DueDebtMonth[] {
  const rows = db.getAllSync<{ month: string; name: string; amountPaise: number }>(
    `SELECT p.month, d.name, p.amount_paise AS amountPaise
       FROM debt_payments p JOIN debts d ON d.id = p.debt_id
      WHERE p.paid = 0 AND p.month >= ? ORDER BY p.month, d.name`,
    fromMonth,
  );
  const out: DueDebtMonth[] = [];
  for (const r of rows) {
    let g = out[out.length - 1];
    if (!g || g.month !== r.month) {
      g = { month: r.month, items: [] };
      out.push(g);
    }
    g.items.push({ name: r.name, amountPaise: r.amountPaise });
  }
  return out;
}

export function hasAnyTransaction(): boolean {
  return (db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions')?.n ?? 0) > 0;
}

// ---------- Home: what is still coming this month ----------
export interface PendingRecurring { id: number; kind: Kind; amountPaise: number; categoryName: string; day: number; note: string }

// Active recurring items that have not yet created their entry for the month (their day is still ahead).
export function pendingRecurring(month: string): PendingRecurring[] {
  return db.getAllSync<PendingRecurring>(
    `SELECT r.id, r.kind, r.amount_paise AS amountPaise, ${FULL_NAME} AS categoryName, r.day, r.note
       FROM recurring r JOIN categories c ON c.id = r.category_id ${PARENT_JOIN}
      WHERE r.active = 1 AND r.start_month <= ?
        AND NOT EXISTS (SELECT 1 FROM recurring_log l WHERE l.recurring_id = r.id AND l.month = ?)
      ORDER BY r.day, r.id`,
    month,
    month,
  );
}

// ---------- Undo: take a copy of what a delete removes, put it back with the same ids ----------
export type Snapshot = { table: string; rows: Record<string, unknown>[] }[];
export type SnapshotKind = 'goalmove' | 'lent' | 'repayment' | 'bill' | 'debt' | 'payment' | 'recurring' | 'goal' | 'category' | 'account' | 'transfer' | 'transaction';

function rowsOf(table: string, where: string, ...args: (string | number)[]): Record<string, unknown>[] {
  return db.getAllSync<Record<string, unknown>>(`SELECT * FROM ${table} WHERE ${where}`, ...args);
}

// Call this BEFORE deleting. Parent rows come first so they are restored first.
export function takeSnapshot(kind: SnapshotKind, id: number): Snapshot {
  switch (kind) {
    case 'goalmove': {
      const moves = rowsOf('goal_moves', 'id = ?', id);
      const tid = moves[0]?.txn_id;
      return [{ table: 'transactions', rows: typeof tid === 'number' ? rowsOf('transactions', 'id = ?', tid) : [] }, { table: 'goal_moves', rows: moves }];
    }
    case 'lent':
      return [{ table: 'lent', rows: rowsOf('lent', 'id = ?', id) }, { table: 'lent_repayments', rows: rowsOf('lent_repayments', 'lent_id = ?', id) }];
    case 'repayment':
      return [{ table: 'lent_repayments', rows: rowsOf('lent_repayments', 'id = ?', id) }];
    case 'bill':
      return [{ table: 'bills', rows: rowsOf('bills', 'id = ?', id) }, { table: 'bill_payments', rows: rowsOf('bill_payments', 'bill_id = ?', id) }];
    case 'debt': {
      const pays = rowsOf('debt_payments', 'debt_id = ?', id);
      const txnIds = pays.map((p) => p.txn_id).filter((x): x is number => typeof x === 'number');
      const txns = txnIds.length ? rowsOf('transactions', `id IN (${txnIds.join(',')})`) : [];
      return [
        { table: 'transactions', rows: txns }, { table: 'debts', rows: rowsOf('debts', 'id = ?', id) },
        { table: 'debt_payments', rows: pays },
      ];
    }
    case 'payment': {
      const pays = rowsOf('debt_payments', 'id = ?', id);
      const tid = pays[0]?.txn_id;
      return [{ table: 'transactions', rows: typeof tid === 'number' ? rowsOf('transactions', 'id = ?', tid) : [] }, { table: 'debt_payments', rows: pays }];
    }
    case 'transaction':
      return [
        { table: 'transactions', rows: rowsOf('transactions', 'id = ?', id) },
        { table: 'bill_payments', rows: rowsOf('bill_payments', 'txn_id = ?', id) },
        { table: 'goal_moves', rows: rowsOf('goal_moves', 'txn_id = ?', id) },
        { table: 'debt_payments', rows: rowsOf('debt_payments', 'txn_id = ?', id) },
      ];
    case 'recurring':
      return [{ table: 'recurring', rows: rowsOf('recurring', 'id = ?', id) }, { table: 'recurring_log', rows: rowsOf('recurring_log', 'recurring_id = ?', id) }];
    case 'goal':
      return [{ table: 'goals', rows: rowsOf('goals', 'id = ?', id) }, { table: 'goal_moves', rows: rowsOf('goal_moves', 'goal_id = ?', id) }];
    case 'category':
      return [{ table: 'categories', rows: rowsOf('categories', 'id = ?', id) }, { table: 'budgets', rows: rowsOf('budgets', 'category_id = ?', id) }];
    case 'account':
      return [{ table: 'accounts', rows: rowsOf('accounts', 'id = ?', id) }];
    case 'transfer':
      return [{ table: 'transfers', rows: rowsOf('transfers', 'id = ?', id) }];
  }
}

export function restoreSnapshot(snap: Snapshot): void {
  db.withTransactionSync(() => {
    for (const { table, rows } of snap) {
      for (const row of rows) {
        const cols = Object.keys(row);
        db.runSync(
          `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          ...(cols.map((c) => row[c]) as (string | number | null)[]),
        );
      }
    }
  });
}

// ---------- Export to a spreadsheet (CSV) ----------
function csvCell(v: string | number): string {
  const s = String(v);
  const safe = /^[=+@-]/.test(s) && typeof v === 'string' ? `'${s}` : s; // stop spreadsheet formulas in notes
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// UTF-8 BOM first so Excel shows rupee names and Tamil text correctly.
export function toCsv(rows: (string | number)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const rupeeText = (paise: number): string => (paise / 100).toFixed(2);

export function entriesCsv(monthPrefix?: string): string {
  const rows: (string | number)[][] = [['Date', 'Type', 'Category', 'Account', 'Amount (Rs)', 'Note', 'Tag']];
  for (const t of listTransactions(monthPrefix).slice().reverse()) {
    rows.push([t.date, t.kind === 'income' ? 'Income' : 'Expense', t.categoryName, t.accountName, rupeeText(t.amountPaise), t.note, t.tag]);
  }
  return toCsv(rows);
}

export function debtsCsv(): string {
  const rows: (string | number)[][] = [['Debt', 'Month', 'Amount (Rs)', 'Paid']];
  for (const d of listDebts()) {
    for (const p of listDebtPayments(d.id)) rows.push([d.name, p.month, rupeeText(p.amountPaise), p.paid ? 'Yes' : 'No']);
  }
  return toCsv(rows);
}

// ---------- First run ----------
export function needsWelcome(): boolean {
  return getSetting('welcomed') === null;
}

export function markWelcomed(): void {
  setSetting('welcomed', '1');
}

// ---------- Bills and subscriptions ----------
// A bill has a next due date. Paying records an expense (unless asked not to) and moves the due date on;
// skipping moves it on without paying. Each pay or skip is kept in bill_payments as history.
export interface Bill {
  id: number;
  name: string;
  kind: 'bill' | 'subscription';
  amountPaise: number; // the usual amount; for a variable bill, the last amount paid
  variable: boolean; // the amount changes every time (electricity, water)
  freq: string; // a BillFreq from src/bills.ts
  nextDue: string; // YYYY-MM-DD
  anchorDay: number;
  categoryId: number | null;
  categoryName: string | null;
  accountId: number | null;
  accountName: string | null;
  remindDays: number; // -1 = no reminder
  active: boolean;
  note: string;
  lastPaidOn: string | null;
}
export interface BillInput {
  name: string;
  kind: 'bill' | 'subscription';
  amountPaise: number;
  variable: boolean;
  freq: string;
  nextDue: string;
  categoryId: number | null;
  accountId: number | null;
  remindDays: number;
  note: string;
}
export interface BillPayment { id: number; dueDate: string; paidOn: string | null; amountPaise: number; skipped: boolean; txnId: number | null }

export function listBills(): Bill[] {
  return db
    .getAllSync<Omit<Bill, 'variable' | 'active'> & { variable: number; active: number }>(
      `SELECT b.id, b.name, b.kind, b.amount_paise AS amountPaise, b.variable, b.freq, b.next_due AS nextDue, b.anchor_day AS anchorDay,
              b.category_id AS categoryId, ${FULL_NAME} AS categoryName, b.account_id AS accountId, a.name AS accountName,
              b.remind_days AS remindDays, b.active, b.note,
              (SELECT MAX(paid_on) FROM bill_payments p WHERE p.bill_id = b.id AND p.skipped = 0) AS lastPaidOn
         FROM bills b LEFT JOIN categories c ON c.id = b.category_id ${PARENT_JOIN}
              LEFT JOIN accounts a ON a.id = b.account_id
        ORDER BY b.active DESC, b.next_due, b.name COLLATE NOCASE`,
    )
    .map((b) => ({ ...b, variable: b.variable === 1, active: b.active === 1 }));
}

export function listBillPayments(billId: number): BillPayment[] {
  return db
    .getAllSync<Omit<BillPayment, 'skipped'> & { skipped: number }>(
      `SELECT id, due_date AS dueDate, paid_on AS paidOn, amount_paise AS amountPaise, skipped, txn_id AS txnId
         FROM bill_payments WHERE bill_id = ? ORDER BY due_date DESC, id DESC`,
      billId,
    )
    .map((p) => ({ ...p, skipped: p.skipped === 1 }));
}

function checkBill(b: BillInput): string | null {
  if (!b.name.trim()) return tr('Enter a name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.nextDue)) return tr('Pick the next due date.');
  if (!b.variable && b.amountPaise <= 0) return tr('Enter the amount.');
  return null;
}

export function addBill(b: BillInput): number | string {
  const err = checkBill(b);
  if (err) return err;
  const r = db.runSync(
    `INSERT INTO bills (name, kind, amount_paise, variable, freq, next_due, anchor_day, category_id, account_id, remind_days, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    b.name.trim(), b.kind, Math.max(0, b.amountPaise), b.variable ? 1 : 0, b.freq, b.nextDue, Number(b.nextDue.slice(8, 10)),
    b.categoryId, b.accountId, b.remindDays, b.note.trim(),
  );
  return r.lastInsertRowId;
}

export function updateBill(id: number, b: BillInput): string | null {
  const err = checkBill(b);
  if (err) return err;
  db.runSync(
    `UPDATE bills SET name = ?, kind = ?, amount_paise = ?, variable = ?, freq = ?, next_due = ?, anchor_day = ?, category_id = ?,
            account_id = ?, remind_days = ?, note = ? WHERE id = ?`,
    b.name.trim(), b.kind, Math.max(0, b.amountPaise), b.variable ? 1 : 0, b.freq, b.nextDue, Number(b.nextDue.slice(8, 10)),
    b.categoryId, b.accountId, b.remindDays, b.note.trim(), id,
  );
  return null;
}

// Deletes the bill and its history. Expense entries it added stay in Entries.
export function deleteBill(id: number): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM bill_payments WHERE bill_id = ?', id);
    db.runSync('DELETE FROM bills WHERE id = ?', id);
  });
}

export function setBillActive(id: number, active: boolean): void {
  db.runSync('UPDATE bills SET active = ? WHERE id = ?', active ? 1 : 0, id);
}

function billCategory(categoryId: number | null): number | null {
  if (categoryId !== null && db.getFirstSync('SELECT id FROM categories WHERE id = ?', categoryId)) return categoryId;
  return (
    db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND name = 'Bills' AND parent_id IS NULL")?.id ??
    db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND parent_id IS NULL ORDER BY id")?.id ??
    null
  );
}

// Pays the bill that is due now: adds an expense (when addEntry), keeps the payment in the history and moves
// the due date on by one period. Returns the payment id, or an error message.
export function payBill(id: number, amountPaise: number, paidOn: string, accountId: number | null, addEntry = true): number | string {
  if (amountPaise <= 0) return tr('Enter the amount paid.');
  let out: number | string = 'Bill not found.';
  db.withTransactionSync(() => {
    const b = db.getFirstSync<{ name: string; freq: string; next_due: string; anchor_day: number; category_id: number | null; account_id: number | null; variable: number }>(
      'SELECT name, freq, next_due, anchor_day, category_id, account_id, variable FROM bills WHERE id = ?', id,
    );
    if (!b) return;
    let txnId: number | null = null;
    if (addEntry) {
      const cat = billCategory(b.category_id);
      const acc = accountId ?? b.account_id ?? db.getFirstSync<{ id: number }>('SELECT id FROM accounts ORDER BY id')?.id ?? null;
      if (cat !== null && acc !== null) {
        txnId = db.runSync(
          "INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note) VALUES ('expense', ?, ?, ?, ?, ?)",
          amountPaise, cat, acc, paidOn, `Bill: ${b.name}`,
        ).lastInsertRowId;
      }
    }
    const r = db.runSync(
      'INSERT INTO bill_payments (bill_id, due_date, paid_on, amount_paise, skipped, txn_id) VALUES (?, ?, ?, ?, 0, ?)',
      id, b.next_due, paidOn, amountPaise, txnId,
    );
    // a variable bill remembers the last amount, so the next estimate is close
    db.runSync(
      `UPDATE bills SET next_due = ?${b.variable ? ', amount_paise = ?' : ''} WHERE id = ?`,
      ...((b.variable ? [nextDueDate(b.next_due, b.freq, b.anchor_day), amountPaise, id] : [nextDueDate(b.next_due, b.freq, b.anchor_day), id]) as (string | number)[]),
    );
    out = r.lastInsertRowId;
  });
  return out;
}

// Moves the due date on without paying (a month you did not use the service, for example).
export function skipBill(id: number): void {
  db.withTransactionSync(() => {
    const b = db.getFirstSync<{ freq: string; next_due: string; anchor_day: number }>('SELECT freq, next_due, anchor_day FROM bills WHERE id = ?', id);
    if (!b) return;
    db.runSync('INSERT INTO bill_payments (bill_id, due_date, paid_on, amount_paise, skipped) VALUES (?, ?, NULL, 0, 1)', id, b.next_due);
    db.runSync('UPDATE bills SET next_due = ? WHERE id = ?', nextDueDate(b.next_due, b.freq, b.anchor_day), id);
  });
}

// Undoes a pay or skip: removes its expense entry and history row, and puts the due date back.
export function undoBillPayment(paymentId: number): void {
  db.withTransactionSync(() => {
    const p = db.getFirstSync<{ bill_id: number; due_date: string; txn_id: number | null }>('SELECT bill_id, due_date, txn_id FROM bill_payments WHERE id = ?', paymentId);
    if (!p) return;
    if (p.txn_id !== null) db.runSync('DELETE FROM transactions WHERE id = ?', p.txn_id);
    db.runSync('DELETE FROM bill_payments WHERE id = ?', paymentId);
    db.runSync('UPDATE bills SET next_due = ? WHERE id = ?', p.due_date, p.bill_id);
  });
}

// Active bills due on or before `until`, soonest first (overdue ones included).
export function billsDueBy(until: string): Bill[] {
  return listBills().filter((b) => b.active && b.nextDue <= until);
}

// ---------- Cash-flow forecast ----------
// Everything the forecast needs for the rest of `today`'s month. computeForecast (src/forecast.ts) does the sums.
export function forecastInput(today: string): ForecastInput {
  const month = today.slice(0, 7);
  const monthEnd = monthEndOf(today);
  const lastDay = Number(monthEnd.slice(8, 10));
  const dayIn = (d: number) => `${month}-${String(Math.min(Math.max(1, d), lastDay)).padStart(2, '0')}`;
  const parent = new Map(db.getAllSync<{ id: number; parent_id: number | null }>('SELECT id, parent_id FROM categories').map((c) => [c.id, c.parent_id]));
  const mainOf = (id: number | null): number | null => (id === null || !parent.has(id) ? null : (parent.get(id) ?? id));
  const mainNamed = (name: string) =>
    db.getFirstSync<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND name = ? AND parent_id IS NULL", name)?.id ?? null;

  // Money now: account balances when opening balances are set; otherwise this month's income less spending.
  const accounts = listAccountBalances();
  const hasOpening = accounts.some((a) => a.openingPaise !== 0);
  const m = monthSummary(month);
  const startPaise = hasOpening ? accounts.reduce((s, a) => s + a.balancePaise, 0) : m.incomePaise - m.expensePaise;

  const items: FlowItem[] = [];
  // recurring items whose entry for this month is still to come
  for (const r of db.getAllSync<{ kind: Kind; amount_paise: number; category_id: number; day: number; note: string; cat: string }>(
    `SELECT r.kind, r.amount_paise, r.category_id, r.day, r.note, c.name AS cat FROM recurring r JOIN categories c ON c.id = r.category_id
      WHERE r.active = 1 AND r.start_month <= ? AND NOT EXISTS (SELECT 1 FROM recurring_log l WHERE l.recurring_id = r.id AND l.month = ?)`,
    month, month,
  )) {
    items.push({
      date: dayIn(r.day), label: r.note || r.cat, amountPaise: r.amount_paise, dir: r.kind === 'income' ? 'in' : 'out',
      source: 'recurring', mainCategoryId: r.kind === 'expense' ? mainOf(r.category_id) : null,
    });
  }
  // unpaid debt payments for this month and earlier
  const emi = mainNamed('EMI / Debt');
  for (const p of db.getAllSync<{ month: string; amount_paise: number; name: string; due_day: number | null }>(
    'SELECT p.month, p.amount_paise, d.name, d.due_day FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.paid = 0 AND p.month <= ?',
    month,
  )) {
    const date = p.month < month ? `${p.month}-01` : p.due_day ? dayIn(p.due_day) : today;
    items.push({ date, label: p.name, amountPaise: p.amount_paise, dir: 'out', source: 'debt', mainCategoryId: emi });
  }
  // bills: every time each falls due before the month ends (weekly ones more than once)
  const billsCat = mainNamed('Bills');
  for (const b of db.getAllSync<{ name: string; amount_paise: number; freq: string; next_due: string; anchor_day: number; category_id: number | null }>(
    'SELECT name, amount_paise, freq, next_due, anchor_day, category_id FROM bills WHERE active = 1 AND next_due <= ?',
    monthEnd,
  )) {
    let d = b.next_due;
    for (let n = 0; d <= monthEnd && n < 10; n++) {
      items.push({ date: d, label: b.name, amountPaise: b.amount_paise, dir: 'out', source: 'bill', mainCategoryId: mainOf(b.category_id) ?? billsCat });
      d = nextDueDate(d, b.freq, b.anchor_day);
    }
  }

  // money lent out that is due back between today and the month end
  for (const l of listLent()) {
    if (l.outstandingPaise > 0 && l.dueDate && l.dueDate >= today && l.dueDate <= monthEnd) {
      items.push({ date: l.dueDate, label: tr('{person} (lent)', { person: l.person }), amountPaise: l.outstandingPaise, dir: 'in', source: 'lent', mainCategoryId: null });
    }
  }

  // savings goals with a month to reach them by: what is still to be put in this month
  const savingsCat = mainNamed('Savings');
  for (const g of listGoals(today)) {
    if (g.closedAt) continue;
    const plan = goalPlan(g, today);
    if (plan.thisMonthLeftPaise > 0) {
      items.push({ date: monthEnd, label: g.name, amountPaise: plan.thisMonthLeftPaise, dir: 'out', source: 'goal', mainCategoryId: savingsCat });
    }
  }

  const budgets = budgetRows(month)
    .filter((b) => b.limitPaise !== null)
    .map((b) => ({ mainCategoryId: b.categoryId, name: b.name, limitPaise: b.limitPaise as number, spentPaise: b.spentPaise }));

  return { today, monthEnd, startPaise, basis: hasOpening ? 'accounts' : 'month', items, budgets };
}

// ---------- Lent money: what others owe you ----------
// Lending is not spending: it lowers the account it came from (when one is picked) and repayments raise the
// account they go into, through listAccountBalances. Entries and reports are not touched.
export interface Lent {
  id: number;
  person: string;
  phone: string;
  amountPaise: number;
  date: string;
  dueDate: string | null;
  accountId: number | null;
  accountName: string | null;
  note: string;
  repaidPaise: number;
  outstandingPaise: number;
  lastRepaid: string | null;
  splitId: number | null; // set when this is a friend's share of a bill you paid
}
export interface LentInput { person: string; phone: string; amountPaise: number; date: string; dueDate: string | null; accountId: number | null; note: string }
export interface Repayment { id: number; amountPaise: number; date: string; accountId: number | null; accountName: string | null; note: string }

export function listLent(): Lent[] {
  return db
    .getAllSync<Omit<Lent, 'outstandingPaise'>>(
      `SELECT l.id, l.person, l.phone, l.amount_paise AS amountPaise, l.date, l.due_date AS dueDate, l.account_id AS accountId,
              a.name AS accountName, l.note,
              COALESCE((SELECT SUM(r.amount_paise) FROM lent_repayments r WHERE r.lent_id = l.id), 0) AS repaidPaise,
              (SELECT MAX(r.date) FROM lent_repayments r WHERE r.lent_id = l.id) AS lastRepaid,
              l.split_id AS splitId
         FROM lent l LEFT JOIN accounts a ON a.id = l.account_id
        ORDER BY l.date DESC, l.id DESC`,
    )
    .map((l) => ({ ...l, outstandingPaise: Math.max(0, l.amountPaise - l.repaidPaise) }));
}

export function listRepayments(lentId: number): Repayment[] {
  return db.getAllSync<Repayment>(
    `SELECT r.id, r.amount_paise AS amountPaise, r.date, r.account_id AS accountId, a.name AS accountName, r.note
       FROM lent_repayments r LEFT JOIN accounts a ON a.id = r.account_id WHERE r.lent_id = ? ORDER BY r.date DESC, r.id DESC`,
    lentId,
  );
}

// People you have lent to before, most recent first, for quick picking (with their saved phone number).
export function lentPeople(): { person: string; phone: string }[] {
  return db.getAllSync<{ person: string; phone: string }>(
    `SELECT person, (SELECT phone FROM lent l2 WHERE l2.person = l.person AND l2.phone <> '' ORDER BY l2.id DESC LIMIT 1) AS phone
       FROM lent l GROUP BY person COLLATE NOCASE ORDER BY MAX(id) DESC LIMIT 12`,
  ).map((p) => ({ person: p.person, phone: p.phone ?? '' }));
}

function checkLent(l: LentInput): string | null {
  if (!l.person.trim()) return tr('Enter who you lent it to.');
  if (l.amountPaise <= 0) return tr('Enter the amount.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) return tr('Pick the date you lent it.');
  if (l.dueDate && l.dueDate < l.date) return tr('The date it is due back is before the date you lent it.');
  return null;
}

export function addLent(l: LentInput): number | string {
  const err = checkLent(l);
  if (err) return err;
  return db.runSync(
    'INSERT INTO lent (person, phone, amount_paise, date, due_date, account_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
    l.person.trim(), l.phone.trim(), l.amountPaise, l.date, l.dueDate, l.accountId, l.note.trim(),
  ).lastInsertRowId;
}

export function updateLent(id: number, l: LentInput): string | null {
  const err = checkLent(l);
  if (err) return err;
  const repaid = db.getFirstSync<{ s: number | null }>('SELECT SUM(amount_paise) AS s FROM lent_repayments WHERE lent_id = ?', id)?.s ?? 0;
  if (l.amountPaise < repaid) return tr('More than that has already been paid back ({toLocaleString}).', { toLocaleString: (repaid / 100).toLocaleString('en-IN') });
  db.runSync(
    'UPDATE lent SET person = ?, phone = ?, amount_paise = ?, date = ?, due_date = ?, account_id = ?, note = ? WHERE id = ?',
    l.person.trim(), l.phone.trim(), l.amountPaise, l.date, l.dueDate, l.accountId, l.note.trim(), id,
  );
  return null;
}

export function deleteLent(id: number): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM lent_repayments WHERE lent_id = ?', id);
    db.runSync('DELETE FROM lent WHERE id = ?', id);
  });
}

// Records money paid back. More than is still owed is refused.
export function addRepayment(lentId: number, amountPaise: number, date: string, accountId: number | null, note = ''): number | string {
  if (amountPaise <= 0) return tr('Enter the amount paid back.');
  const l = listLent().find((x) => x.id === lentId);
  if (!l) return tr('Not found.');
  if (amountPaise > l.outstandingPaise) return tr('Only {toLocaleString} is still owed.', { toLocaleString: (l.outstandingPaise / 100).toLocaleString('en-IN') });
  return db.runSync(
    'INSERT INTO lent_repayments (lent_id, amount_paise, date, account_id, note) VALUES (?, ?, ?, ?, ?)',
    lentId, amountPaise, date, accountId, note.trim(),
  ).lastInsertRowId;
}

export function deleteRepayment(id: number): void {
  db.runSync('DELETE FROM lent_repayments WHERE id = ?', id);
}

// ---------- Monthly summary ----------
export interface MonthFacts {
  month: string;
  incomePaise: number;
  expensePaise: number;
  cats: { name: string; paise: number }[]; // spending by main category, largest first
  entryCount: number;
  spendDays: number; // days with at least one expense
  biggest: { name: string; note: string; paise: number; date: string } | null;
  emiPaidPaise: number; // what went to debts in the month
}

export function monthFacts(month: string): MonthFacts {
  const like = `${month}%`;
  const sum = monthSummary(month);
  const n = db.getFirstSync<{ n: number; d: number }>(
    "SELECT COUNT(*) AS n, COUNT(DISTINCT CASE WHEN kind = 'expense' THEN date END) AS d FROM transactions WHERE date LIKE ?", like,
  );
  const big = db.getFirstSync<{ name: string; note: string; paise: number; date: string }>(
    `SELECT ${FULL_NAME} AS name, t.note, t.amount_paise AS paise, t.date
       FROM transactions t JOIN categories c ON c.id = t.category_id ${PARENT_JOIN}
      WHERE t.kind = 'expense' AND t.date LIKE ? ORDER BY t.amount_paise DESC, t.id LIMIT 1`,
    like,
  );
  const last = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  return {
    month,
    incomePaise: sum.incomePaise,
    expensePaise: sum.expensePaise,
    cats: expenseByCategory(month),
    entryCount: n?.n ?? 0,
    spendDays: n?.d ?? 0,
    biggest: big ?? null,
    emiPaidPaise: debtReport(`${month}-01`, last).paidPaise,
  };
}

export function hasEntriesIn(month: string): boolean {
  return !!db.getFirstSync('SELECT 1 FROM transactions WHERE date LIKE ? LIMIT 1', `${month}%`);
}

// ---------- Splitting a bill with friends ----------
// You paid the whole bill. Your share is an expense entry; each friend's share is money lent to them, from the
// same account, so the account goes down by the whole bill. Everything is saved together or not at all.
export interface FriendSplitInput {
  totalPaise: number;
  mePaise: number;
  categoryId: number;
  accountId: number;
  date: string;
  note: string;
  tag: string;
  friends: { person: string; phone: string; amountPaise: number }[];
}
export interface SplitInfo {
  id: number;
  title: string;
  totalPaise: number;
  date: string;
  mePaise: number; // your share, from its entry; 0 when that entry was deleted or you were not in it
  friends: { lentId: number; person: string; amountPaise: number; outstandingPaise: number }[];
}

export function addFriendSplit(s: FriendSplitInput): number | string {
  if (s.friends.length === 0) return tr('Add at least one friend.');
  const names = s.friends.map((f) => f.person.trim());
  if (names.some((n) => !n)) return tr('Give every friend a name.');
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return tr('A friend is in the list twice.');
  if (s.friends.some((f) => f.amountPaise <= 0)) return tr('Give every friend an amount.');
  if (s.mePaise < 0 || s.mePaise + s.friends.reduce((t, f) => t + f.amountPaise, 0) !== s.totalPaise) return tr('The shares do not add up to the total.');
  const cat = db.getFirstSync<{ name: string; kind: Kind }>('SELECT name, kind FROM categories WHERE id = ?', s.categoryId);
  if (!cat || cat.kind !== 'expense') return tr('Pick a spending category.');
  const title = s.note.trim() || cat.name;
  let splitId = 0;
  db.withTransactionSync(() => {
    const txnId = s.mePaise > 0
      ? db.runSync(
          'INSERT INTO transactions (kind, amount_paise, category_id, account_id, date, note, tag) VALUES (?, ?, ?, ?, ?, ?, ?)',
          'expense', s.mePaise, s.categoryId, s.accountId, s.date, s.note.trim(), s.tag,
        ).lastInsertRowId
      : null;
    splitId = db.runSync('INSERT INTO splits (title, total_paise, date, txn_id) VALUES (?, ?, ?, ?)', title, s.totalPaise, s.date, txnId).lastInsertRowId;
    for (const f of s.friends) {
      db.runSync(
        'INSERT INTO lent (person, phone, amount_paise, date, due_date, account_id, note, split_id) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
        f.person.trim(), f.phone.trim(), f.amountPaise, s.date, s.accountId, `Share of ${title}`, splitId,
      );
    }
  });
  return splitId;
}

export function splitInfo(id: number): SplitInfo | null {
  const s = db.getFirstSync<{ id: number; title: string; total_paise: number; date: string; me: number | null }>(
    'SELECT s.id, s.title, s.total_paise, s.date, t.amount_paise AS me FROM splits s LEFT JOIN transactions t ON t.id = s.txn_id WHERE s.id = ?',
    id,
  );
  if (!s) return null;
  const friends = listLent()
    .filter((l) => l.splitId === id)
    .reverse()
    .map((l) => ({ lentId: l.id, person: l.person, amountPaise: l.amountPaise, outstandingPaise: l.outstandingPaise }));
  return { id: s.id, title: s.title, totalPaise: s.total_paise, date: s.date, mePaise: s.me ?? 0, friends };
}

// ---------- Year in review ----------
export interface YearFacts {
  year: string; // YYYY
  incomePaise: number;
  expensePaise: number;
  cats: NamedAmount[]; // main categories, biggest first
  months: MonthTotals[]; // Jan..Dec, every month present
  entryCount: number;
  spendDays: number;
  biggest: MonthFacts['biggest'];
  emiPaidPaise: number;
  goalSavedPaise: number; // net money moved into savings goals
}

export function yearFacts(year: string): YearFacts {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const sum = rangeSummary(from, to);
  const n = db.getFirstSync<{ d: number }>(
    "SELECT COUNT(DISTINCT CASE WHEN kind = 'expense' THEN date END) AS d FROM transactions WHERE date BETWEEN ? AND ?", from, to,
  );
  const big = db.getFirstSync<{ name: string; note: string; paise: number; date: string }>(
    `SELECT ${FULL_NAME} AS name, t.note, t.amount_paise AS paise, t.date
       FROM transactions t JOIN categories c ON c.id = t.category_id ${PARENT_JOIN}
      WHERE t.kind = 'expense' AND t.date BETWEEN ? AND ? ORDER BY t.amount_paise DESC, t.id LIMIT 1`,
    from, to,
  );
  const goal = db.getFirstSync<{ s: number | null }>('SELECT SUM(amount_paise) AS s FROM goal_moves WHERE date BETWEEN ? AND ?', from, to)?.s ?? 0;
  const byMonth = new Map(monthTotalsBetween(`${year}-01`, `${year}-12`).map((m) => [m.month, m]));
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return byMonth.get(month) ?? { month, incomePaise: 0, expensePaise: 0 };
  });
  return {
    year,
    incomePaise: sum.incomePaise,
    expensePaise: sum.expensePaise,
    cats: byCategoryRange('expense', from, to).map((c) => ({ name: c.name, paise: c.paise })),
    months,
    entryCount: sum.count,
    spendDays: n?.d ?? 0,
    biggest: big ?? null,
    emiPaidPaise: debtReport(from, to).paidPaise,
    goalSavedPaise: goal,
  };
}

export function hasEntriesInYear(year: string): boolean {
  return !!db.getFirstSync('SELECT 1 FROM transactions WHERE date LIKE ? LIMIT 1', `${year}-%`);
}

// ---------- Quick add from a bank SMS ----------
// The category used last time for this merchant or person; otherwise the main category named by the hint.
export function smsCategoryGuess(party: string, kind: Kind, hint: string | null): number | null {
  if (party) {
    const past = db.getFirstSync<{ category_id: number }>(
      `SELECT t.category_id FROM transactions t JOIN categories c ON c.id = t.category_id
        WHERE t.kind = ? AND c.kind = ? AND lower(t.note) = lower(?) ORDER BY t.date DESC, t.id DESC LIMIT 1`,
      kind, kind, party,
    );
    if (past) return past.category_id;
  }
  if (!hint) return null;
  return db.getFirstSync<{ id: number }>('SELECT id FROM categories WHERE kind = ? AND parent_id IS NULL AND lower(name) = lower(?)', kind, hint)?.id ?? null;
}

// An entry of the same kind and amount on the same day: the SMS may already have been added.
export function hasSimilarEntry(kind: Kind, amountPaise: number, date: string): boolean {
  return !!db.getFirstSync('SELECT 1 FROM transactions WHERE kind = ? AND amount_paise = ? AND date = ? LIMIT 1', kind, amountPaise, date);
}
