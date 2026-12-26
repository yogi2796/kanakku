// Turns a month's facts (and the month before) into what the summary card shows and the text that is shared.
// No database or React Native here, so it is easy to test.
import type { MonthFacts, YearFacts } from './db';
import { monthLabel, rupees, monthNamesShort } from './format';
import { tr } from './i18n';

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
export function headline(r: Pick<Recap, 'incomePaise' | 'expensePaise' | 'savedPaise'>): string {
  if (r.incomePaise === 0) return tr('You spent {expensePaise}', { expensePaise: rupees(r.expensePaise) });
  if (r.savedPaise >= 0) return tr('You saved {savedPaise}', { savedPaise: rupees(r.savedPaise) });
  return tr('You spent {rupees} more than you earned', { rupees: rupees(-r.savedPaise) });
}

// "12% less than October" / "8% more than October" / "Same as October".
export function changeText(r: Recap): string | null {
  if (r.vsPrevPct === null) return null;
  if (r.vsPrevPct === 0) return tr('Same spending as {prevTitle}', { prevTitle: r.prevTitle });
  const vars = { abs: Math.abs(r.vsPrevPct), prevTitle: r.prevTitle };
  return r.vsPrevPct < 0 ? tr('Spent {abs}% less than {prevTitle}', vars) : tr('Spent {abs}% more than {prevTitle}', vars);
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

// ---------- Year in review ----------
export interface YearRecap {
  year: string;
  title: string; // "2026"
  partial: boolean; // the year is not over: daily numbers count the days so far
  incomePaise: number;
  expensePaise: number;
  savedPaise: number;
  ratePct: number | null;
  vsPrevPct: number | null; // spending change against the year before
  prevYear: string;
  top: { name: string; paise: number; pct: number }[]; // up to 3
  months: { month: string; label: string; incomePaise: number; expensePaise: number; savedPaise: number }[]; // the months so far
  bestMonth: { label: string; savedPaise: number } | null; // kept the most
  costliestMonth: { label: string; expensePaise: number } | null; // spent the most
  biggest: YearFacts['biggest'];
  noSpendDays: number;
  avgMonthlyPaise: number; // spending a month, over the months counted
  sinceMonth: string | null; // 'Jul' when the year's entries start after January
  emiPaidPaise: number;
  goalSavedPaise: number;
  entryCount: number;
  empty: boolean;
}

const MONTH_NAMES = monthNamesShort();
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

function dayOfYear(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
}

export function buildYearRecap(cur: YearFacts, prev: YearFacts | null, today?: string): YearRecap {
  const partial = !!today && today.slice(0, 4) === cur.year;
  const monthsSoFar = partial ? Number(today!.slice(5, 7)) : 12;
  // Months before the first entry of the year are not counted: someone who started in July has a July-to-now year.
  const firstIdx = Math.max(0, cur.months.slice(0, monthsSoFar).findIndex((m) => m.incomePaise > 0 || m.expensePaise > 0));
  const skippedDays = firstIdx > 0 ? dayOfYear(`${cur.year}-${String(firstIdx + 1).padStart(2, '0')}-01`) - 1 : 0;
  const days = (partial ? dayOfYear(today!) : isLeap(Number(cur.year)) ? 366 : 365) - skippedDays;
  const countedMonths = monthsSoFar - firstIdx;
  const savedPaise = cur.incomePaise - cur.expensePaise;
  const total = cur.cats.reduce((t, c) => t + c.paise, 0);
  const months = cur.months.slice(0, monthsSoFar).map((m) => ({
    month: m.month, label: MONTH_NAMES[Number(m.month.slice(5, 7)) - 1], incomePaise: m.incomePaise, expensePaise: m.expensePaise,
    savedPaise: m.incomePaise - m.expensePaise,
  }));
  const active = months.filter((m) => m.incomePaise > 0 || m.expensePaise > 0);
  const best = active.reduce<(typeof months)[number] | null>((b, m) => (!b || m.savedPaise > b.savedPaise ? m : b), null);
  const costly = active.reduce<(typeof months)[number] | null>((b, m) => (!b || m.expensePaise > b.expensePaise ? m : b), null);
  return {
    year: cur.year,
    title: cur.year,
    partial,
    incomePaise: cur.incomePaise,
    expensePaise: cur.expensePaise,
    savedPaise,
    ratePct: cur.incomePaise > 0 ? Math.round((savedPaise / cur.incomePaise) * 100) : null,
    vsPrevPct: !partial && prev && prev.expensePaise > 0 && cur.expensePaise > 0 ? Math.round(((cur.expensePaise - prev.expensePaise) / prev.expensePaise) * 100) : null,
    prevYear: String(Number(cur.year) - 1),
    top: cur.cats.slice(0, 3).map((c) => ({ ...c, pct: total ? Math.round((c.paise / total) * 100) : 0 })),
    months,
    bestMonth: best && best.savedPaise > 0 ? { label: best.label, savedPaise: best.savedPaise } : null,
    costliestMonth: costly && costly.expensePaise > 0 ? { label: costly.label, expensePaise: costly.expensePaise } : null,
    biggest: cur.biggest,
    noSpendDays: Math.max(0, days - cur.spendDays),
    avgMonthlyPaise: Math.round(cur.expensePaise / Math.max(1, countedMonths) / 100) * 100,
    sinceMonth: firstIdx > 0 ? MONTH_NAMES[firstIdx] : null,
    emiPaidPaise: cur.emiPaidPaise,
    goalSavedPaise: cur.goalSavedPaise,
    entryCount: cur.entryCount,
    empty: cur.entryCount === 0,
  };
}

export function yearChangeText(r: YearRecap): string | null {
  if (r.vsPrevPct === null) return null;
  if (r.vsPrevPct === 0) return tr('Same spending as {prevYear}', { prevYear: r.prevYear });
  const vars = { abs: Math.abs(r.vsPrevPct), prevYear: r.prevYear };
  return r.vsPrevPct < 0 ? tr('Spent {abs}% less than {prevYear}', vars) : tr('Spent {abs}% more than {prevYear}', vars);
}

export function yearText(r: YearRecap): string {
  const lines = [
    `My ${r.title}${r.sinceMonth ? ` (since ${r.sinceMonth})` : ''}${r.partial ? ' so far' : ''} with Kanakku`,
    '',
    headline(r) + (r.ratePct !== null && r.ratePct > 0 ? ` (${r.ratePct}% of income)` : ''),
    `Income ${rupees(r.incomePaise)} · Spent ${rupees(r.expensePaise)}`,
  ];
  const change = yearChangeText(r);
  if (change) lines.push(change);
  if (r.top.length) lines.push('', 'Top spending:', ...r.top.map((c, i) => `${i + 1}. ${c.name} ${rupees(c.paise)} (${c.pct}%)`));
  lines.push('');
  if (r.bestMonth) lines.push(`Best month: ${r.bestMonth.label}, kept ${rupees(r.bestMonth.savedPaise)}`);
  if (r.costliestMonth) lines.push(`Biggest spending month: ${r.costliestMonth.label}, ${rupees(r.costliestMonth.expensePaise)}`);
  lines.push(`Average spending a month: ${rupees(r.avgMonthlyPaise)}`);
  if (r.emiPaidPaise > 0) lines.push(`Paid towards debts: ${rupees(r.emiPaidPaise)}`);
  if (r.goalSavedPaise > 0) lines.push(`Put into savings goals: ${rupees(r.goalSavedPaise)}`);
  lines.push(`No-spend days: ${r.noSpendDays}`);
  return lines.join('\n');
}
