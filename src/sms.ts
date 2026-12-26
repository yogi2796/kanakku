// Reads a bank or card SMS that the user pasted, and pulls out what an entry needs.
// Nothing is read from the phone's messages: only text the user chose to paste. No database here.

export interface SmsEntry {
  kind: 'income' | 'expense';
  amountPaise: number;
  party: string; // merchant or person, '' when not found
  date: string | null; // YYYY-MM-DD, null when the message has no date we can read
  accountDigits: string | null; // last digits of the account or card, e.g. "1234"
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const DEBIT = /\b(debited|debit|spent|sent|paid|withdrawn|withdrawal|purchase|purchased|transferred to|deducted|dr)\b/i;
const CREDIT = /\b(credited|credit|received|deposited|refund(?:ed)?|cr)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/gi;
const NOT_PARTY = /\b(a\/c|ac|acct|account|card|mobile|upi|neft|imps|rtgs|ref|bank|your|vpa|txn|transaction|info)\b/i;

function toPaise(s: string): number | null {
  const clean = s.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [w, f = ''] = clean.split('.');
  const p = Number(w) * 100 + Number(f.padEnd(2, '0'));
  return p > 0 ? p : null;
}

// "SWIGGY" → "Swiggy", "ravi kumar" → "Ravi Kumar", "swiggy.instamart@icici" → "Swiggy Instamart".
export function tidyName(raw: string): string {
  let s = raw.trim();
  if (s.includes('@')) s = s.split('@')[0];
  s = s.replace(/[._\-*]+/g, ' ').replace(/\d{4,}/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[a-z]/i.test(s) || s.length < 2) return '';
  return s
    .toLowerCase()
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 40);
}

function firstAmount(text: string): number | null {
  for (const m of text.matchAll(AMOUNT)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 18), m.index).toLowerCase();
    if (/(bal|balance|limit|avl|available)\W*$/.test(before) || /(bal|limit)[^a-z]{0,6}$/.test(before)) continue;
    const p = toPaise(m[1]);
    if (p) return p;
  }
  return null;
}

function readDate(text: string): string | null {
  const iso = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2099) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/\b(\d{1,2})[-/ ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ ,]*(\d{2,4})\b/i);
  if (m) return iso(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1]));
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1])); // Indian banks write the day first
  return null;
}

function readAccount(text: string): string | null {
  const m = text.match(/\b(?:a\/c|ac|acct|account|card)\b[^0-9\n]{0,16}?[x*•.]*\s*(\d{3,6})\b/i);
  return m ? m[1].slice(-4) : null;
}

function readParty(text: string, kind: 'income' | 'expense'): string {
  const stop = String.raw`(?=\s+on\b|\s+ref\b|\s+dated\b|\s+via\b|\s+avl\b|\s+bal\b|\s+using\b|\s+upi\b|\s*\(|\s*[.,;:]|\s*$)`;
  const tries: RegExp[] =
    kind === 'expense'
      ? [
          /\bto\s+(?:vpa\s+)?([\w.\-]+@[\w]+)/i,
          /upi\/(?:p2m|p2a|dr)\/\d+\/([a-z][\w .&'-]{1,30}?)(?=\/|\s|$)/i,
          new RegExp(String.raw`\bat\s+([a-z0-9][\w &.'*-]{1,40}?)` + stop, 'i'),
          new RegExp(String.raw`\bto\s+([a-z][a-z .&'-]{1,40}?)` + stop, 'i'),
          /;\s*([a-z][\w .&'-]{1,30}?)\s+credited/i,
          /\bon\s+([A-Z][A-Z0-9 &'-]{2,30}?)\.\s*(?:avl|bal|AVL|BAL|Avl|Bal)/,
          /\binfo:?\s*([a-z][\w .&'-]{2,30}?)(?=\s*[.,]|\s*$)/i,
        ]
      : [
          /\bfrom\s+(?:vpa\s+)?([\w.\-]+@[\w]+)/i,
          new RegExp(String.raw`\b(?:neft|imps|rtgs|upi)?\s*from\s+([a-z][a-z0-9 .&'-]{1,40}?)` + stop, 'i'),
          new RegExp(String.raw`\bby\s+([a-z][a-z0-9 .&'-]{2,40}?)` + stop, 'i'),
        ];
  for (const re of tries) {
    const m = text.match(re);
    if (!m) continue;
    const raw = m[1];
    if (!raw.includes('@') && NOT_PARTY.test(raw)) continue;
    const name = tidyName(raw);
    if (name) return name;
  }
  return '';
}

export function parseBankSms(input: string): SmsEntry | null {
  const text = input.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const amountPaise = firstAmount(text);
  if (!amountPaise) return null;
  const d = text.search(DEBIT);
  const c = text.search(CREDIT);
  if (d < 0 && c < 0) return null; // an OTP, an offer or a bill reminder, not money that moved
  if (/\b(otp|one time password)\b/i.test(text) && d < 0 && c < 0) return null;
  const kind: 'income' | 'expense' = d >= 0 && (c < 0 || d <= c) ? 'expense' : 'income';
  return { kind, amountPaise, party: readParty(text, kind), date: readDate(text), accountDigits: readAccount(text) };
}

// A spending category name to start from, for well-known merchants. The caller maps it to a real category.
const HINTS: [RegExp, string][] = [
  [/swiggy|zomato|domino|pizza|kfc|mcdonald|restaurant|cafe|hotel|bakery|starbucks|eatsure/i, 'Food'],
  [/bigbasket|blinkit|zepto|instamart|dmart|grocer|supermarket|more retail|jiomart/i, 'Groceries'],
  [/uber|ola|rapido|irctc|redbus|metro|petrol|fuel|hpcl|bpcl|indian oil|fastag|parking/i, 'Transport'],
  [/amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|decathlon/i, 'Shopping'],
  [/netflix|spotify|hotstar|prime video|bookmyshow|pvr|inox|youtube/i, 'Entertainment'],
  [/electric|bescom|tneb|tangedco|msedcl|airtel|jio|vodafone|\bvi\b|bsnl|recharge|broadband|gas|water bill|dth|tata play/i, 'Bills'],
  [/apollo|pharma|medplus|1mg|netmeds|hospital|clinic|lab|diagnostic/i, 'Health'],
  [/school|college|fees|tuition|byju|udemy|coursera/i, 'Education'],
  [/rent\b|landlord|nobroker/i, 'Rent'],
  [/emi|loan|bajaj fin|home credit|kreditbee|fibe/i, 'EMI / Debt'],
];

export function categoryHint(party: string, text: string, kind: 'income' | 'expense'): string | null {
  if (kind === 'income') return /salary|sal\b|payroll/i.test(text) ? 'Salary' : null;
  const hay = `${party} ${text}`;
  for (const [re, name] of HINTS) if (re.test(hay)) return name;
  return null;
}
