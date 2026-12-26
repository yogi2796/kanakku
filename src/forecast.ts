// The cash-flow forecast for the rest of the month: money now, plus income still coming, minus what is already
// scheduled to go out (bills, EMIs, recurring payments) and what the budgets still allow. No database here.

export type FlowSource = 'recurring' | 'bill' | 'debt' | 'lent' | 'goal';

export interface FlowItem {
  date: string; // YYYY-MM-DD, today or later (overdue items are moved to today)
  label: string;
  amountPaise: number; // always positive
  dir: 'in' | 'out';
  source: FlowSource;
  mainCategoryId: number | null; // for spending: the main category it falls under, so budgets are not counted twice
  overdue?: boolean;
}

export interface BudgetLeft { mainCategoryId: number; name: string; limitPaise: number; spentPaise: number }

export interface ForecastInput {
  today: string;
  monthEnd: string;
  startPaise: number; // money you have now
  basis: 'accounts' | 'month';
  items: FlowItem[];
  budgets: BudgetLeft[];
}

export interface ForecastDay { date: string; inPaise: number; outPaise: number; balancePaise: number }

export interface Forecast {
  startPaise: number;
  basis: 'accounts' | 'month';
  incomeLeftPaise: number;
  billsPaise: number;
  debtsPaise: number;
  recurringOutPaise: number;
  goalsPaise: number; // still to put into savings goals this month to stay on plan
  budgetLeftPaise: number;
  budgetRows: { name: string; leftPaise: number }[];
  freePaise: number; // what is left to spend freely by the month end
  daysLeft: number; // including today
  perDayPaise: number;
  days: ForecastDay[]; // today .. month end
  lowest: { date: string; balancePaise: number };
  shortOn: string | null; // first day the balance goes below zero
  items: FlowItem[]; // sorted by date
}

const pad = (n: number) => String(n).padStart(2, '0');
function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

export function monthEndOf(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return `${iso.slice(0, 7)}-${pad(new Date(y, m, 0).getDate())}`;
}

export function computeForecast(input: ForecastInput): Forecast {
  const { today, monthEnd } = input;
  const items = input.items
    .filter((i) => i.amountPaise > 0 && i.date <= monthEnd)
    .map((i) => (i.date < today ? { ...i, date: today, overdue: true } : i))
    .sort((a, b) => (a.date === b.date ? a.label.localeCompare(b.label) : a.date < b.date ? -1 : 1));

  const sum = (f: (i: FlowItem) => boolean) => items.filter(f).reduce((s, i) => s + i.amountPaise, 0);
  const incomeLeftPaise = sum((i) => i.dir === 'in');
  const billsPaise = sum((i) => i.dir === 'out' && i.source === 'bill');
  const debtsPaise = sum((i) => i.dir === 'out' && i.source === 'debt');
  const recurringOutPaise = sum((i) => i.dir === 'out' && i.source === 'recurring');
  const goalsPaise = sum((i) => i.dir === 'out' && i.source === 'goal');

  // What each budget still allows, less what is already scheduled in that category (so rent in a budget and as
  // a recurring item is counted once).
  const scheduledIn = new Map<number, number>();
  for (const i of items) {
    if (i.dir === 'out' && i.mainCategoryId !== null) scheduledIn.set(i.mainCategoryId, (scheduledIn.get(i.mainCategoryId) ?? 0) + i.amountPaise);
  }
  const budgetRows = input.budgets
    .map((b) => ({ name: b.name, leftPaise: Math.max(0, b.limitPaise - b.spentPaise - (scheduledIn.get(b.mainCategoryId) ?? 0)) }))
    .filter((b) => b.leftPaise > 0)
    .sort((a, b) => b.leftPaise - a.leftPaise);
  const budgetLeftPaise = budgetRows.reduce((s, b) => s + b.leftPaise, 0);

  const freePaise = input.startPaise + incomeLeftPaise - billsPaise - debtsPaise - recurringOutPaise - goalsPaise - budgetLeftPaise;

  // Day by day: scheduled items on their dates, budget spending spread evenly over the days left.
  const dates: string[] = [];
  for (let d = today; d <= monthEnd && dates.length < 62; d = nextDay(d)) dates.push(d);
  const daysLeft = Math.max(1, dates.length);
  const budgetPerDay = budgetLeftPaise / daysLeft;
  let bal = input.startPaise;
  const days: ForecastDay[] = dates.map((date, idx) => {
    const inPaise = items.filter((i) => i.date === date && i.dir === 'in').reduce((s, i) => s + i.amountPaise, 0);
    const scheduledOut = items.filter((i) => i.date === date && i.dir === 'out').reduce((s, i) => s + i.amountPaise, 0);
    // the last day takes the rounding remainder so the path ends exactly at freePaise
    const budgetToday = idx === dates.length - 1 ? budgetLeftPaise - Math.round(budgetPerDay) * (dates.length - 1) : Math.round(budgetPerDay);
    bal += inPaise - scheduledOut - budgetToday;
    return { date, inPaise, outPaise: scheduledOut + budgetToday, balancePaise: bal };
  });
  const lowest = days.reduce((lo, d) => (d.balancePaise < lo.balancePaise ? { date: d.date, balancePaise: d.balancePaise } : lo), {
    date: days[0]?.date ?? today,
    balancePaise: days[0]?.balancePaise ?? input.startPaise,
  });
  const shortOn = days.find((d) => d.balancePaise < 0)?.date ?? null;

  return {
    startPaise: input.startPaise,
    basis: input.basis,
    incomeLeftPaise,
    billsPaise,
    debtsPaise,
    recurringOutPaise,
    goalsPaise,
    budgetLeftPaise,
    budgetRows,
    freePaise,
    daysLeft,
    perDayPaise: freePaise > 0 ? Math.floor(freePaise / daysLeft / 100) * 100 : 0,
    days,
    lowest,
    shortOn,
    items,
  };
}
