// Turns what the Reports tab shows into a file: a PDF to read or print, or a CSV for Excel.
// Both come from the same ReportDoc, so they always hold the same numbers.
import {
  byCategoryRange,
  bySubCategoryRange,
  SUB_SEPARATOR,
  debtReport,
  expenseByTagRange,
  getCategories,
  monthTotalsBetween,
  rangeSummary,
  savingsReport,
  toCsv,
  transactionsBetween,
} from './db';
import { monthLabel, rupees } from './format';
import { Period, monthEnd } from './period';
import { tr } from './i18n';

export type ReportView = 'overview' | 'category' | 'debts' | 'savings';

// A table cell: plain text, or an amount in paise (shown as rupees in the PDF, a number in the CSV).
export type Cell = string | { paise: number; sign?: '+' | '-' };

export interface Section {
  heading: string;
  columns: string[];
  rows: Cell[][];
  note?: string;
}

export interface ReportDoc {
  title: string;
  periodLabel: string;
  from: string;
  to: string;
  generated: string; // YYYY-MM-DD
  summary: { label: string; value: Cell }[];
  sections: Section[];
}

export const VIEW_TITLES: Record<ReportView, string> = {
  overview: 'Overview',
  category: 'Category report',
  debts: 'Debt report',
  savings: 'Savings report',
};

const amount = (paise: number, sign?: '+' | '-'): Cell => ({ paise, sign });
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The category a Category report shows: the one picked, or else the one with the most spending in the range.
export function resolveCategoryId(from: string, to: string, picked: number | null): number | null {
  if (picked !== null) return picked;
  const top = byCategoryRange('expense', from, to)[0];
  if (top) return top.categoryId;
  return getCategories('expense')[0]?.id ?? null;
}

