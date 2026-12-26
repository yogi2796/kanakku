// Date ranges for the Reports tab. All dates are YYYY-MM-DD; both ends are included.

export type PeriodKind = 'this' | 'last' | 'last3' | 'year' | 'custom';

export interface Period {
  from: string;
  to: string;
  label: string; // e.g. "December 2026", "Oct – Dec 2026", "5 Nov – 20 Dec 2026"
  fromMonth: string;
  toMonth: string;
  months: number; // how many calendar months the range touches
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number) => String(n).padStart(2, '0');

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12: day 0 of the next month
}

export function addMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const i = y * 12 + (m - 1) + delta;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
}

function monthsBetween(fromMonth: string, toMonth: string): number {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

function monthStart(ym: string): string {
  return `${ym}-01`;
}

export function monthEnd(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(lastDay(y, m))}`;
}

function dayText(iso: string, withYear: boolean): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MON[m - 1]}${withYear ? ` ${y}` : ''}`;
}

export function labelFor(from: string, to: string): string {
  const fm = from.slice(0, 7);
  const tm = to.slice(0, 7);
  const [fy, fmo] = fm.split('-').map(Number);
  const [ty, tmo] = tm.split('-').map(Number);
  const wholeMonths = from === monthStart(fm) && to === monthEnd(tm);
  if (wholeMonths && fm === tm) return `${MONTH_LONG[fmo - 1]} ${fy}`;
  if (wholeMonths && fmo === 1 && tmo === 12 && fy === ty) return `Jan – Dec ${fy}`;
  if (wholeMonths) return fy === ty ? `${MON[fmo - 1]} – ${MON[tmo - 1]} ${ty}` : `${MON[fmo - 1]} ${fy} – ${MON[tmo - 1]} ${ty}`;
  if (from === to) return dayText(from, true);
  return `${dayText(from, fy !== ty)} – ${dayText(to, true)}`;
}

function make(from: string, to: string): Period {
  const fromMonth = from.slice(0, 7);
  const toMonth = to.slice(0, 7);
  return { from, to, label: labelFor(from, to), fromMonth, toMonth, months: monthsBetween(fromMonth, toMonth) };
}

// "Last 3 months" is this month and the two before it, so it always includes today.
// "This year" runs from 1 January to the end of this month.
export function periodFor(kind: PeriodKind, today: string, custom?: { from: string; to: string }): Period {
  const now = today.slice(0, 7);
  switch (kind) {
    case 'this':
      return make(monthStart(now), monthEnd(now));
    case 'last': {
      const m = addMonths(now, -1);
      return make(monthStart(m), monthEnd(m));
    }
    case 'last3':
      return make(monthStart(addMonths(now, -2)), monthEnd(now));
    case 'year':
      return make(`${now.slice(0, 4)}-01-01`, monthEnd(now));
    case 'custom': {
      const a = custom?.from || monthStart(now);
      const b = custom?.to || today;
      return a <= b ? make(a, b) : make(b, a);
    }
  }
}

// Months to draw in a trend chart: the range itself, but at least `min` months ending at its last month.
export function chartMonths(p: Period, min = 6): { fromMonth: string; toMonth: string } {
  return p.months >= min ? { fromMonth: p.fromMonth, toMonth: p.toMonth } : { fromMonth: addMonths(p.toMonth, -(min - 1)), toMonth: p.toMonth };
}
