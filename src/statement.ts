import { tidyName } from './sms';
import { tr } from './i18n';

// Reads a bank statement saved as CSV from net banking. Finds the header row (banks put a few lines of
// account details above it), works out which columns hold the date, description and amounts, and
// returns one row per transaction. No database here; the import screen checks duplicates and categories.

export interface StatementRow {
  date: string; // YYYY-MM-DD
  kind: 'income' | 'expense';
  amountPaise: number;
  party: string; // shop or person from the description, '' when not found
  text: string; // the description as the bank wrote it
}

export interface StatementColumns { date: number; text: number; debit: number; credit: number; amount: number; drcr: number }

export interface Statement { rows: StatementRow[]; skipped: number; columns: StatementColumns }

/** Splits CSV text into rows of cells. Handles quotes, "" inside quotes, and , ; or tab separators. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const sample = src.split(/\r?\n/).slice(0, 40).join('\n');
  const count = (c: string) => sample.split(c).length;
  const sep = [',', ';', '\t'].reduce((best, c) => (count(c) > count(best) ? c : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Statement dates: 05/12/2026, 05-12-26, 05.12.2026, 2026-12-05, 05-Dec-2026, 05 Dec 26 (day first, as Indian banks write them). */
export function readStatementDate(s: string): string | null {
  const iso = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate() || y < 2000 || y > 2099) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = t.match(/^(\d{1,2})[\s/-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s/,-]*(\d{2}|\d{4})\b/i);
  if (m) return iso(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1]));
  return null;
}

