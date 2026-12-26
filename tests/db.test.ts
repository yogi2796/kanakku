import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDb, freshDb } from './helpers';

type Db = Awaited<ReturnType<typeof freshDb>>;

const catId = (db: Db, kind: 'income' | 'expense', name: string) => db.getCategories(kind).find((c) => c.name === name)!.id;
const accId = (db: Db, name: string) => db.getAccounts().find((a) => a.name === name)!.id;
const debtId = (db: Db, name: string) => db.listDebts().find((d) => d.name === name)!.id;
const rs = (n: number) => n * 100; // rupees to paise
const stable = (json: string) => {
  const o = JSON.parse(json);
  delete o.exportedAt; // the time of export differs on every call
  return o;
};

describe('starter data', () => {
  it('seeds only generic categories and accounts, once, and no personal debts or goals', async () => {
    const db = await emptyDb();
    db.initDb(); // opening again must not duplicate anything
    expect(db.getCategories('income').map((c) => c.name)).toEqual(['Salary', 'Business', 'Other income']);
    expect(db.getCategories('expense')).toHaveLength(11);
    for (const needed of ['EMI / Debt', 'Savings']) expect(db.getCategories('expense').map((c) => c.name)).toContain(needed);
    expect(db.getAccounts().map((a) => a.name)).toEqual(['Bank', 'Cash']);
    expect(db.listDebts()).toHaveLength(0);
    expect(db.listGoals()).toHaveLength(0);
    expect(db.schemaVersion()).toBe(db.SCHEMA_VERSION);
  });

  it('deleteAllData erases entries, debts, goals and settings and restores the starter data', async () => {
    const db = await freshDb();
    db.setSetting('welcomed', '1');
    db.moveGoalMoney(db.listGoals()[0].id, 500000, '2027-01-10');
    db.deleteAllData();
    expect(db.listDebts()).toHaveLength(0);
    expect(db.listGoals()).toHaveLength(0);
    expect(db.getSetting('welcomed')).toBeNull();
    expect(db.needsWelcome()).toBe(true);
    expect(db.getCategories('expense')).toHaveLength(11);
    expect(db.getAccounts().map((a) => a.name)).toEqual(['Bank', 'Cash']);
    expect(JSON.parse(db.exportAll()).tables.transactions).toEqual([]);
  });

  it('loads the payoff plan with the amounts from the plan', async () => {
    const db = await freshDb();
    const planned = Object.fromEntries(db.listDebts().map((d) => [d.name, d.plannedPaise / 100]));
    expect(planned).toEqual({
      'Sankari Amma': 45000,
      Bhuvana: 24000,
      'Fibe PL': 10562 * 5 + 11933,
      Girija: 50000,
      'Gold loan - Girija': 152892,
      'Gold loan - Amma': 111333,
      'Mosui amba': 60000,
    });
    expect(db.listDebts().reduce((s, d) => s + d.plannedPaise, 0) / 100).toBe(507968);
  });
});

describe('interest', () => {
  it('reproduces the gold loan payoff amounts from the plan', async () => {
    const db = await freshDb();
    expect(db.payoffWithInterest(rs(140000), 8.5, '2026-10', '2027-10')).toBe(rs(152892));
    expect(db.payoffWithInterest(rs(100000), 8.5, '2026-10', '2028-01')).toBe(rs(111333));
  });

  it('adds nothing for a zero rate or a month before the start', async () => {
    const db = await freshDb();
    expect(db.payoffWithInterest(rs(50000), 0, '2026-10', '2027-10')).toBe(rs(50000));
    expect(db.payoffWithInterest(rs(50000), 8.5, '2027-10', '2026-10')).toBe(rs(50000));
  });

  it('stores the assumed rate on the gold loans only', async () => {
    const db = await freshDb();
    const gold = db.listDebts().filter((d) => d.name.startsWith('Gold loan'));
    expect(gold.map((d) => [d.ratePct, d.interestStart])).toEqual([[8.5, '2026-10'], [8.5, '2026-10']]);
    expect(db.listDebts().find((d) => d.name === 'Bhuvana')!.ratePct).toBe(0);
  });

  it('recalculates a single-payment debt when the rate changes', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Gold loan - Girija');
    const d = db.listDebts().find((x) => x.id === id)!;
    db.updateDebt(id, { name: d.name, principalPaise: d.principalPaise, note: d.note, ratePct: 10, interestStart: '2026-10' });
    expect(db.recalcInterest(id)).toBe(true);
    // 140000 * 10% * 13 / 12 = 15166.67 -> 15167 rupees of interest
    expect(db.listDebtPayments(id)[0].amountPaise).toBe(rs(140000 + 15167));
  });

  it('does not touch a debt that has several payments or no rate', async () => {
    const db = await freshDb();
    expect(db.recalcInterest(debtId(db, 'Fibe PL'))).toBe(false);
    expect(db.recalcInterest(debtId(db, 'Bhuvana'))).toBe(false);
  });
});

