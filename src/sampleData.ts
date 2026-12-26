// Sample data so every part of the app can be tried out on an empty phone: entries over six months,
// sub-categories, tags, budgets, recurring items, bills, debts, goals, money lent, a split bill and a transfer.
// Dates are worked out from today, so the sample always looks current.
import {
  addBill,
  addCategory,
  addDebt,
  addFriendSplit,
  addGoal,
  addLent,
  addPaymentSchedule,
  addRecurring,
  addRepayment,
  addTransaction,
  addTransfer,
  appIsEmpty,
  applyDueRecurring,
  clearAllEntries,
  debtIdByName,
  getAccounts,
  getCategories,
  getSetting,
  goalIdByName,
  listDebtPayments,
  moveGoalMoney,
  payBill,
  setBudget,
  setOpeningBalance,
  setPaymentPaid,
  setSetting,
  type Kind,
} from './db';
import { addMonths } from './period';
import { todayIso } from './format';
import { tr } from './i18n';

export const SAMPLE_KEY = 'sample_data';

export const hasSampleData = (): boolean => getSetting(SAMPLE_KEY) === '1';
export const canLoadSampleData = (): boolean => !hasSampleData() && appIsEmpty();

const rs = (rupees: number) => Math.round(rupees * 100);
const pad = (n: number) => String(n).padStart(2, '0');