/** "1,250.00" → 125000; "-450" → -45000; "(450.00)" → -45000; "450.00 Dr" → -45000; "" or "0" → 0; junk → null. */
export function readStatementAmount(s: string): number | null {
  let t = s.replace(/[₹,\s]|inr|rs\.?/gi, '');
  if (!t || t === '-') return 0;
  let sign = 1;
  if (/dr$/i.test(t)) { sign = -1; t = t.slice(0, -2); }
  else if (/cr$/i.test(t)) t = t.slice(0, -2);
  if (/^\(.*\)$/.test(t)) { sign = -sign; t = t.slice(1, -1); }
  if (t.startsWith('-')) { sign = -sign; t = t.slice(1); }
  else if (t.startsWith('+')) t = t.slice(1);
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return sign * (Number(w) * 100 + Number(f.padEnd(2, '0')));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Finds the column positions in a header row, or null when the row is not a header. */
export function findColumns(header: string[]): StatementColumns | null {
  const h = header.map(norm);
  const find = (re: RegExp, not?: RegExp) => h.findIndex((c) => re.test(c) && !(not && not.test(c)));
  const date = (() => {
    const main = find(/\b(txn|tran|transaction|posting|value)? ?date\b/, /value/);
    return main >= 0 ? main : find(/\bdate\b/);
  })();
  const text = find(/narration|description|particulars|remarks|details|transaction details/);
  const debit = find(/withdrawal|debit|^dr$|paid out|money out/, /credit|balance/);
  const credit = find(/deposit|credit|^cr$|paid in|money in/, /debit|balance/);
  const amount = debit < 0 || credit < 0 ? find(/\bamount\b|\bamt\b/, /balance/) : -1;
  const drcr = find(/^(dr ?\/ ?cr|cr ?\/ ?dr|type|debit ?\/ ?credit|transaction type)$/);
  if (date < 0 || text < 0) return null;
  if (!(debit >= 0 && credit >= 0) && amount < 0) return null;
  return { date, text, debit: debit >= 0 && credit >= 0 ? debit : -1, credit: debit >= 0 && credit >= 0 ? credit : -1, amount, drcr };
}

const BANK_CODE = /^(icic|icici|hdfc|sbin|sbi|utib|axis|yesb|yes|kkbk|kotak|barb|punb|idib|cnrb|ubin|ioba|idfb|indb|fdrl|paytm|ybl|ibl|axl|okaxis|oksbi|okhdfcbank|okicici|bank|icici bank|hdfc bank|axis bank|state bank of india)$/i;
const NOISE = /^(upi|dr|cr|p2a|p2m|neft|imps|rtgs|nach|ach|mmt|inb|ib|mb|by transfer|to transfer|transfer|payment|pay|paid|sent|collect|txn|ref|no|na|null|upi payment|payment from phone|payment from ph|sent using paytm|sent from paytm)$/i;

/** The shop or person in a bank description: "UPI-SWIGGY-swiggy@icici-ICIC0000103-433212345678-UPI" → "Swiggy". */
export function partyFromNarration(text: string): string {
  const raw = text.trim();
  if (/^(atm|atw|nwd|cash ?wdl|cash withdrawal)\b/i.test(raw)) return tr('Cash withdrawal');
  const cleaned = raw
    .replace(/^(pos|ecom|vps|vin|ach d|ach c|bil|billpay|by|to)\b[\s:/-]*/i, '')
    .replace(/\b[0-9x*]{6,}\b/gi, ' ');
  const parts = cleaned.split(/[/|:-]+/).map((p) => p.trim()).filter(Boolean);
  let vpa = '';
  for (const p of parts) {
    if (p.includes('@')) { vpa ||= p; continue; }
    if (NOISE.test(p) || BANK_CODE.test(p)) continue;
    if (/^[a-z]{4}0[a-z0-9]{6}$/i.test(p)) continue; // IFSC code
    if (/\d{4,}/.test(p) && (!/\s/.test(p) || !/[a-z]{3,}/i.test(p.replace(/\d+/g, '')))) continue; // reference numbers such as HDFCN52026122312345
    const name = tidyName(p);
    if (name.length >= 3) return name;
  }
  return vpa ? tidyName(vpa) : '';
}

/** Reads a whole statement. Returns a message instead when no transactions can be found. */
export function readStatement(csvText: string): Statement | string {
  const rows = parseCsv(csvText);
  if (!rows.length) return tr('The file is empty.');
  let at = -1;
  let cols: StatementColumns | null = null;
  for (let i = 0; i < Math.min(rows.length, 60) && !cols; i++) {
    cols = findColumns(rows[i]);
    if (cols) at = i;
  }
  if (!cols) return tr('Could not find the columns. The file needs a header row with a date, a description (narration) and the amounts (withdrawal and deposit, or amount).');
  const out: StatementRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(at + 1)) {
    const date = readStatementDate(r[cols.date] ?? '');
    if (!date) { skipped++; continue; }
    let paise: number | null;
    let kind: 'income' | 'expense';
    if (cols.debit >= 0) {
      const d = readStatementAmount(r[cols.debit] ?? '');
      const c = readStatementAmount(r[cols.credit] ?? '');
      if (d === null || c === null) { skipped++; continue; }
      if (Math.abs(d) > 0) { kind = 'expense'; paise = Math.abs(d); }
      else { kind = 'income'; paise = Math.abs(c); }
    } else {
      const a = readStatementAmount(r[cols.amount] ?? '');
      if (a === null) { skipped++; continue; }
      const t = cols.drcr >= 0 ? (r[cols.drcr] ?? '').trim().toLowerCase() : '';
      kind = /^(dr|d|debit|withdrawal)/.test(t) ? 'expense' : /^(cr|c|credit|deposit)/.test(t) ? 'income' : a < 0 ? 'expense' : 'income';
      paise = Math.abs(a);
    }
    if (!paise) { skipped++; continue; }
    const text = (r[cols.text] ?? '').replace(/\s+/g, ' ').trim();
    out.push({ date, kind, amountPaise: paise, party: partyFromNarration(text), text });
  }
  if (!out.length) return tr('Found the columns, but no transactions with a date and an amount under them.');
  return { rows: out, skipped, columns: cols };
}