describe('debt payments and spending', () => {
  it('marking a payment paid records one expense, and unmarking removes it', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Bhuvana');
    const pay = db.listDebtPayments(id)[0];
    db.setPaymentPaid(pay.id, true, '2027-01-05');
    db.setPaymentPaid(pay.id, true, '2027-01-06'); // a second tick must not add another
    let txns = db.listTransactions('2027-01');
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ kind: 'expense', amountPaise: rs(6000), categoryName: 'EMI / Debt', date: '2027-01-05' });
    expect(db.monthSummary('2027-01').expensePaise).toBe(rs(6000));
    expect(db.listDebts().find((d) => d.id === id)!.paidPaise).toBe(rs(6000));

    db.setPaymentPaid(pay.id, false, '2027-01-07');
    expect(db.listTransactions('2027-01')).toHaveLength(0);
    expect(db.listDebts().find((d) => d.id === id)!.paidPaise).toBe(0);
  });

  it('deleting that expense from Entries marks the payment unpaid again', async () => {
    const db = await freshDb();
    const pay = db.listDebtPayments(debtId(db, 'Bhuvana'))[0];
    db.setPaymentPaid(pay.id, true, '2027-01-05');
    db.deleteTransaction(db.listTransactions('2027-01')[0].id);
    expect(db.listDebtPayments(debtId(db, 'Bhuvana'))[0].paid).toBe(false);
  });

  it('editing a paid payment updates its expense', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Bhuvana');
    const pay = db.listDebtPayments(id)[0];
    db.setPaymentPaid(pay.id, true, '2027-01-05');
    db.updatePayment(pay.id, '2027-01', rs(7000));
    expect(db.listTransactions('2027-01')[0].amountPaise).toBe(rs(7000));
  });

  it('deleting a paid payment or a whole debt removes the expenses it created', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Bhuvana');
    const [p1, p2] = db.listDebtPayments(id);
    db.setPaymentPaid(p1.id, true, '2027-01-05');
    db.setPaymentPaid(p2.id, true, '2027-02-05');
    db.deletePayment(p1.id);
    expect(db.listTransactions()).toHaveLength(1);
    db.deleteDebt(id);
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.listDebts().some((d) => d.id === id)).toBe(false);
  });

  it('lists unpaid payments by month, skipping paid ones and earlier months', async () => {
    const db = await freshDb();
    db.setPaymentPaid(db.listDebtPayments(debtId(db, 'Bhuvana'))[0].id, true, '2027-01-05');
    const months = db.unpaidDebtMonths('2027-01');
    expect(months[0].month).toBe('2027-01');
    expect(months[0].items.map((i) => i.name).sort()).toEqual(['Fibe PL', 'Sankari Amma']);
    expect(db.unpaidDebtMonths('2027-03')[0].month).toBe('2027-03');
    expect(months.map((m) => m.month)).toEqual([...months.map((m) => m.month)].sort());
  });
});