// The same "random" amounts every time, so the sample is predictable.
function seeded(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/** Fills an empty app with sample data. Returns an error message, or null when done. */
export function loadSampleData(today = todayIso()): string | null {
  if (!appIsEmpty()) return tr('Sample data can only be added while the app is empty.');
  const month = today.slice(0, 7);
  const day = (ym: string, d: number) => {
    const [y, m] = ym.split('-').map(Number);
    return `${ym}-${pad(Math.min(d, new Date(y, m, 0).getDate()))}`;
  };
  const past = (iso: string) => iso <= today;
  const daysAgo = (n: number) => {
    const d = new Date(`${today}T12:00:00`);
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  addCategory('Groceries', 'expense', catId('expense', 'Food'));
  addCategory('Restaurants', 'expense', catId('expense', 'Food'));
  addCategory('Movies', 'expense', catId('expense', 'Entertainment'));
  addCategory('Fuel', 'expense', catId('expense', 'Transport'));

  const bank = accId('Bank');
  const cash = accId('Cash');
  setOpeningBalance(bank, rs(40000));
  setOpeningBalance(cash, rs(2000));

  const c = (kind: Kind, name: string) => catId(kind, name);
  const rand = seeded(7);
  const add = (kind: Kind, cat: number, rupees: number, date: string, note = '', account = bank, tag = '') => {
    if (past(date)) addTransaction({ kind, amountPaise: rs(rupees), categoryId: cat, accountId: account, date, note, tag });
  };

  // Six months of everyday entries. Salary and rent for this month come from the recurring items below.
  for (let k = 5; k >= 0; k--) {
    const ym = addMonths(month, -k);
    const isThis = k === 0;
    if (!isThis) {
      add('income', c('income', 'Salary'), 65000, day(ym, 1), 'Monthly salary');
      add('expense', c('expense', 'Rent'), 15000, day(ym, 5), 'House rent');
    }
    if (k % 2 === 1) add('income', c('income', 'Other income'), 4000 + Math.round(rand() * 6) * 500, day(ym, 18), 'Freelance work');
    for (const d of [3, 10, 17, 24]) add('expense', c('expense', 'Groceries'), 900 + Math.round(rand() * 14) * 100, day(ym, d), 'Weekly groceries', d === 17 ? cash : bank);
    for (const d of [7, 14, 21, 27]) add('expense', c('expense', 'Restaurants'), 250 + Math.round(rand() * 12) * 50, day(ym, d), ['Saravana Bhavan', 'Swiggy', 'Zomato', 'Tea and snacks'][d % 4]);
    add('expense', c('expense', 'Fuel'), 1500 + Math.round(rand() * 4) * 250, day(ym, 6), 'Petrol');
    add('expense', c('expense', 'Transport'), 300 + Math.round(rand() * 6) * 50, day(ym, 15), 'Auto and bus', cash);
    add('expense', c('expense', 'Bills'), 1200 + Math.round(rand() * 8) * 100, day(ym, 12), 'Electricity');
    add('expense', c('expense', 'Shopping'), 1000 + Math.round(rand() * 30) * 100, day(ym, 20), ['Clothes', 'Amazon order', 'Home items'][k % 3]);
    add('expense', c('expense', 'Movies'), 400 + Math.round(rand() * 4) * 100, day(ym, 22), 'Movie with family');
    add('expense', c('expense', 'Health'), 300 + Math.round(rand() * 10) * 100, day(ym, 9), 'Medicines', bank, 'Amma');
    if (k % 3 === 0) add('expense', c('expense', 'Education'), 6000, day(ym, 8), 'School fees', bank, 'School');
    add('expense', c('expense', 'Other'), 200 + Math.round(rand() * 6) * 100, day(ym, 25), 'Temple and gifts', cash);
  }
  add('expense', c('expense', 'Shopping'), 4500, daysAgo(40), 'Trip shopping', bank, 'Trip');
  add('expense', c('expense', 'Transport'), 3200, daysAgo(41), 'Train tickets', bank, 'Trip');

  // Recurring items start this month and add their entries straight away.
  addRecurring({ kind: 'income', amountPaise: rs(65000), categoryId: c('income', 'Salary'), accountId: bank, day: 1, note: 'Monthly salary' });
  addRecurring({ kind: 'expense', amountPaise: rs(15000), categoryId: c('expense', 'Rent'), accountId: bank, day: 5, note: 'House rent' });

  // Budgets
  setBudget(c('expense', 'Food'), rs(9000));
  setBudget(c('expense', 'Transport'), rs(3500));
  setBudget(c('expense', 'Shopping'), rs(4000));
  setBudget(c('expense', 'Entertainment'), rs(1500));

  // Bills and subscriptions: one paid already, the rest coming up.
  const netflix = addBill({ name: 'Netflix', kind: 'subscription', amountPaise: rs(649), variable: false, freq: 'monthly', nextDue: daysAgo(3), categoryId: c('expense', 'Entertainment'), accountId: bank, remindDays: 2, note: '' });
  if (typeof netflix === 'number') payBill(netflix, rs(649), daysAgo(3), bank);
  addBill({ name: 'Mobile recharge', kind: 'bill', amountPaise: rs(299), variable: false, freq: 'monthly', nextDue: daysAgo(-4), categoryId: c('expense', 'Bills'), accountId: bank, remindDays: 2, note: 'Jio' });
  addBill({ name: 'Broadband', kind: 'bill', amountPaise: rs(799), variable: false, freq: 'monthly', nextDue: daysAgo(-11), categoryId: c('expense', 'Bills'), accountId: bank, remindDays: 2, note: '' });
  addBill({ name: 'Health insurance', kind: 'bill', amountPaise: rs(18500), variable: false, freq: 'yearly', nextDue: daysAgo(-45), categoryId: c('expense', 'Health'), accountId: bank, remindDays: 7, note: 'Family floater' });

  // Debts: a home loan with past EMIs paid, a credit card bill and a hand loan.
  addDebt({ name: 'Home loan', principalPaise: rs(2500000), note: 'SBI', ratePct: 8.5, interestStart: null, type: 'home', dueDay: 5 });
  const home = debtIdByName('Home loan');
  if (home !== null) {
    addPaymentSchedule(home, addMonths(month, -5), addMonths(month, 54), rs(22000));
    for (const p of listDebtPayments(home)) {
      const due = day(p.month, 5);
      if (p.month < month || past(due)) setPaymentPaid(p.id, true, due);
    }
  }
  addDebt({ name: 'Credit card', principalPaise: rs(100000), note: 'Limit', ratePct: 0, interestStart: null, type: 'card', dueDay: 18, logExpense: false });
  const card = debtIdByName('Credit card');
  if (card !== null) addPaymentSchedule(card, month, month, rs(12500));
  addDebt({ name: 'Borrowed from Arun', principalPaise: rs(20000), note: '', ratePct: 0, interestStart: null, type: 'hand', dueDay: null });
  const hand = debtIdByName('Borrowed from Arun');
  if (hand !== null) {
    addPaymentSchedule(hand, addMonths(month, -2), addMonths(month, 1), rs(5000));
    for (const p of listDebtPayments(hand)) if (p.month < month) setPaymentPaid(p.id, true, day(p.month, 10));
  }

  // Savings goals
  addGoal('New bike', rs(90000), { targetMonth: addMonths(month, 8), icon: 'bicycle', color: '#f97316' });
  addGoal('Emergency fund', rs(100000), { icon: 'medkit', color: '#ef4444' });
  addGoal('Goa trip', rs(25000), { targetMonth: addMonths(month, 3), icon: 'airplane', color: '#06b6d4' });
  const bike = goalIdByName('New bike');
  const fund = goalIdByName('Emergency fund');
  const trip = goalIdByName('Goa trip');
  for (let k = 4; k >= 0; k--) {
    const d = day(addMonths(month, -k), 2);
    if (!past(d)) continue;
    if (bike !== null) moveGoalMoney(bike, rs(5000), d, bank);
    if (fund !== null) moveGoalMoney(fund, rs(4000), d, bank);
    if (trip !== null && k <= 2) moveGoalMoney(trip, rs(3000), d, bank);
  }

  // Money lent: one paid back in part, one overdue, and a dinner split with friends.
  const ravi = addLent({ person: 'Ravi', phone: '', amountPaise: rs(5000), date: daysAgo(20), dueDate: daysAgo(-10), accountId: bank, note: 'For his rent' });
  if (typeof ravi === 'number') addRepayment(ravi, rs(2500), daysAgo(6), bank, 'Part payment');
  addLent({ person: 'Priya', phone: '', amountPaise: rs(3000), date: daysAgo(35), dueDate: daysAgo(5), accountId: cash, note: 'Hospital bill' });
  addFriendSplit({
    totalPaise: rs(2400), mePaise: rs(800), categoryId: c('expense', 'Restaurants'), accountId: bank, date: daysAgo(2), note: 'Birthday dinner', tag: '',
    friends: [{ person: 'Karthik', phone: '', amountPaise: rs(800) }, { person: 'Meena', phone: '', amountPaise: rs(800) }],
  });

  // Cash taken out of the bank
  addTransfer({ fromId: bank, toId: cash, amountPaise: rs(3000), date: daysAgo(12), note: 'ATM' });

  applyDueRecurring(today);
  setSetting(SAMPLE_KEY, '1');
  return null;
}

/** Removes the sample data (and anything added since), keeping settings such as the PIN, theme and language. */
export function removeSampleData(): void {
  clearAllEntries();
  setSetting(SAMPLE_KEY, '0');
}

function catId(kind: Kind, name: string): number {
  const found = getCategories(kind).find((x) => x.name === name);
  if (!found) throw new Error(`Category ${name} is missing`);
  return found.id;
}

function accId(name: string): number {
  const found = getAccounts().find((a) => a.name === name);
  return found ? found.id : getAccounts()[0].id;
}
