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

describe('savings goals with a month and a plan', () => {
  it('saves the month, icon and colour, and needs a target to have a month', async () => {
    const db = await freshDb();
    expect(db.addGoal('Bike', 0, { targetMonth: '2027-06' })).toMatch(/target/);
    expect(db.addGoal('Bike', rs(60000), { targetMonth: '2027-06', icon: 'bicycle', color: '#f97316' })).toBeNull();
    const id = db.goalIdByName('Bike')!;
    expect(db.listGoals().find((g) => g.id === id)).toMatchObject({ targetMonth: '2027-06', icon: 'bicycle', color: '#f97316', closedAt: null });
    expect(db.updateGoal(id, 'Bike', rs(70000))).toBeNull(); // options left out are kept
    expect(db.listGoals().find((g) => g.id === id)).toMatchObject({ targetPaise: rs(70000), targetMonth: '2027-06', icon: 'bicycle' });
    expect(db.updateGoal(id, 'Bike', rs(70000), { targetMonth: null })).toBeNull();
    expect(db.listGoals().find((g) => g.id === id)!.targetMonth).toBeNull();
  });

  it('records the date and account, and counts this month and the last three', async () => {
    const db = await freshDb();
    db.addGoal('Bike', rs(60000));
    const id = db.goalIdByName('Bike')!;
    db.moveGoalMoney(id, rs(1000), '2026-10-31', accId(db, 'Cash')); // before the three months
    db.moveGoalMoney(id, rs(2000), '2026-11-05', accId(db, 'Cash'));
    db.moveGoalMoney(id, rs(3000), '2027-01-02');
    const g = db.listGoals('2027-01-15').find((x) => x.id === id)!;
    expect([g.savedPaise, g.monthPaise, g.recentPaise]).toEqual([rs(6000), rs(3000), rs(5000)]);
    const moves = db.listGoalMoves(id);
    expect(moves.map((m) => [m.date, m.accountName])).toEqual([['2027-01-02', 'Bank'], ['2026-11-05', 'Cash'], ['2026-10-31', 'Cash']]);
    expect(db.listTransactions().find((t) => t.date === '2026-11-05')!.accountName).toBe('Cash');
  });

  it('deleting a move removes its entry, and undo brings both back', async () => {
    const db = await freshDb();
    db.addGoal('Bike', rs(60000));
    const id = db.goalIdByName('Bike')!;
    db.moveGoalMoney(id, rs(3000), '2027-01-02');
    const move = db.listGoalMoves(id)[0];
    const snap = db.takeSnapshot('goalmove', move.id);
    db.deleteGoalMove(move.id);
    expect(db.listGoals().find((g) => g.id === id)!.savedPaise).toBe(0);
    expect(db.listTransactions()).toHaveLength(0);
    db.restoreSnapshot(snap);
    expect(db.listGoals().find((g) => g.id === id)!.savedPaise).toBe(rs(3000));
    expect(db.listTransactions()).toHaveLength(1);
  });

  it('keeps what is still to save this month out of the forecast, until the goal is closed', async () => {
    const db = await freshDb();
    db.addGoal('Bike', rs(60000), { targetMonth: '2027-06' });
    const id = db.goalIdByName('Bike')!;
    db.moveGoalMoney(id, rs(4000), '2027-01-03');
    const goalItems = () => db.forecastInput('2027-01-10').items.filter((i) => i.source === 'goal');
    expect(goalItems()).toEqual([expect.objectContaining({ label: 'Bike', amountPaise: rs(6000), dir: 'out', date: '2027-01-31' })]);
    db.setGoalClosed(id, '2027-01-10');
    expect(goalItems()).toEqual([]);
    expect(db.listGoals().find((g) => g.id === id)!.closedAt).toBe('2027-01-10');
  });
});

describe('splitting a bill with friends', () => {
  const dinner = (db: Db, over: Partial<Parameters<Db['addFriendSplit']>[0]> = {}) =>
    db.addFriendSplit({
      totalPaise: rs(2000), mePaise: rs(500), categoryId: catId(db, 'expense', 'Food'), accountId: accId(db, 'Bank'), date: '2027-01-05', note: 'Dinner', tag: '',
      friends: [{ person: 'Ravi', phone: '', amountPaise: rs(750) }, { person: 'Priya', phone: '98765 43210', amountPaise: rs(750) }],
      ...over,
    });

  it('saves your share as spending and theirs as money owed, from the same account', async () => {
    const db = await freshDb();
    const id = dinner(db);
    expect(typeof id).toBe('number');
    expect(db.listTransactions().map((t) => [t.amountPaise, t.categoryName, t.note])).toEqual([[rs(500), 'Food', 'Dinner']]);
    const lent = db.listLent();
    expect(lent.map((l) => [l.person, l.amountPaise, l.note, l.splitId]).sort()).toEqual([['Priya', rs(750), 'Share of Dinner', id], ['Ravi', rs(750), 'Share of Dinner', id]]);
    expect(db.listAccountBalances().find((a) => a.name === 'Bank')!.balancePaise).toBe(-rs(2000)); // the whole bill left the account
    const info = db.splitInfo(id as number)!;
    expect([info.title, info.totalPaise, info.mePaise, info.friends.map((f) => f.person)]).toEqual(['Dinner', rs(2000), rs(500), ['Ravi', 'Priya']]);
  });

  it('adds no entry when you paid only for them', async () => {
    const db = await freshDb();
    dinner(db, { mePaise: 0, friends: [{ person: 'Ravi', phone: '', amountPaise: rs(2000) }] });
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.listLent()[0].amountPaise).toBe(rs(2000));
  });

  it('refuses shares that do not add up, a repeated friend, or no friends, and saves nothing', async () => {
    const db = await freshDb();
    expect(dinner(db, { mePaise: rs(400) })).toMatch(/add up/);
    expect(dinner(db, { friends: [{ person: 'Ravi', phone: '', amountPaise: rs(750) }, { person: 'ravi', phone: '', amountPaise: rs(750) }] })).toMatch(/twice/);
    expect(dinner(db, { friends: [] })).toMatch(/at least one/);
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.listLent()).toHaveLength(0);
  });

  it('deleting your share entry keeps what the friends owe', async () => {
    const db = await freshDb();
    const id = dinner(db) as number;
    db.deleteTransaction(db.listTransactions()[0].id);
    expect(db.listLent()).toHaveLength(2);
    expect(db.splitInfo(id)!.mePaise).toBe(0);
  });

  it('a backup keeps the split', async () => {
    const a = await freshDb();
    const id = dinner(a) as number;
    const b = await emptyDb();
    expect(b.importAll(a.exportAll())).toBeNull();
    expect(b.splitInfo(id)!.friends).toHaveLength(2);
  });
});