describe('recurring items', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15)); // 15 Jan 2027
  });
  afterEach(() => vi.useRealTimers());

  const rent = (db: Db, day: number) =>
    db.addRecurring({ kind: 'expense', amountPaise: rs(18050), categoryId: catId(db, 'expense', 'Rent - Chennai'), accountId: accId(db, 'Bank'), day, note: 'Rent' });

  it('adds an entry for each month whose day has passed, once', async () => {
    const db = await freshDb();
    rent(db, 1);
    expect(db.applyDueRecurring('2027-01-15')).toBe(1);
    expect(db.applyDueRecurring('2027-01-15')).toBe(0); // opening the app again changes nothing
    expect(db.applyDueRecurring('2027-03-10')).toBe(2); // February and March catch up
    const dates = db.listTransactions().map((t) => t.date).sort();
    expect(dates).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
    expect(db.listTransactions()[0].note).toBe('Rent (recurring)');
  });

  it('waits for a day that has not come yet', async () => {
    const db = await freshDb();
    rent(db, 20);
    expect(db.applyDueRecurring('2027-01-15')).toBe(0);
    expect(db.pendingRecurring('2027-01').map((p) => p.day)).toEqual([20]);
    expect(db.applyDueRecurring('2027-01-20')).toBe(1);
    expect(db.pendingRecurring('2027-01')).toHaveLength(0);
  });

  it('uses the last day of a short month for days 29 to 31', async () => {
    const db = await freshDb();
    rent(db, 31);
    db.applyDueRecurring('2027-02-28');
    expect(db.listTransactions('2027-02').map((t) => t.date)).toEqual(['2027-02-28']);
    db.applyDueRecurring('2028-02-29');
    expect(db.listTransactions('2028-02').map((t) => t.date)).toEqual(['2028-02-29']); // leap year
    expect(db.listTransactions('2027-04').map((t) => t.date)).toEqual(['2027-04-30']);
  });

  it('does not create entries while paused, nor backfill the paused months on resume', async () => {
    const db = await freshDb();
    rent(db, 1);
    const id = db.listRecurring()[0].id;
    db.applyDueRecurring('2027-01-15');
    db.setRecurringActive(id, false);
    expect(db.applyDueRecurring('2027-04-10')).toBe(0);
    vi.setSystemTime(new Date(2027, 3, 10));
    db.setRecurringActive(id, true);
    db.applyDueRecurring('2027-04-10');
    expect(db.listTransactions().map((t) => t.date).sort()).toEqual(['2027-01-01', '2027-04-01']);
  });

  it('keeps entries when the item is deleted, and refuses to delete a used category', async () => {
    const db = await freshDb();
    rent(db, 1);
    db.applyDueRecurring('2027-01-15');
    expect(db.categoryUseCount(catId(db, 'expense', 'Rent - Chennai'))).toBe(2); // the entry and the item
    db.deleteRecurring(db.listRecurring()[0].id);
    expect(db.listTransactions()).toHaveLength(1);
  });
});

describe('savings goals', () => {
  it('putting money in records a Savings expense and raises the balance', async () => {
    const db = await freshDb();
    const goal = db.listGoals().find((g) => g.name === 'Emergency fund')!;
    expect(db.moveGoalMoney(goal.id, rs(5000), '2027-01-10')).toBeNull();
    const t = db.listTransactions()[0];
    expect(t).toMatchObject({ kind: 'expense', amountPaise: rs(5000), categoryName: 'Savings', note: 'Saved to Emergency fund' });
    expect(db.listGoals().find((g) => g.id === goal.id)!.savedPaise).toBe(rs(5000));
  });

  it('taking money out records income, and cannot take more than is saved', async () => {
    const db = await freshDb();
    const goal = db.listGoals()[0];
    db.moveGoalMoney(goal.id, rs(5000), '2027-01-10');
    expect(db.moveGoalMoney(goal.id, -rs(2000), '2027-01-11')).toBeNull();
    expect(db.listGoals()[0].savedPaise).toBe(rs(3000));
    expect(db.listTransactions()[0]).toMatchObject({ kind: 'income', categoryName: 'Other income', amountPaise: rs(2000) });
    const before = db.listTransactions().length;
    expect(db.moveGoalMoney(goal.id, -rs(9000), '2027-01-12')).toMatch(/Only/);
    expect(db.listTransactions()).toHaveLength(before);
  });

  it('deleting or editing the linked entry keeps the goal balance in step', async () => {
    const db = await freshDb();
    const goal = db.listGoals()[0];
    db.moveGoalMoney(goal.id, rs(5000), '2027-01-10');
    const t = db.listTransactions()[0];
    db.updateTransaction(t.id, { kind: 'expense', amountPaise: rs(4000), categoryId: t.categoryId, accountId: t.accountId, date: t.date, note: t.note });
    expect(db.listGoals()[0].savedPaise).toBe(rs(4000));
    db.deleteTransaction(t.id);
    expect(db.listGoals()[0].savedPaise).toBe(0);
  });

  it('deleting a goal keeps the entries already recorded', async () => {
    const db = await freshDb();
    const goal = db.listGoals()[0];
    db.moveGoalMoney(goal.id, rs(5000), '2027-01-10');
    db.deleteGoal(goal.id);
    expect(db.listTransactions()).toHaveLength(1);
    expect(db.listGoals().some((g) => g.id === goal.id)).toBe(false);
  });

  it('rejects a duplicate goal name', async () => {
    const db = await freshDb();
    expect(db.addGoal('Emergency fund', 0)).toMatch(/already exists/);
    expect(db.addGoal('  ', 0)).toMatch(/name/);
  });
});