export function buildReport(view: ReportView, period: Period, pickedCategory: number | null, today: string): ReportDoc {
  const base = { periodLabel: period.label, from: period.from, to: period.to, generated: today };
  const { from, to } = period;

  if (view === 'overview') {
    const sum = rangeSummary(from, to);
    const left = sum.incomePaise - sum.expensePaise;
    const cats = byCategoryRange('expense', from, to);
    const income = byCategoryRange('income', from, to);
    const tags = expenseByTagRange(from, to);
    const months = monthTotalsBetween(period.fromMonth, period.toMonth);
    const entries = transactionsBetween(from, to);
    const sections: Section[] = [
      {
        heading: 'Where the money went',
        columns: ['Category', 'Entries', 'Amount', 'Share'],
        rows: cats.map((c) => [c.name, String(c.count), amount(c.paise), pct(c.paise, sum.expensePaise)]),
      },
      {
        heading: 'Where the money came from',
        columns: ['Category', 'Entries', 'Amount'],
        rows: income.map((c) => [c.name, String(c.count), amount(c.paise)]),
      },
    ];
    if (tags.length) sections.push({ heading: 'By tag (for whom)', columns: ['Tag', 'Amount'], rows: tags.map((t) => [`#${t.name}`, amount(t.paise)]) });
    if (months.length > 1) {
      sections.push({
        heading: 'Month by month',
        columns: ['Month', 'Income', 'Spent', 'Left'],
        rows: months.map((m) => [monthLabel(m.month), amount(m.incomePaise), amount(m.expensePaise), amount(m.incomePaise - m.expensePaise)]),
      });
    }
    sections.push({
      heading: 'All entries',
      columns: ['Date', 'Type', 'Category', 'Account', 'Note', 'Tag', 'Amount'],
      rows: entries.map((t) => [t.date, t.kind === 'income' ? 'Income' : 'Expense', t.categoryName, t.accountName, t.note, t.tag ? `#${t.tag}` : '', amount(t.amountPaise, t.kind === 'income' ? '+' : '-')]),
    });
    return {
      ...base,
      title: VIEW_TITLES.overview,
      summary: [
        { label: tr('Income'), value: amount(sum.incomePaise) },
        { label: tr('Spent'), value: amount(sum.expensePaise) },
        { label: tr('Left'), value: amount(left) },
        { label: tr('Savings rate'), value: pct(left, sum.incomePaise) },
        { label: tr('Entries'), value: String(sum.count) },
      ],
      sections,
    };
  }

  if (view === 'category') {
    const id = resolveCategoryId(from, to, pickedCategory);
    const allCats = [...getCategories('expense'), ...getCategories('income')];
    const cat = allCats.find((c) => c.id === id);
    if (!cat || id === null) return { ...base, title: VIEW_TITLES.category, summary: [], sections: [] };
    const entries = transactionsBetween(from, to, id);
    const total = entries.reduce((s, t) => s + t.amountPaise, 0);
    const isIncome = cat.kind === 'income';
    const months = monthTotalsBetween(period.fromMonth, period.toMonth, id);
    const allSpent = rangeSummary(from, to).expensePaise;
    const summary: ReportDoc['summary'] = [
      { label: tr('Category'), value: `${cat.name} (${isIncome ? 'income' : 'expense'})` },
      { label: isIncome ? tr('Received') : tr('Spent'), value: amount(total) },
      { label: tr('Entries'), value: String(entries.length) },
      { label: tr('Average a month'), value: amount(Math.round(total / Math.max(1, period.months))) },
    ];
    if (!isIncome) summary.push({ label: tr('Share of all spending'), value: pct(total, allSpent) });
    const sections: Section[] = [];
    const hasSubs = allCats.some((c) => c.parentId === cat.id);
    if (hasSubs) {
      const subs = bySubCategoryRange(cat.id, from, to);
      sections.push({
        heading: 'By sub-category',
        columns: ['Sub-category', 'Entries', 'Amount', 'Share'],
        rows: subs.map((r) => [r.general ? `${cat.name} (general)` : r.name, String(r.count), amount(r.paise), pct(r.paise, total)]),
      });
    }
    if (months.length > 1) {
      sections.push({
        heading: 'Month by month',
        columns: ['Month', 'Amount'],
        rows: months.map((m) => [monthLabel(m.month), amount(isIncome ? m.incomePaise : m.expensePaise)]),
      });
    }
    const subOf = (full: string) => full.split(SUB_SEPARATOR)[1] ?? '';
    sections.push({
      heading: 'Entries',
      columns: hasSubs ? ['Date', 'Sub-category', 'Account', 'Note', 'Tag', 'Amount'] : ['Date', 'Account', 'Note', 'Tag', 'Amount'],
      rows: entries.map((t) => [
        t.date,
        ...(hasSubs ? [subOf(t.categoryName)] : []),
        t.accountName,
        t.note,
        t.tag ? `#${t.tag}` : '',
        amount(t.amountPaise, isIncome ? '+' : '-'),
      ]),
    });
    return { ...base, title: `${VIEW_TITLES.category}: ${cat.name}`, summary, sections };
  }

  if (view === 'debts') {
    const r = debtReport(from, to);
    const emiId = getCategories('expense').find((c) => c.name === 'EMI / Debt')?.id;
    const emiEntries = emiId === undefined ? [] : transactionsBetween(from, to, emiId);
    const byDebtRows: Cell[][] = r.byDebt.map((d) => [d.name, String(d.count), amount(d.paise)]);
    if (r.otherPaise > 0) byDebtRows.push(['Other EMI / Debt entries', '-', amount(r.otherPaise)]);
    return {
      ...base,
      title: VIEW_TITLES.debts,
      summary: [
        { label: tr('Paid on debts'), value: amount(r.paidPaise) },
        { label: tr('Planned in this period'), value: amount(r.plannedPaise) },
        { label: tr('Plan paid'), value: pct(r.plannedPaidPaise, r.plannedPaise) },
        { label: tr('Still to pay (all debts)'), value: amount(r.stillToPayPaise) },
      ],
      sections: [
        { heading: 'Paid by debt', columns: ['Debt', 'Payments', 'Amount'], rows: byDebtRows },
        {
          heading: 'Planned payments in this period',
          columns: ['Month', 'Debt', 'Amount', 'Status'],
          rows: r.planned.map((p) => [monthLabel(p.month), p.name, amount(p.amountPaise), p.paid ? 'Paid' : 'Not paid']),
        },
        {
          heading: 'EMI / Debt entries',
          columns: ['Date', 'Account', 'Note', 'Amount'],
          rows: emiEntries.map((t) => [t.date, t.accountName, t.note, amount(t.amountPaise, '-')]),
        },
      ],
    };
  }

  // Savings
  const s = savingsReport(from, to);
  const savingsId = getCategories('expense').find((c) => c.name === 'Savings')?.id;
  const savingsEntries = savingsId === undefined ? [] : transactionsBetween(from, to, savingsId);
  const months = monthTotalsBetween(period.fromMonth, period.toMonth).map((m) => {
    const r = savingsReport(`${m.month}-01`, monthEnd(m.month));
    return [monthLabel(m.month), amount(r.earnedPaise), amount(r.spentPaise), amount(r.keptPaise)] as Cell[];
  });
  const sections: Section[] = [
    {
      heading: 'Savings goals',
      columns: ['Goal', 'Added', 'Taken out', 'Saved now', 'Target', 'Progress'],
      rows: s.byGoal.map((g) => [g.name, amount(g.inPaise), amount(g.outPaise), amount(g.savedPaise), g.targetPaise ? amount(g.targetPaise) : '-', pct(g.savedPaise, g.targetPaise)]),
    },
  ];
  if (months.length > 1) sections.push({ heading: 'Month by month', columns: ['Month', 'Earned', 'Spent', 'Kept'], rows: months });
  sections.push({
    heading: 'Savings entries',
    columns: ['Date', 'Note', 'Amount'],
    rows: savingsEntries.map((t) => [t.date, t.note, amount(t.amountPaise)]),
  });
  return {
    ...base,
    title: VIEW_TITLES.savings,
    summary: [
      { label: tr('Earned'), value: amount(s.earnedPaise) },
      { label: tr('Spent'), value: amount(s.spentPaise) },
      { label: tr('Kept'), value: amount(s.keptPaise) },
      { label: tr('Kept of income'), value: pct(s.keptPaise, s.earnedPaise) },
      { label: tr('Put into savings'), value: amount(s.putAsidePaise) },
      { label: tr('Moved into goals'), value: amount(s.goalInPaise) },
      { label: tr('Taken out of goals'), value: amount(s.goalOutPaise) },
    ],
    sections,
  };
}

