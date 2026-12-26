import { describe, expect, it, vi } from 'vitest';
import { OLD_SCHEMA_SQL, openDb, upgradedDb } from './helpers';

const rs = (n: number) => n * 100;

describe('upgrading the database that is already on the phone', () => {
  it('saves a safety copy of the old data before changing anything', async () => {
    const db = await openDb(OLD_SCHEMA_SQL, false);
    const hook = vi.fn();
    db.setSafetyCopyHook(hook);
    db.initDb();

    expect(hook).toHaveBeenCalledTimes(1);
    const [json, fromVersion] = hook.mock.calls[0];
    expect(fromVersion).toBe(0);
    const copy = JSON.parse(json);
    expect(copy.tables.transactions).toHaveLength(2);
    expect(copy.tables.accounts[0]).not.toHaveProperty('opening_paise'); // it is the OLD shape, taken before the upgrade
    expect(copy.tables.transfers).toEqual([]); // tables the old version lacked are simply empty

    db.initDb(); // opening the app again: already up to date, no new copy
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('does not make a safety copy for a brand-new install', async () => {
    const db = await openDb(undefined, false);
    const hook = vi.fn();
    db.setSafetyCopyHook(hook);
    db.initDb();
    expect(hook).not.toHaveBeenCalled();
  });

  it('still opens when the safety copy cannot be saved', async () => {
    const db = await openDb(OLD_SCHEMA_SQL, false);
    db.setSafetyCopyHook(() => {
      throw new Error('disk full');
    });
    expect(() => db.initDb()).not.toThrow();
    expect(db.schemaVersion()).toBe(db.SCHEMA_VERSION);
  });

  it('keeps every old record and adds the new columns', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.schemaVersion()).toBe(db.SCHEMA_VERSION);
    expect(db.getAccounts().map((a) => a.name)).toEqual(['Bank', 'Cash']);
    expect(db.listTransactions().map((t) => t.amountPaise).sort((a, b) => a - b)).toEqual([1805000, 9600000]);
    expect(db.listAccountBalances().every((a) => a.openingPaise === 0)).toBe(true);
    expect(db.listAccountBalances().find((a) => a.name === 'Bank')!.balancePaise).toBe(9600000 - 1805000);

    // goal balance typed in before keeps counting as the starting amount
    expect(db.listGoals().find((g) => g.name === 'Emergency fund')!.savedPaise).toBe(500000);
    expect(db.getSetting('last_backup')).toBe('2026-12-20');
  });

  it('keeps old debts and paid payments and invents no interest rate', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    const debts = db.listDebts();
    expect(debts).toHaveLength(2); // the old list is not replaced by the starter plan
    const gold = debts.find((d) => d.name === 'Gold loan - Girija')!;
    expect([gold.ratePct, gold.interestStart, gold.plannedPaise]).toEqual([0, null, 15289200]);
    const bhuvana = debts.find((d) => d.name === 'Bhuvana')!;
    expect([bhuvana.ratePct, bhuvana.paidPaise]).toEqual([0, 600000]);
    // an old "paid" payment has no linked expense; unticking it must not delete anything
    const pay = db.listDebtPayments(bhuvana.id)[0];
    const before = db.listTransactions().length;
    db.setPaymentPaid(pay.id, false, '2027-01-05');
    expect(db.listTransactions()).toHaveLength(before);
  });

  it('keeps recurring items and now allows day 29 to 31', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24)); // 24 Dec 2026
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.listRecurring()).toHaveLength(1);
    expect(db.listRecurring()[0]).toMatchObject({ day: 1, amountPaise: 1805000, note: 'Rent' });
    db.addRecurring({ kind: 'expense', amountPaise: rs(100), categoryId: 3, accountId: 1, day: 31, note: 'x' });
    expect(db.listRecurring().map((r) => r.day)).toEqual([1, 31]);
    // the month already logged before the upgrade is not created a second time
    expect(db.applyDueRecurring('2026-12-31')).toBe(1); // only the new item's December entry
    vi.useRealTimers();
  });

  it('adds the tag column (old entries get no tag) and skips the welcome screen for existing users', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.listTransactions().every((t) => t.tag === '')).toBe(true);
    expect(db.needsWelcome()).toBe(false);
  });

  it('works end to end after the upgrade: new features use the old data', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    db.moveGoalMoney(db.listGoals()[0].id, rs(1000), '2027-01-10');
    expect(db.listGoals()[0].savedPaise).toBe(500000 + rs(1000));
    const out = JSON.parse(db.exportAll());
    expect(Object.keys(out.tables)).toContain('goal_moves');
  });

  it('adds sub-categories to old categories without changing their ids', async () => {
    const before = await openDb(OLD_SCHEMA_SQL, false);
    const oldCats = JSON.parse(before.exportAll()).tables.categories;
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    const cats = [...db.getCategories('income'), ...db.getCategories('expense')];
    expect(cats.every((c) => c.parentId === null)).toBe(true);
    expect(cats.map((c) => [c.id, c.name]).sort()).toEqual(oldCats.map((c: { id: number; name: string }) => [c.id, c.name]).sort());
    // entries, recurring items and budgets still point at the same categories
    expect(db.listRecurring()[0].categoryName).toBe('Rent - Chennai');
    const rent = cats.find((c) => c.name === 'Rent - Chennai')!.id;
    expect(db.addCategory('Advance', 'expense', rent)).toBeNull();
    expect(db.addCategory('Rent - Chennai', 'expense')).toMatch(/already exists/); // names stay unique among main categories
  });

  it('gives old debts a type, no due day, and keeps adding expenses when paid (v6)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    for (const d of db.listDebts()) expect([d.type, d.dueDay, d.logExpense]).toEqual(['other', null, true]);
    const gold = db.listDebts().find((d) => d.name === 'Gold loan - Girija')!;
    const pay = db.listDebtPayments(gold.id).find((p) => !p.paid)!;
    const before = db.listTransactions().length;
    db.setPaymentPaid(pay.id, true, '2027-01-05');
    expect(db.listTransactions()).toHaveLength(before + 1);
    expect(db.schemaVersion()).toBe(db.SCHEMA_VERSION);
  });

  it('adds the bills tables, empty, to an old database (v7)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.listBills()).toEqual([]);
    const id = db.addBill({ name: 'Netflix', kind: 'subscription', amountPaise: 19900, variable: false, freq: 'monthly', nextDue: '2027-01-10', categoryId: null, accountId: null, remindDays: 2, note: '' });
    expect(typeof id).toBe('number');
    expect(typeof db.payBill(id as number, 19900, '2027-01-10', null)).toBe('number');
  });

  it('adds the lent-money tables, empty, to an old database (v8)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.listLent()).toEqual([]);
    const id = db.addLent({ person: 'Ravi', phone: '', amountPaise: 50000, date: '2026-12-01', dueDate: null, accountId: null, note: '' });
    expect(typeof id).toBe('number');
  });

  it('gives old goals no month, no icon and keeps them open (v9)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    const g = db.listGoals('2027-01-10').find((x) => x.name === 'Emergency fund')!;
    expect(g).toMatchObject({ targetMonth: null, icon: '', color: '', closedAt: null, savedPaise: 500000, startPaise: 500000, monthPaise: 0 });
    expect(db.updateGoal(g.id, g.name, rs(100000), { targetMonth: '2027-12', icon: 'medkit' })).toBeNull();
    expect(db.listGoals().find((x) => x.id === g.id)!.targetMonth).toBe('2027-12');
  });

  it('adds the splits table and a split link on lent money (v10)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    const cat = db.getCategories('expense')[0].id;
    const acc = db.getAccounts()[0].id;
    const id = db.addFriendSplit({ totalPaise: 100000, mePaise: 50000, categoryId: cat, accountId: acc, date: '2027-01-05', note: '', tag: '', friends: [{ person: 'Ravi', phone: '', amountPaise: 50000 }] });
    expect(typeof id).toBe('number');
    expect(db.listLent()[0].splitId).toBe(id);
  });

  it('adds an empty receipt column to old entries (v11)', async () => {
    const db = await upgradedDb(OLD_SCHEMA_SQL);
    expect(db.receiptsInUse()).toEqual([]);
    const cat = db.getCategories('expense')[0].id;
    const acc = db.getAccounts()[0].id;
    const id = db.addTransaction({ kind: 'expense', amountPaise: 45000, categoryId: cat, accountId: acc, date: '2027-01-05', note: '' });
    db.setReceipt(id, 'file:///data/receipts/entry-1.jpg');
    expect(db.getReceipt(id)).toBe('file:///data/receipts/entry-1.jpg');
    expect(db.entriesWithReceipts().has(id)).toBe(true);
  });

  it('leaves the data completely unchanged when the upgrade fails part-way', async () => {
    // A damaged recurring table (no note column) makes one upgrade step fail after earlier steps succeeded.
    const damaged = OLD_SCHEMA_SQL.replace("note TEXT NOT NULL DEFAULT '', start_month", 'start_month').replace(
      "INSERT INTO recurring (kind, amount_paise, category_id, account_id, day, note, start_month) VALUES ('expense', 1805000, 3, 1, 1, 'Rent', '2026-12');",
      "INSERT INTO recurring (kind, amount_paise, category_id, account_id, day, start_month) VALUES ('expense', 1805000, 3, 1, 1, '2026-12');",
    );
    const db = await openDb(damaged, false);
    const hook = vi.fn();
    db.setSafetyCopyHook(hook);

    expect(() => db.initDb()).toThrow(/could not be upgraded and was left unchanged/);
    expect(hook).toHaveBeenCalledTimes(1); // the safety copy was made first
    expect(db.schemaVersion()).toBe(0);
    const tables = JSON.parse(db.exportAll()).tables;
    expect(tables.accounts[0]).not.toHaveProperty('opening_paise'); // the column added before the failure was rolled back
    expect(tables.transactions).toHaveLength(2);
    expect(tables.goals[0].saved_paise).toBe(500000);
  });
});