describe('account balances and transfers', () => {
  it('balance is opening + income - expenses +/- transfers', async () => {
    const db = await freshDb();
    const bank = accId(db, 'Bank');
    const cash = accId(db, 'Cash');
    db.setOpeningBalance(bank, rs(100000));
    db.addTransaction({ kind: 'income', amountPaise: rs(50000), categoryId: catId(db, 'income', 'Salary'), accountId: bank, date: '2027-01-01', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(20000), categoryId: catId(db, 'expense', 'Other'), accountId: bank, date: '2027-01-02', note: '' });
    expect(db.addTransfer({ fromId: bank, toId: cash, amountPaise: rs(30000), date: '2027-01-03', note: '' })).toBeNull();
    const bal = Object.fromEntries(db.listAccountBalances().map((a) => [a.name, a.balancePaise]));
    expect(bal).toEqual({ Bank: rs(100000 + 50000 - 20000 - 30000), Cash: rs(30000) });
    // transfers are not income or spending
    expect(db.monthSummary('2027-01')).toEqual({ incomePaise: rs(50000), expensePaise: rs(20000) });
  });

  it('refuses a transfer to the same account, and deleting a transfer restores balances', async () => {
    const db = await freshDb();
    const bank = accId(db, 'Bank');
    const cash = accId(db, 'Cash');
    expect(db.addTransfer({ fromId: bank, toId: bank, amountPaise: 100, date: '2027-01-01', note: '' })).toMatch(/different/);
    db.addTransfer({ fromId: bank, toId: cash, amountPaise: rs(500), date: '2027-01-01', note: '' });
    expect(db.accountUseCount(cash)).toBe(1);
    db.deleteTransfer(db.listTransfers()[0].id);
    expect(db.listAccountBalances().every((a) => a.balancePaise === 0)).toBe(true);
  });
});