// ---------- Rendering ----------

const isAmount = (c: Cell): c is { paise: number; sign?: '+' | '-' } => typeof c !== 'string';

function cellText(c: Cell): string {
  if (!isAmount(c)) return c;
  return `${c.sign ?? ''}${rupees(c.paise)}`;
}

function cellCsv(c: Cell): string | number {
  if (!isAmount(c)) return c;
  const v = c.paise / 100;
  return c.sign === '-' ? -v : v;
}

export function reportCsv(doc: ReportDoc): string {
  const rows: (string | number)[][] = [
    [`Kanakku: ${doc.title}`],
    ['Period', doc.periodLabel, `${doc.from} to ${doc.to}`],
    ['Made on', doc.generated],
    ['Amounts are in rupees.'],
    [],
    ['Summary'],
    ...doc.summary.map((s) => [s.label, cellCsv(s.value)]),
  ];
  for (const sec of doc.sections) {
    rows.push([], [sec.heading], sec.columns);
    if (sec.rows.length === 0) rows.push(['(none)']);
    for (const r of sec.rows) rows.push(r.map(cellCsv));
  }
  return toCsv(rows);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// `accent` is a #rrggbb colour used for the header band and headings.
export function reportHtml(doc: ReportDoc, accent = '#2f5bea'): string {
  const summary = doc.summary
    .map((s) => `<div class="tile"><div class="tl">${esc(s.label)}</div><div class="tv">${esc(cellText(s.value))}</div></div>`)
    .join('');
  const sections = doc.sections
    .map((sec) => {
      const amountCols = sec.columns.map((_, i) => sec.rows.length > 0 && sec.rows.every((r) => isAmount(r[i]) || r[i] === '-'));
      const head = sec.columns.map((c, i) => `<th class="${amountCols[i] ? 'num' : ''}">${esc(c)}</th>`).join('');
      const body = sec.rows.length
        ? sec.rows
            .map((r) => `<tr>${r.map((c, i) => {
              const cls = [amountCols[i] ? 'num' : '', isAmount(c) && c.sign === '+' ? 'in' : '', isAmount(c) && c.sign === '-' ? 'out' : ''].filter(Boolean).join(' ');
              return `<td class="${cls}">${esc(cellText(c))}</td>`;
            }).join('')}</tr>`)
            .join('')
        : `<tr><td class="none" colspan="${sec.columns.length}">Nothing in this period.</td></tr>`;
      return `<h2>${esc(sec.heading)} <span class="count">${sec.rows.length ? plural(sec.rows.length, 'row', 'rows') : ''}</span></h2>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${sec.note ? `<p class="note">${esc(sec.note)}</p>` : ''}`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #1a1d29; font-size: 11px; margin: 0; }
  .band { background: ${accent}; color: #fff; border-radius: 10px; padding: 16px 18px; }
  .band .app { font-size: 11px; opacity: .85; letter-spacing: .5px; text-transform: uppercase; }
  .band h1 { margin: 4px 0 2px; font-size: 20px; }
  .band .period { font-size: 13px; opacity: .95; }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 4px; }
  .tile { flex: 1 1 120px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 8px 10px; }
  .tl { color: #6b7280; font-size: 10px; }
  .tv { font-size: 14px; font-weight: 700; margin-top: 2px; }
  h2 { font-size: 13px; color: ${accent}; margin: 18px 0 6px; }
  h2 .count { color: #9aa3b2; font-weight: 400; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 10px; color: #6b7280; border-bottom: 1.5px solid #d1d5db; padding: 5px 6px; }
  td { border-bottom: 1px solid #eef0f4; padding: 5px 6px; vertical-align: top; }
  tr { page-break-inside: avoid; }
  tbody tr:nth-child(even) td { background: #f8f9fb; }
  .num { text-align: right; white-space: nowrap; }
  .in { color: #15803d; }
  .out { color: #b91c1c; }
  .none { color: #9aa3b2; text-align: center; }
  .note { color: #6b7280; font-size: 10px; }
  .foot { margin-top: 20px; color: #9aa3b2; font-size: 9px; text-align: center; }
</style></head>
<body>
  <div class="band">
    <div class="app">Kanakku</div>
    <h1>${esc(doc.title)}</h1>
    <div class="period">${esc(doc.periodLabel)} &middot; ${esc(doc.from)} to ${esc(doc.to)}</div>
  </div>
  <div class="tiles">${summary}</div>
  ${sections}
  <div class="foot">Made with Kanakku on ${esc(doc.generated)}. Your data stays on your phone.</div>
</body></html>`;
}

// "Kanakku-Overview-2026-10-01-to-2026-12-31"
export function reportFileBase(view: ReportView, doc: ReportDoc): string {
  const name = view === 'category' ? doc.title.replace(`${VIEW_TITLES.category}: `, 'Category-') : VIEW_TITLES[view].replace(/ report$/, '');
  return `Kanakku-${name}-${doc.from}-to-${doc.to}`.replace(/[^A-Za-z0-9._-]+/g, '-');
}
