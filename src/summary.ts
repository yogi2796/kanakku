// Turns a month's facts (and the month before) into what the summary card shows and the text that is shared.
// No database or React Native here, so it is easy to test.
import type { MonthFacts } from './db';
import { monthLabel, rupees } from './format';

export interface Recap {
  month: string;
  title: string; // "November 2026"
  partial: boolean; // the month is not over yet: daily numbers count the days so far
  incomePaise: number;
  expensePaise: number;
  savedPaise: number; // negative when overspent
  ratePct: number | null; // share of income kept; null without income
  vsPrevPct: number | null; // spending change against the month before; null when there is nothing to compare
  prevTitle: string;
  top: { name: string; paise: number; pct: number }[]; // up to 3
  biggest: MonthFacts['biggest'];
  noSpendDays: number;
  avgDailyPaise: number;
  emiPaidPaise: number;
  entryCount: number;
  empty: boolean;
}

const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

export function previousMonth(month: string): string {
  const k = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 2;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`;
}

// `today` (YYYY-MM-DD) makes a month still in progress count only the days so far.
export function buildRecap(cur: MonthFacts, prev: MonthFacts | null, today?: string): Recap {
  const partial = !!today && today.slice(0, 7) === cur.month;
  const days = partial ? Number(today!.slice(8, 10)) : daysIn(cur.month);
  const savedPaise = cur.incomePaise - cur.expensePaise;
  const total = cur.cats.reduce((s, c) => s + c.paise, 0);
  return {
    month: cur.month,
    title: monthLabel(cur.month),
    partial,
    incomePaise: cur.incomePaise,
    expensePaise: cur.expensePaise,
    savedPaise,
    ratePct: cur.incomePaise > 0 ? Math.round((savedPaise / cur.incomePaise) * 100) : null,
    // a month still running is not compared with a full one
    vsPrevPct: !partial && prev && prev.expensePaise > 0 && cur.expensePaise > 0 ? Math.round(((cur.expensePaise - prev.expensePaise) / prev.expensePaise) * 100) : null,
    prevTitle: monthLabel(previousMonth(cur.month)).split(' ')[0],
    top: cur.cats.slice(0, 3).map((c) => ({ ...c, pct: total ? Math.round((c.paise / total) * 100) : 0 })),
    biggest: cur.biggest,
    noSpendDays: Math.max(0, days - cur.spendDays),
    avgDailyPaise: Math.round(cur.expensePaise / days / 100) * 100, // whole rupees
    emiPaidPaise: cur.emiPaidPaise,
    entryCount: cur.entryCount,
    empty: cur.entryCount === 0,
  };
}

// The headline: "You saved ₹18,682" / "You spent ₹2,000 more than you earned" / "You spent ₹9,000".
export function headline(r: Recap): string {
  if (r.incomePaise === 0) return `You spent ${rupees(r.expensePaise)}`;
  if (r.savedPaise >= 0) return `You saved ${rupees(r.savedPaise)}`;
  return `You spent ${rupees(-r.savedPaise)} more than you earned`;
}

// "12% less than October" / "8% more than October" / "Same as October".
export function changeText(r: Recap): string | null {
  if (r.vsPrevPct === null) return null;
  if (r.vsPrevPct === 0) return `Same spending as ${r.prevTitle}`;
  return `Spent ${Math.abs(r.vsPrevPct)}% ${r.vsPrevPct < 0 ? 'less' : 'more'} than ${r.prevTitle}`;
}

// Plain text for sharing in any app.
export function recapText(r: Recap): string {
  const lines = [
    `My ${r.title}${r.partial ? ' so far' : ''} with Kanakku`,
    '',
    headline(r) + (r.ratePct !== null && r.ratePct > 0 ? ` (${r.ratePct}% of income)` : ''),
    `Income ${rupees(r.incomePaise)} · Spent ${rupees(r.expensePaise)}`,
  ];
  const change = changeText(r);
  if (change) lines.push(change);
  if (r.top.length) lines.push('', 'Top spending:', ...r.top.map((c, i) => `${i + 1}. ${c.name} ${rupees(c.paise)} (${c.pct}%)`));
  lines.push('');
  if (r.emiPaidPaise > 0) lines.push(`Paid towards debts: ${rupees(r.emiPaidPaise)}`);
  lines.push(`No-spend days: ${r.noSpendDays}`, `Average a day: ${rupees(r.avgDailyPaise)}`);
  return lines.join('\n');
}