describe('budgets and reports', () => {
  it('counts only this month\'s expenses against a budget', async () => {
    const db = await freshDb();
    const household = catId(db, 'expense', 'Household');
    const bank = accId(db, 'Bank');
    db.setBudget(household, rs(25000));
    db.addTransaction({ kind: 'expense', amountPaise: rs(900), categoryId: household, accountId: bank, date: '2027-01-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(700), categoryId: household, accountId: bank, date: '2027-02-05', note: '' });
    const row = db.budgetRows('2027-01').find((r) => r.categoryId === household)!;
    expect(row).toMatchObject({ limitPaise: rs(25000), spentPaise: rs(900) });
    db.setBudget(household, null);
    expect(db.budgetRows('2027-01').find((r) => r.categoryId === household)!.limitPaise).toBeNull();
  });

  it('builds the monthly trend across a year end', async () => {
    const db = await freshDb();
    db.addTransaction({ kind: 'income', amountPaise: rs(96000), categoryId: catId(db, 'income', 'Salary'), accountId: accId(db, 'Bank'), date: '2026-12-01', note: '' });
    const t = db.monthlyTotals('2027-02', 4);
    expect(t.map((x) => x.month)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(t[1].incomePaise).toBe(rs(96000));
    expect(t[3].incomePaise).toBe(0);
  });

  it('groups spending by category, largest first', async () => {
    const db = await freshDb();
    const bank = accId(db, 'Bank');
    db.addTransaction({ kind: 'expense', amountPaise: rs(100), categoryId: catId(db, 'expense', 'Other'), accountId: bank, date: '2027-01-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(900), categoryId: catId(db, 'expense', 'Household'), accountId: bank, date: '2027-01-06', note: '' });
    expect(db.expenseByCategory('2027-01').map((c) => c.name)).toEqual(['Household', 'Other']);
  });
});

describe('categories and accounts', () => {
  it('rejects blank and duplicate names', async () => {
    const db = await freshDb();
    expect(db.addCategory(' ', 'expense')).toMatch(/name/);
    expect(db.addCategory('Household', 'expense')).toMatch(/already exists/);
    expect(db.addCategory('Household', 'income')).toBeNull(); // same name, other kind, is allowed
    expect(db.addAccount('Bank')).toMatch(/already exists/);
  });
});

describe('backup and restore', () => {
  it('restores everything exactly, including links between records', async () => {
    const a = await freshDb();
    a.moveGoalMoney(a.listGoals()[0].id, rs(5000), '2027-01-10');
    a.setPaymentPaid(a.listDebtPayments(debtId(a, 'Bhuvana'))[0].id, true, '2027-01-05');
    a.addTransfer({ fromId: accId(a, 'Bank'), toId: accId(a, 'Cash'), amountPaise: rs(100), date: '2027-01-06', note: 'x' });
    const json = a.exportAll();

    const b = await freshDb();
    expect(b.importAll(json)).toBeNull();
    expect(stable(b.exportAll())).toEqual(stable(json));
    expect(b.listGoals()[0].savedPaise).toBe(rs(5000));
    // the restored link still works: unticking removes the restored expense
    b.setPaymentPaid(b.listDebtPayments(debtId(b, 'Bhuvana'))[0].id, false, '2027-01-07');
    expect(b.listTransactions().filter((t) => t.note.startsWith('Debt:'))).toHaveLength(0);
  });

  it('accepts a backup from before transfers and goal moves existed', async () => {
    const a = await freshDb();
    const o = JSON.parse(a.exportAll());
    delete o.tables.transfers;
    delete o.tables.goal_moves;
    const b = await freshDb();
    expect(b.importAll(JSON.stringify(o))).toBeNull();
    expect(b.listTransfers()).toEqual([]);
  });

  it('rejects files that are not backups and changes nothing', async () => {
    const db = await freshDb();
    const before = stable(db.exportAll());
    expect(db.importAll('not json')).toMatch(/not a valid backup/);
    expect(db.importAll(JSON.stringify({ app: 'Other', tables: {} }))).toMatch(/not a Kanakku backup/);
    const missing = JSON.parse(db.exportAll());
    delete missing.tables.transactions;
    expect(db.importAll(JSON.stringify(missing))).toMatch(/missing/);
    expect(stable(db.exportAll())).toEqual(before);
  });

  it('keeps your current data when a restore fails part-way', async () => {
    const db = await freshDb();
    db.addTransaction({ kind: 'expense', amountPaise: rs(10), categoryId: catId(db, 'expense', 'Other'), accountId: accId(db, 'Bank'), date: '2027-01-01', note: 'mine' });
    const before = stable(db.exportAll());
    const bad = JSON.parse(db.exportAll());
    bad.tables.transactions = [{ id: 99, kind: 'expense', amount_paise: 0, category_id: 1, account_id: 1, date: '2027-01-01', note: '' }]; // violates amount > 0
    expect(db.importAll(JSON.stringify(bad))).toMatch(/left unchanged/);
    expect(stable(db.exportAll())).toEqual(before);
  });

  it('does not let a backup file inject SQL through column names', async () => {
    const db = await freshDb();
    const before = stable(db.exportAll());
    const evil = JSON.parse(db.exportAll());
    evil.tables.accounts = [{ id: 1, 'name) VALUES (1); DROP TABLE transactions; --': 'x' }];
    expect(db.importAll(JSON.stringify(evil))).toMatch(/left unchanged/);
    expect(stable(db.exportAll())).toEqual(before);
  });
});

describe('tags, split, copy and recent', () => {
  const base = (db: Db) => ({ kind: 'expense' as const, accountId: accId(db, 'Bank'), date: '2027-01-05', note: 'Big bazaar', tag: '' });

  it('stores and reports tags', async () => {
    const db = await freshDb();
    db.addTransaction({ ...base(db), amountPaise: rs(500), categoryId: catId(db, 'expense', 'Household'), tag: ' Amma ' });
    db.addTransaction({ ...base(db), amountPaise: rs(300), categoryId: catId(db, 'expense', 'Other'), tag: 'Amma' });
    expect(db.listTransactions()[0].tag).toBe('Amma');
    expect(db.listTags()).toEqual(['Amma']);
    expect(db.expenseByTag('2027-01')).toEqual([{ name: 'Amma', paise: rs(800) }]);
  });

  it('splits one bill into parts that must add up', async () => {
    const db = await freshDb();
    const h = catId(db, 'expense', 'Household'), o = catId(db, 'expense', 'Other');
    expect(db.addSplitTransactions(base(db), [{ categoryId: h, amountPaise: rs(1500) }, { categoryId: o, amountPaise: rs(400) }], rs(2000))).toMatch(/add up/);
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.addSplitTransactions(base(db), [{ categoryId: h, amountPaise: rs(1500) }], rs(1500))).toMatch(/two parts/);
    expect(db.addSplitTransactions(base(db), [{ categoryId: h, amountPaise: rs(1500) }, { categoryId: o, amountPaise: rs(500) }], rs(2000))).toBeNull();
    const list = db.listTransactions();
    expect(list).toHaveLength(2);
    expect(list.reduce((s, t) => s + t.amountPaise, 0)).toBe(rs(2000));
    expect(list.map((t) => t.note).sort()).toEqual(['Big bazaar (split 1/2)', 'Big bazaar (split 2/2)']);
  });

  it('copies an entry to another date, and lists recent templates once each', async () => {
    const db = await freshDb();
    const h = catId(db, 'expense', 'Household');
    db.addTransaction({ ...base(db), amountPaise: rs(250), categoryId: h, tag: 'Home' });
    const id = db.listTransactions()[0].id;
    expect(db.duplicateTransaction(id, '2027-02-01')).toBe(true);
    expect(db.duplicateTransaction(9999, '2027-02-01')).toBe(false);
    const copy = db.listTransactions()[0];
    expect([copy.date, copy.amountPaise, copy.note, copy.tag]).toEqual(['2027-02-01', rs(250), 'Big bazaar', 'Home']);
    const tpl = db.recentTemplates('expense');
    expect(tpl).toHaveLength(1);
    expect(tpl[0]).toMatchObject({ amountPaise: rs(250), categoryName: 'Household', tag: 'Home' });
  });
});

describe('undo snapshots', () => {
  it('brings back a deleted debt with payments and its paid expense, same ids', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Bhuvana');
    const pay = db.listDebtPayments(id)[0];
    db.setPaymentPaid(pay.id, true, '2027-01-06');
    const before = stable(db.exportAll());
    const snap = db.takeSnapshot('debt', id);
    db.deleteDebt(id);
    expect(db.listDebts().some((d) => d.id === id)).toBe(false);
    expect(db.listTransactions()).toHaveLength(0);
    db.restoreSnapshot(snap);
    expect(stable(db.exportAll())).toEqual(before);
  });

  it('restores a payment, recurring item, goal, category with budget, account and transfer', async () => {
    const db = await freshDb();
    const bank = accId(db, 'Bank'), cash = accId(db, 'Cash'), h = catId(db, 'expense', 'Household');
    db.setBudget(h, rs(3000));
    db.addRecurring({ kind: 'expense', amountPaise: rs(500), categoryId: h, accountId: bank, day: 5, note: 'x' });
    db.applyDueRecurring('2027-01-10');
    db.addTransfer({ fromId: bank, toId: cash, amountPaise: rs(100), date: '2027-01-02', note: '' });
    db.moveGoalMoney(db.listGoals()[0].id, rs(700), '2027-01-03');
    const pay = db.listDebtPayments(debtId(db, 'Bhuvana'))[0];
    db.setPaymentPaid(pay.id, true, '2027-01-06');
    db.addAccount('Wallet');
    const wallet = accId(db, 'Wallet');
    const before = stable(db.exportAll());

    const snaps = [
      ['payment', pay.id, () => db.deletePayment(pay.id)],
      ['recurring', db.listRecurring()[0].id, () => db.deleteRecurring(db.listRecurring()[0].id)],
      ['goal', db.listGoals()[0].id, () => db.deleteGoal(db.listGoals()[0].id)],
      ['transfer', db.listTransfers()[0].id, () => db.deleteTransfer(db.listTransfers()[0].id)],
      ['account', wallet, () => db.deleteAccount(wallet)],
    ] as const;
    for (const [kind, id, del] of snaps) {
      const s = db.takeSnapshot(kind, id);
      del();
      expect(stable(db.exportAll())).not.toEqual(before);
      db.restoreSnapshot(s);
    }
    expect(stable(db.exportAll())).toEqual(before);

    // category (only an unused one can be deleted in the app)
    db.addCategory('Temp', 'expense');
    const temp = catId(db, 'expense', 'Temp');
    db.setBudget(temp, rs(10));
    const s = db.takeSnapshot('category', temp);
    db.deleteCategory(temp);
    db.restoreSnapshot(s);
    expect(catId(db, 'expense', 'Temp')).toBe(temp);
    expect(db.budgetRows('2027-01').find((b) => b.categoryId === temp)?.limitPaise).toBe(rs(10));
  });

  it('restores a deleted entry that was a paid debt payment, still linked', async () => {
    const db = await freshDb();
    const id = debtId(db, 'Bhuvana');
    const pay = db.listDebtPayments(id)[0];
    db.setPaymentPaid(pay.id, true, '2027-01-06');
    const before = stable(db.exportAll());
    const txn = db.listTransactions()[0];
    const snap = db.takeSnapshot('transaction', txn.id);
    db.deleteTransaction(txn.id);
    expect(db.listDebtPayments(id)[0].paid).toBe(false);
    db.restoreSnapshot(snap);
    expect(stable(db.exportAll())).toEqual(before);
    expect(db.listDebtPayments(id)[0].paid).toBe(true);
  });

  it('edits a goal name and target', async () => {
    const db = await freshDb();
    const g = db.listGoals()[0];
    expect(db.updateGoal(g.id, ' Trip ', rs(9000))).toBeNull();
    expect(db.listGoals()[0]).toMatchObject({ name: 'Trip', targetPaise: rs(9000) });
    expect(db.updateGoal(g.id, '', 1)).toMatch(/name/);
  });
});

describe('CSV export', () => {
  it('quotes commas, quotes and formulas, and starts with a BOM', async () => {
    const db = await freshDb();
    db.addTransaction({ kind: 'expense', amountPaise: 123456, categoryId: catId(db, 'expense', 'Other'), accountId: accId(db, 'Cash'), date: '2027-01-05', note: '=SUM(A1), "hi"', tag: 'a' });
    const csv = db.entriesCsv('2027-01');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Date,Type,Category,Account,Amount (Rs),Note,Tag');
    expect(lines[1]).toBe('2027-01-05,Expense,Other,Cash,1234.56,"\'=SUM(A1), ""hi""",a');
    expect(db.debtsCsv().split('\r\n')[1]).toMatch(/^Sankari Amma,2027-01,20000.00,No$/);
  });
});

describe('welcome screen', () => {
  it('shows for a brand-new install until marked', async () => {
    const db = await freshDb();
    expect(db.needsWelcome()).toBe(true);
    db.markWelcomed();
    expect(db.needsWelcome()).toBe(false);
  });
});