describe('quick add from a bank SMS', () => {
  it('guesses the category used before for the same merchant, else the hint, else nothing', async () => {
    const db = await freshDb();
    expect(db.smsCategoryGuess('Swiggy', 'expense', 'Food')).toBe(catId(db, 'expense', 'Food'));
    db.addTransaction({ kind: 'expense', amountPaise: rs(300), categoryId: catId(db, 'expense', 'Entertainment'), accountId: accId(db, 'Bank'), date: '2026-12-01', note: 'Swiggy' });
    expect(db.smsCategoryGuess('swiggy', 'expense', 'Food')).toBe(catId(db, 'expense', 'Entertainment')); // what you picked last time wins
    expect(db.smsCategoryGuess('Ravi', 'expense', null)).toBeNull();
    expect(db.smsCategoryGuess('Acme', 'income', 'Salary')).toBe(catId(db, 'income', 'Salary'));
  });

  it('notices an entry that may already be the same one', async () => {
    const db = await freshDb();
    db.addTransaction({ kind: 'expense', amountPaise: rs(450), categoryId: catId(db, 'expense', 'Food'), accountId: accId(db, 'Bank'), date: '2026-12-25', note: '' });
    expect(db.hasSimilarEntry('expense', rs(450), '2026-12-25')).toBe(true);
    expect(db.hasSimilarEntry('expense', rs(450), '2026-12-24')).toBe(false);
    expect(db.hasSimilarEntry('income', rs(450), '2026-12-25')).toBe(false);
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

describe('sub-categories', () => {
  const setup = async () => {
    const db = await freshDb();
    const ent = catId(db, 'expense', 'Entertainment');
    expect(db.addCategory('Movies', 'expense', ent)).toBeNull();
    expect(db.addCategory('Amusement park', 'expense', ent)).toBeNull();
    const subs = db.getCategories('expense').filter((c) => c.parentId === ent);
    return { db, ent, movies: subs[0].id, park: subs[1].id, bank: accId(db, 'Bank') };
  };

  it('lists sub-categories right after their main category', async () => {
    const { db, ent } = await setup();
    const names = db.getCategories('expense').map((c) => c.name);
    const at = names.indexOf('Entertainment');
    expect(names.slice(at, at + 3)).toEqual(['Entertainment', 'Movies', 'Amusement park']);
    expect(db.categorySubCount(ent)).toBe(2);
  });

  it('allows the same name under different main categories, but not twice under one', async () => {
    const { db, ent } = await setup();
    expect(db.addCategory('Movies', 'expense', ent)).toMatch(/already exists/);
    expect(db.addCategory('Movies', 'expense', catId(db, 'expense', 'Shopping'))).toBeNull();
    expect(db.addCategory('Movies', 'expense')).toBeNull(); // a main category with the same name
    expect(db.addCategory('Movies', 'expense')).toMatch(/already exists/);
  });

  it('keeps to two levels and to the same kind', async () => {
    const { db, movies } = await setup();
    expect(db.addCategory('IMAX', 'expense', movies)).toMatch(/cannot have its own/);
    expect(db.addCategory('Tickets', 'income', catId(db, 'expense', 'Entertainment'))).toMatch(/no longer exists/);
  });

  it('shows entries as "Main › Sub" and counts them towards the main category', async () => {
    const { db, ent, movies, park, bank } = await setup();
    db.addTransaction({ kind: 'expense', amountPaise: rs(500), categoryId: movies, accountId: bank, date: '2027-01-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(1500), categoryId: park, accountId: bank, date: '2027-01-06', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(200), categoryId: ent, accountId: bank, date: '2027-01-07', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(1000), categoryId: catId(db, 'expense', 'Household'), accountId: bank, date: '2027-01-07', note: '' });

    expect(db.listTransactions('2027-01').find((t) => t.categoryId === movies)!.categoryName).toBe('Entertainment \u203a Movies');
    expect(db.expenseByCategory('2027-01')).toEqual([
      { name: 'Entertainment', paise: rs(2200) },
      { name: 'Household', paise: rs(1000) },
    ]);
    expect(db.byCategoryRange('expense', '2027-01-01', '2027-01-31')[0]).toMatchObject({ categoryId: ent, paise: rs(2200), count: 3 });
    expect(db.bySubCategoryRange(ent, '2027-01-01', '2027-01-31')).toEqual([
      { categoryId: park, name: 'Amusement park', paise: rs(1500), count: 1, general: false },
      { categoryId: movies, name: 'Movies', paise: rs(500), count: 1, general: false },
      { categoryId: ent, name: 'Entertainment', paise: rs(200), count: 1, general: true },
    ]);
    // a main category's report includes its subs; a sub's report only itself
    expect(db.transactionsBetween('2027-01-01', '2027-01-31', ent)).toHaveLength(3);
    expect(db.transactionsBetween('2027-01-01', '2027-01-31', movies)).toHaveLength(1);
    expect(db.monthTotalsBetween('2027-01', '2027-01', ent)[0].expensePaise).toBe(rs(2200));

    // budgets are set on main categories and include their subs
    db.setBudget(ent, rs(3000));
    const rows = db.budgetRows('2027-01');
    expect(rows.some((r) => r.categoryId === movies)).toBe(false);
    expect(rows.find((r) => r.categoryId === ent)).toMatchObject({ limitPaise: rs(3000), spentPaise: rs(2200) });
  });

  it('counts debt and savings sub-categories in those reports', async () => {
    const db = await freshDb();
    const bank = accId(db, 'Bank');
    db.addCategory('Credit card', 'expense', catId(db, 'expense', 'EMI / Debt'));
    db.addCategory('Gold', 'expense', catId(db, 'expense', 'Savings'));
    const card = db.getCategories('expense').find((c) => c.name === 'Credit card')!.id;
    const gold = db.getCategories('expense').find((c) => c.name === 'Gold')!.id;
    db.addTransaction({ kind: 'expense', amountPaise: rs(4000), categoryId: card, accountId: bank, date: '2027-01-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(2500), categoryId: gold, accountId: bank, date: '2027-01-05', note: '' });
    expect(db.debtReport('2027-01-01', '2027-01-31').otherPaise).toBe(rs(4000));
    expect(db.savingsReport('2027-01-01', '2027-01-31').putAsidePaise).toBe(rs(2500));
  });

  it('moves a category under another one and back, keeping its entries', async () => {
    const { db, ent, movies, bank } = await setup();
    const food = catId(db, 'expense', 'Food');
    db.addCategory('Groceries', 'expense');
    const groceries = catId(db, 'expense', 'Groceries');
    db.setBudget(groceries, rs(5000));
    db.addTransaction({ kind: 'expense', amountPaise: rs(800), categoryId: groceries, accountId: bank, date: '2027-01-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(200), categoryId: food, accountId: bank, date: '2027-01-06', note: '' });

    expect(db.hasBudget(groceries)).toBe(true);
    expect(db.moveCategory(groceries, food)).toBeNull();
    expect(db.getCategories('expense').find((c) => c.id === groceries)!.parentId).toBe(food);
    expect(db.hasBudget(groceries)).toBe(false); // budgets live on main categories only
    expect(db.listTransactions('2027-01').find((t) => t.categoryId === groceries)!.categoryName).toBe('Food \u203a Groceries');
    expect(db.expenseByCategory('2027-01').find((c) => c.name === 'Food')!.paise).toBe(rs(1000));

    // a sub-category can move to another main category, or become a main category again
    expect(db.moveCategory(movies, food)).toBeNull();
    expect(db.categorySubCount(ent)).toBe(1);
    expect(db.moveCategory(movies, null)).toBeNull();
    expect(db.getCategories('expense').find((c) => c.id === movies)!.parentId).toBeNull();
  });

  it('refuses moves that would break the two levels or clash with a name', async () => {
    const { db, ent, movies } = await setup();
    const food = catId(db, 'expense', 'Food');
    expect(db.moveCategory(ent, food)).toMatch(/has its own sub-categories/);
    expect(db.moveCategory(food, movies)).toMatch(/Pick a main category/);
    expect(db.moveCategory(food, food)).toMatch(/under itself/);
    expect(db.moveCategory(food, catId(db, 'income', 'Salary'))).toMatch(/no longer exists/);
    db.addCategory('Movies', 'expense'); // a main category also called Movies
    expect(db.moveCategory(movies, null)).toMatch(/already exists/);
    expect(db.getCategories('expense').find((c) => c.id === movies)!.parentId).toBe(ent); // nothing changed
  });

  it('survives a backup and restore', async () => {
    const { db, ent } = await setup();
    const json = db.exportAll();
    db.deleteAllData();
    expect(db.importAll(json)).toBeNull();
    expect(db.getCategories('expense').filter((c) => c.parentId === ent).map((c) => c.name)).toEqual(['Movies', 'Amusement park']);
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

describe('reports over a date range', () => {
  const add = (db: Db, kind: 'income' | 'expense', cat: string, rupeesAmt: number, date: string) =>
    db.addTransaction({ kind, amountPaise: rs(rupeesAmt), categoryId: catId(db, kind, cat), accountId: accId(db, 'Bank'), date, note: '' });

  it('sums income and spending, by category and by month, inside the range only', async () => {
    const db = await emptyDb();
    add(db, 'income', 'Salary', 90000, '2026-10-01');
    add(db, 'income', 'Salary', 90000, '2026-12-01');
    add(db, 'expense', 'Food', 3000, '2026-10-15');
    add(db, 'expense', 'Food', 2000, '2026-12-31');
    add(db, 'expense', 'Rent', 18000, '2026-12-02');
    add(db, 'expense', 'Rent', 18000, '2027-01-02'); // outside

    expect(db.rangeSummary('2026-10-01', '2026-12-31')).toEqual({ incomePaise: rs(180000), expensePaise: rs(23000), count: 5 });
    const cats = db.byCategoryRange('expense', '2026-10-01', '2026-12-31');
    expect(cats.map((c) => [c.name, c.paise, c.count])).toEqual([['Rent', rs(18000), 1], ['Food', rs(5000), 2]]);
    expect(db.monthTotalsBetween('2026-10', '2026-12')).toEqual([
      { month: '2026-10', incomePaise: rs(90000), expensePaise: rs(3000) },
      { month: '2026-11', incomePaise: 0, expensePaise: 0 },
      { month: '2026-12', incomePaise: rs(90000), expensePaise: rs(20000) },
    ]);
    const food = catId(db, 'expense', 'Food');
    expect(db.monthTotalsBetween('2026-11', '2027-01', food).map((m) => m.expensePaise)).toEqual([0, rs(2000), 0]);
    expect(db.transactionsBetween('2026-10-01', '2026-12-31', food).map((t) => t.date)).toEqual(['2026-12-31', '2026-10-15']);
  });

  it('debt report counts ticked payments by debt, hand-typed EMI entries, and plan progress', async () => {
    const db = await emptyDb();
    db.addDebt({ name: 'Fibe', principalPaise: rs(30000), note: '', ratePct: 0, interestStart: null });
    const fibe = debtId(db, 'Fibe');
    db.addPayment(fibe, '2026-11', rs(10000));
    db.addPayment(fibe, '2026-12', rs(10000));
    db.addPayment(fibe, '2027-01', rs(10000));
    const [nov, dec] = db.listDebtPayments(fibe);
    db.setPaymentPaid(nov.id, true, '2026-11-05');
    db.setPaymentPaid(dec.id, true, '2026-12-05');
    add(db, 'expense', 'EMI / Debt', 1500, '2026-12-10'); // typed in by hand, no debt linked

    const r = db.debtReport('2026-12-01', '2026-12-31');
    expect(r.paidPaise).toBe(rs(11500));
    expect(r.byDebt).toEqual([{ name: 'Fibe', paise: rs(10000), count: 1 }]);
    expect(r.otherPaise).toBe(rs(1500));
    expect(r.plannedPaise).toBe(rs(10000));
    expect(r.plannedPaidPaise).toBe(rs(10000));
    expect(r.stillToPayPaise).toBe(rs(10000));

    const q = db.debtReport('2026-11-01', '2027-01-31');
    expect(q.paidPaise).toBe(rs(21500));
    expect(q.plannedPaise).toBe(rs(30000));
    expect(q.unpaid).toEqual([{ name: 'Fibe', month: '2027-01', amountPaise: rs(10000) }]);
  });

  it('savings report leaves goal transfers out of earning and spending', async () => {
    const db = await emptyDb();
    db.addGoal('Emergency', rs(100000));
    const goal = db.listGoals()[0].id;
    add(db, 'income', 'Salary', 50000, '2026-12-01');
    add(db, 'expense', 'Food', 20000, '2026-12-03');
    expect(db.moveGoalMoney(goal, rs(10000), '2026-12-05')).toBeNull(); // records a 'Savings' expense
    expect(db.moveGoalMoney(goal, -rs(2000), '2026-12-20')).toBeNull(); // records 'Other income'
    add(db, 'expense', 'Savings', 3000, '2026-12-25'); // e.g. a SIP typed in by hand

    const s = db.savingsReport('2026-12-01', '2026-12-31');
    expect(s.earnedPaise).toBe(rs(50000));
    expect(s.spentPaise).toBe(rs(20000));
    expect(s.keptPaise).toBe(rs(30000));
    expect(s.goalInPaise).toBe(rs(10000));
    expect(s.goalOutPaise).toBe(rs(2000));
    expect(s.putAsidePaise).toBe(rs(11000)); // 10,000 + 3,000 saved, 2,000 taken back
    expect(s.byGoal).toEqual([{ name: 'Emergency', inPaise: rs(10000), outPaise: rs(2000), savedPaise: rs(8000), targetPaise: rs(100000) }]);
  });
});

describe('debt types, monthly EMIs and credit cards', () => {
  it('lists every month in a range, across years', async () => {
    const db = await emptyDb();
    expect(db.monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(db.monthRange('2026-05', '2026-05')).toEqual(['2026-05']);
    expect(db.monthRange('2026-05', '2026-04')).toEqual([]);
  });

  it('works out the EMI on a reducing balance, rounded up to a rupee', async () => {
    const db = await emptyDb();
    expect(db.emiFor(rs(100000), 12, 12)).toBe(rs(8885)); // 8884.88
    expect(db.emiFor(rs(12000), 0, 12)).toBe(rs(1000));
    expect(db.emiFor(rs(10000), 0, 3)).toBe(rs(3334));
    expect(db.emiFor(rs(10000), 10, 0)).toBe(0);
  });

  it('adds one payment a month from the first to the last month and skips months already planned', async () => {
    const db = await emptyDb();
    db.addDebt({ name: 'Bike', principalPaise: rs(60000), note: '', ratePct: 0, interestStart: null, type: 'vehicle', dueDay: 5 });
    const bike = debtId(db, 'Bike');
    db.addPayment(bike, '2027-01', rs(7000));
    expect(db.addPaymentSchedule(bike, '2026-11', '2027-04', rs(5000))).toEqual({ added: 5, skipped: 1 });
    const pays = db.listDebtPayments(bike);
    expect(pays.map((p) => p.month)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
    expect(pays.find((p) => p.month === '2027-01')!.amountPaise).toBe(rs(7000));
    const d = db.listDebts()[0];
    expect([d.type, d.dueDay, d.logExpense, d.plannedPaise, d.nextMonth, d.nextPaise]).toEqual(['vehicle', 5, true, rs(32000), '2026-11', rs(5000)]);
  });

  it('stores the type, due day and expense choice, and changes them on edit', async () => {
    const db = await emptyDb();
    db.addDebt({ name: 'Old', principalPaise: rs(1000), note: '', ratePct: 0, interestStart: null });
    let d = db.listDebts()[0];
    expect([d.type, d.dueDay, d.logExpense]).toEqual(['other', null, true]); // defaults
    db.updateDebt(d.id, { name: 'Old', principalPaise: rs(1000), note: '', ratePct: 0, interestStart: null, type: 'hand', dueDay: 40, logExpense: false });
    d = db.listDebts()[0];
    expect([d.type, d.dueDay, d.logExpense]).toEqual(['hand', null, false]); // a day past 31 is dropped
    expect(db.debtIdByName('Old')).toBe(d.id);
    expect(db.debtIdByName('Nope')).toBeNull();
  });

  it('a credit card bill marked paid adds no expense when the card is set not to', async () => {
    const db = await emptyDb();
    db.addDebt({ name: 'My card', principalPaise: rs(100000), note: '', ratePct: 0, interestStart: null, type: 'card', dueDay: 18, logExpense: false });
    const card = debtId(db, 'My card');
    db.addPayment(card, '2026-12', rs(15400));
    const [bill] = db.listDebtPayments(card);
    const before = db.listTransactions().length;
    db.setPaymentPaid(bill.id, true, '2026-12-18');
    expect(db.listDebtPayments(card)[0].paid).toBe(true);
    expect(db.listTransactions()).toHaveLength(before);
    db.setPaymentPaid(bill.id, false, '2026-12-18');
    expect(db.listDebtPayments(card)[0].paid).toBe(false);
    expect(db.listDebts()[0].paidPaise).toBe(0);
  });
});

describe('bills and subscriptions', () => {
  const base = { kind: 'subscription' as const, variable: false, freq: 'monthly', categoryId: null, accountId: null, remindDays: 2, note: '' };

  it('pays a bill: adds an expense under Bills, keeps history and moves the due date on', async () => {
    const db = await emptyDb();
    const id = db.addBill({ ...base, name: 'Netflix', amountPaise: rs(199), nextDue: '2027-01-31' }) as number;
    const pid = db.payBill(id, rs(199), '2027-01-30', null);
    expect(typeof pid).toBe('number');
    const b = db.listBills()[0];
    expect([b.nextDue, b.lastPaidOn]).toEqual(['2027-02-28', '2027-01-30']);
    const t = db.listTransactions()[0];
    expect([t.categoryName, t.amountPaise, t.date, t.note, t.accountName]).toEqual(['Bills', rs(199), '2027-01-30', 'Bill: Netflix', 'Bank']);
    db.payBill(id, rs(199), '2027-02-27', accId(db, 'Cash'));
    expect(db.listBills()[0].nextDue).toBe('2027-03-31'); // back on the 31st
    expect(db.listTransactions()[0].accountName).toBe('Cash');
    expect(db.listBillPayments(id).map((p) => p.dueDate)).toEqual(['2027-02-28', '2027-01-31']);
  });

  it('uses the chosen category, remembers the last amount of a variable bill, and can pay without an entry', async () => {
    const db = await emptyDb();
    const food = catId(db, 'expense', 'Food');
    const id = db.addBill({ ...base, kind: 'bill', name: 'EB', amountPaise: rs(900), variable: true, freq: 'bimonthly', nextDue: '2027-01-10', categoryId: food }) as number;
    db.payBill(id, rs(1240), '2027-01-09', null);
    let b = db.listBills()[0];
    expect([b.amountPaise, b.nextDue]).toEqual([rs(1240), '2027-03-10']);
    expect(db.listTransactions()[0].categoryName).toBe('Food');
    db.payBill(id, rs(1100), '2027-03-10', null, false);
    b = db.listBills()[0];
    expect(db.listTransactions()).toHaveLength(1);
    expect(db.listBillPayments(id)[0].txnId).toBeNull();
    expect(b.nextDue).toBe('2027-05-10');
  });

  it('skips and undoes, putting the due date back and removing the entry', async () => {
    const db = await emptyDb();
    const id = db.addBill({ ...base, name: 'Gym', amountPaise: rs(1500), nextDue: '2027-01-05' }) as number;
    db.skipBill(id);
    expect(db.listBills()[0].nextDue).toBe('2027-02-05');
    expect(db.listBillPayments(id)[0].skipped).toBe(true);
    const pid = db.payBill(id, rs(1500), '2027-02-05', null) as number;
    expect(db.listTransactions()).toHaveLength(1);
    db.undoBillPayment(pid);
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.listBills()[0].nextDue).toBe('2027-02-05');
  });

  it('refuses bad input, lists bills due by a date, and blocks deleting a category or account a bill uses', async () => {
    const db = await emptyDb();
    expect(db.addBill({ ...base, name: ' ', amountPaise: rs(1), nextDue: '2027-01-01' })).toBe('Enter a name.');
    expect(db.addBill({ ...base, name: 'X', amountPaise: 0, nextDue: '2027-01-01' })).toBe('Enter the amount.');
    expect(db.payBill(1, 0, '2027-01-01', null)).toBe('Enter the amount paid.');
    const ent = catId(db, 'expense', 'Entertainment');
    db.addBill({ ...base, name: 'Soon', amountPaise: rs(100), nextDue: '2027-01-03', categoryId: ent, accountId: accId(db, 'Cash') });
    const later = db.addBill({ ...base, name: 'Later', amountPaise: rs(100), nextDue: '2027-02-01' }) as number;
    const paused = db.addBill({ ...base, name: 'Paused', amountPaise: rs(100), nextDue: '2027-01-01' }) as number;
    db.setBillActive(paused, false);
    expect(db.billsDueBy('2027-01-07').map((b) => b.name)).toEqual(['Soon']);
    expect(db.categoryUseCount(ent)).toBe(1);
    expect(db.accountUseCount(accId(db, 'Cash'))).toBe(1);
    db.deleteBill(later);
    expect(db.listBills().map((b) => b.name)).toEqual(['Soon', 'Paused']);
  });

  it('deleting the expense entry keeps the bill paid; delete and undo bring the bill back; backups include bills', async () => {
    const db = await emptyDb();
    const id = db.addBill({ ...base, name: 'Spotify', amountPaise: rs(119), nextDue: '2027-01-15' }) as number;
    db.payBill(id, rs(119), '2027-01-15', null);
    db.deleteTransaction(db.listTransactions()[0].id);
    expect(db.listBillPayments(id)[0].txnId).toBeNull();
    expect(db.listBills()[0].nextDue).toBe('2027-02-15');

    const snap = db.takeSnapshot('bill', id);
    db.deleteBill(id);
    expect(db.listBills()).toHaveLength(0);
    db.restoreSnapshot(snap);
    expect(db.listBillPayments(id)).toHaveLength(1);

    const json = db.exportAll();
    db.deleteBill(id);
    expect(db.importAll(json)).toBeNull();
    expect(db.listBills().map((b) => b.name)).toEqual(['Spotify']);
    // an older backup without the bills tables still restores
    const old = JSON.parse(json);
    delete old.tables.bills;
    delete old.tables.bill_payments;
    expect(db.importAll(JSON.stringify(old))).toBeNull();
    expect(db.listBills()).toHaveLength(0);
  });
});

describe('forecast data', () => {
  const add = (db: Db, kind: 'income' | 'expense', cat: string, rupeesAmt: number, date: string) =>
    db.addTransaction({ kind, amountPaise: rs(rupeesAmt), categoryId: catId(db, kind, cat), accountId: accId(db, 'Bank'), date, note: '' });

  it('collects recurring items still to come, unpaid EMIs, bills due this month and budgets', async () => {
    const db = await emptyDb();
    const today = '2026-12-10';
    const rent = catId(db, 'expense', 'Rent');
    db.addRecurring({ kind: 'expense', amountPaise: rs(8000), categoryId: rent, accountId: accId(db, 'Bank'), day: 25, note: 'House rent' });
    db.addDebt({ name: 'Bike', principalPaise: rs(60000), note: '', ratePct: 0, interestStart: null, dueDay: 5 });
    db.addPayment(debtId(db, 'Bike'), '2026-12', rs(4000));
    db.addPayment(debtId(db, 'Bike'), '2027-01', rs(4000)); // next month: not counted
    db.addBill({ name: 'Milk', kind: 'bill', amountPaise: rs(300), variable: false, freq: 'weekly', nextDue: '2026-12-14', categoryId: null, accountId: null, remindDays: -1, note: '' });
    db.setBudget(catId(db, 'expense', 'Food'), rs(5000));
    const f = db.forecastInput(today);
    expect([f.monthEnd, f.basis]).toEqual(['2026-12-31', 'month']);
    const rows = f.items.map((i) => [i.label, i.date, i.source]).sort();
    expect(rows).toEqual([
      ['Bike', '2026-12-05', 'debt'],
      ['House rent', '2026-12-25', 'recurring'],
      ['Milk', '2026-12-14', 'bill'], ['Milk', '2026-12-21', 'bill'], ['Milk', '2026-12-28', 'bill'],
    ]);
    expect(f.items.find((i) => i.label === 'House rent')!.mainCategoryId).toBe(rent);
    expect(f.items.find((i) => i.label === 'Milk')!.mainCategoryId).toBe(catId(db, 'expense', 'Bills'));
    expect(f.budgets).toEqual([{ mainCategoryId: catId(db, 'expense', 'Food'), name: 'Food', limitPaise: rs(5000), spentPaise: 0 }]);
  });

  it('starts from account balances once an opening balance is set', async () => {
    const db = await emptyDb();
    add(db, 'income', 'Salary', 30000, '2026-12-01');
    add(db, 'expense', 'Food', 2000, '2026-12-02');
    expect(db.forecastInput('2026-12-10').startPaise).toBe(rs(28000));
    db.setOpeningBalance(accId(db, 'Cash'), rs(1500));
    const f = db.forecastInput('2026-12-10');
    expect([f.basis, f.startPaise]).toEqual(['accounts', rs(29500)]);
  });
});

describe('lent money', () => {
  const base = { phone: '', dueDate: null, accountId: null, note: '' };

  it('tracks what is owed through part repayments, and refuses paying back more than is owed', async () => {
    const db = await emptyDb();
    const id = db.addLent({ ...base, person: 'Ravi', amountPaise: rs(5000), date: '2026-12-03', dueDate: '2026-12-20' }) as number;
    expect(db.addRepayment(id, rs(2000), '2026-12-10', null)).toEqual(expect.any(Number));
    let l = db.listLent()[0];
    expect([l.repaidPaise, l.outstandingPaise, l.lastRepaid]).toEqual([rs(2000), rs(3000), '2026-12-10']);
    expect(db.addRepayment(id, rs(3500), '2026-12-12', null)).toBe('Only 3,000 is still owed.');
    db.addRepayment(id, rs(3000), '2026-12-15', null);
    l = db.listLent()[0];
    expect(l.outstandingPaise).toBe(0);
    expect(db.listRepayments(id).map((r) => r.amountPaise)).toEqual([rs(3000), rs(2000)]);
    expect(db.updateLent(id, { ...base, person: 'Ravi', amountPaise: rs(4000), date: '2026-12-03' })).toBe('More than that has already been paid back (5,000).');
  });

  it('checks the input', async () => {
    const db = await emptyDb();
    expect(db.addLent({ ...base, person: ' ', amountPaise: rs(1), date: '2026-12-01' })).toBe('Enter who you lent it to.');
    expect(db.addLent({ ...base, person: 'A', amountPaise: 0, date: '2026-12-01' })).toBe('Enter the amount.');
    expect(db.addLent({ ...base, person: 'A', amountPaise: rs(1), date: '2026-12-10', dueDate: '2026-12-01' })).toBe('The date it is due back is before the date you lent it.');
  });

  it('moves account balances without touching entries, and blocks deleting a linked account', async () => {
    const db = await emptyDb();
    const cash = accId(db, 'Cash');
    db.setOpeningBalance(cash, rs(10000));
    const id = db.addLent({ ...base, person: 'Anu', amountPaise: rs(4000), date: '2026-12-01', accountId: cash }) as number;
    const bal = () => db.listAccountBalances().find((a) => a.id === cash)!.balancePaise;
    expect(bal()).toBe(rs(6000));
    db.addRepayment(id, rs(1500), '2026-12-05', cash);
    expect(bal()).toBe(rs(7500));
    expect(db.listTransactions()).toHaveLength(0);
    expect(db.accountUseCount(cash)).toBe(2);
  });

  it('remembers people and their phone numbers, deletes with undo, and is in backups', async () => {
    const db = await emptyDb();
    db.addLent({ ...base, person: 'Ravi', phone: '98765 43210', amountPaise: rs(100), date: '2026-12-01' });
    const id = db.addLent({ ...base, person: 'Ravi', amountPaise: rs(200), date: '2026-12-02' }) as number;
    db.addLent({ ...base, person: 'Anu', amountPaise: rs(300), date: '2026-12-03' });
    expect(db.lentPeople()).toEqual([{ person: 'Anu', phone: '' }, { person: 'Ravi', phone: '98765 43210' }]);
    db.addRepayment(id, rs(50), '2026-12-04', null);
    const snap = db.takeSnapshot('lent', id);
    db.deleteLent(id);
    expect(db.listLent()).toHaveLength(2);
    db.restoreSnapshot(snap);
    expect(db.listRepayments(id)).toHaveLength(1);
    const json = db.exportAll();
    db.deleteLent(id);
    expect(db.importAll(json)).toBeNull();
    expect(db.listLent()).toHaveLength(3);
  });

  it('counts money due back this month as income in the forecast', async () => {
    const db = await emptyDb();
    const id = db.addLent({ ...base, person: 'Ravi', amountPaise: rs(5000), date: '2026-12-01', dueDate: '2026-12-20' }) as number;
    db.addRepayment(id, rs(1000), '2026-12-05', null);
    db.addLent({ ...base, person: 'Later', amountPaise: rs(900), date: '2026-12-01', dueDate: '2027-01-05' });
    db.addLent({ ...base, person: 'Late', amountPaise: rs(700), date: '2026-11-01', dueDate: '2026-12-02' }); // overdue: not relied on
    const lent = db.forecastInput('2026-12-10').items.filter((i) => i.source === 'lent');
    expect(lent).toEqual([{ date: '2026-12-20', label: 'Ravi (lent)', amountPaise: rs(4000), dir: 'in', source: 'lent', mainCategoryId: null }]);
  });
});

describe('month facts for the summary', () => {
  const add = (db: Db, kind: 'income' | 'expense', cat: string, rupeesAmt: number, date: string, note = '') =>
    db.addTransaction({ kind, amountPaise: rs(rupeesAmt), categoryId: catId(db, kind, cat), accountId: accId(db, 'Bank'), date, note });

  it('totals the month, counts spending days and finds the biggest expense', async () => {
    const db = await emptyDb();
    add(db, 'income', 'Salary', 40000, '2026-11-01');
    add(db, 'expense', 'Food', 300, '2026-11-02');
    add(db, 'expense', 'Food', 200, '2026-11-02');
    add(db, 'expense', 'Rent', 9000, '2026-11-05', 'November rent');
    add(db, 'expense', 'Food', 999, '2026-12-01'); // another month
    const f = db.monthFacts('2026-11');
    expect([f.incomePaise, f.expensePaise, f.entryCount, f.spendDays]).toEqual([rs(40000), rs(9500), 4, 2]);
    expect(f.biggest).toEqual({ name: 'Rent', note: 'November rent', paise: rs(9000), date: '2026-11-05' });
    expect(f.cats.map((c) => c.name)).toEqual(['Rent', 'Food']);
    expect(db.hasEntriesIn('2026-11')).toBe(true);
    expect(db.hasEntriesIn('2026-10')).toBe(false);
  });
  it('totals a year, month by month, with goal savings', async () => {
    const db = await emptyDb();
    add(db, 'income', 'Salary', 40000, '2026-02-01');
    add(db, 'expense', 'Rent', 9000, '2026-02-05');
    add(db, 'expense', 'Food', 500, '2026-11-02');
    add(db, 'expense', 'Food', 700, '2025-12-31'); // last year
    db.addGoal('Bike', 0);
    db.moveGoalMoney(db.goalIdByName('Bike')!, rs(1000), '2026-06-01');
    const f = db.yearFacts('2026');
    expect([f.incomePaise, f.expensePaise, f.entryCount, f.goalSavedPaise]).toEqual([rs(40000), rs(10500), 4, rs(1000)]); // the goal money is a Savings entry
    expect(f.months).toHaveLength(12);
    expect(f.months[1]).toEqual({ month: '2026-02', incomePaise: rs(40000), expensePaise: rs(9000) });
    expect(f.cats[0]).toEqual({ name: 'Rent', paise: rs(9000) });
    expect(f.biggest?.name).toBe('Rent');
    expect([db.hasEntriesInYear('2026'), db.hasEntriesInYear('2024')]).toEqual([true, false]);
  });
});

describe('spending alert data', () => {
  it('budget facts follow sub-categories to their main category, and expense amounts by date', async () => {
    const db = await freshDb();
    const food = catId(db, 'expense', 'Food');
    db.addCategory('Snacks', 'expense', food);
    const sub = db.getCategories('expense').find((c) => c.name === 'Snacks')!.id;
    const bank = accId(db, 'Bank');
    db.setBudget(food, rs(5000));
    db.addTransaction({ kind: 'expense', amountPaise: rs(300), categoryId: sub, accountId: bank, date: '2027-03-05', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(200), categoryId: food, accountId: bank, date: '2027-03-06', note: '' });
    db.addTransaction({ kind: 'expense', amountPaise: rs(900), categoryId: food, accountId: bank, date: '2027-01-02', note: '' });
    expect(db.mainCategoryOf(sub)).toBe(food);
    const facts = db.budgetFacts([sub], '2027-03');
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ categoryId: food, name: 'Food', limitPaise: rs(5000), spentPaise: rs(500) });
    expect(db.expenseAmountsIn(food, '2027-02-01', '2027-03-31').sort()).toEqual([rs(200), rs(300)]);
    expect(db.categoryName(food)).toBe('Food');
  });
});

describe('statement import', () => {
  it('adds all entries at once and undo removes exactly those', async () => {
    const db = await freshDb();
    const food = catId(db, 'expense', 'Food');
    const salary = catId(db, 'income', 'Salary');
    const bank = accId(db, 'Bank');
    db.addTransaction({ kind: 'expense', amountPaise: rs(99), categoryId: food, accountId: bank, date: '2027-02-01', note: 'kept' });
    const before = JSON.parse(db.exportAll()).tables.transactions.length;
    const ids = db.addImportedEntries([
      { kind: 'expense', amountPaise: rs(450), categoryId: food, accountId: bank, date: '2027-02-03', note: 'Swiggy' },
      { kind: 'income', amountPaise: rs(52000), categoryId: salary, accountId: bank, date: '2027-02-01', note: 'Acme' },
    ]);
    expect(ids).toHaveLength(2);
    expect(db.hasSimilarEntry('expense', rs(450), '2027-02-03')).toBe(true);
    expect(JSON.parse(db.exportAll()).tables.transactions.length).toBe(before + 2);
    db.deleteImportedEntries(ids);
    const left = JSON.parse(db.exportAll()).tables.transactions;
    expect(left.length).toBe(before);
    expect(left.some((t: { note: string }) => t.note === 'kept')).toBe(true);
  });
});

describe('receipt photos', () => {
  it('stores the photo address, marks the entry in lists, survives undo and is in the backup', async () => {
    const db = await freshDb();
    const food = catId(db, 'expense', 'Food');
    const bank = accId(db, 'Bank');
    const id = db.addTransaction({ kind: 'expense', amountPaise: rs(450), categoryId: food, accountId: bank, date: '2027-02-03', note: 'Swiggy' });
    expect(db.getReceipt(id)).toBeNull();
    db.setReceipt(id, 'file:///r/entry-1.jpg');
    expect(db.listTransactions('2027-02').find((t) => t.id === id)?.hasReceipt).toBe(1);
    expect(db.receiptsInUse()).toEqual(['file:///r/entry-1.jpg']);
    const snap = db.takeSnapshot('transaction', id);
    db.deleteTransaction(id);
    expect(db.receiptsInUse()).toEqual([]);
    db.restoreSnapshot(snap);
    expect(db.getReceipt(id)).toBe('file:///r/entry-1.jpg');
    expect(JSON.parse(db.exportAll()).tables.transactions.find((t: { id: number }) => t.id === id).receipt).toBe('file:///r/entry-1.jpg');
    db.setReceipt(id, null);
    expect(db.entriesWithReceipts().size).toBe(0);
  });
});
