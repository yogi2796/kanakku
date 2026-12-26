import { currentLang, tr } from './i18n';
// Indian digit grouping (12,34,567) for rupee amounts held as paise.
export function rupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const whole = Math.floor(Math.abs(paise) / 100);
  const frac = Math.abs(paise) % 100;
  const s = String(whole);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return `${sign}\u20b9${grouped}${frac ? '.' + String(frac).padStart(2, '0') : ''}`;
}

// "1234.5" -> 123450 paise. Returns null for empty or invalid input.
export function parseToPaise(input: string): number | null {
  const clean = input.replace(/,/g, '').trim().replace(/\.$/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [w, f = ''] = clean.split('.');
  const paise = Number(w) * 100 + Number(f.padEnd(2, '0'));
  return paise > 0 ? paise : null;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_LONG_TA = ['ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_TA = ['ஞாயி', 'திங்', 'செவ்', 'புத', 'வியா', 'வெள்', 'சனி'];
const MONTHS_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_SHORT_TA = ['ஜன', 'பிப்', 'மார்', 'ஏப்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆக', 'செப்', 'அக்', 'நவ', 'டிச'];
const ta = () => currentLang() === 'ta';
const days = () => (ta() ? DAYS_TA : DAYS_EN);
const monthsShort = () => (ta() ? MONTHS_SHORT_TA : MONTHS_SHORT_EN);

// "December 2026" (or the Tamil month name).
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${(ta() ? MONTHS_LONG_TA : MONTHS_LONG)[m - 1]} ${y}`;
}

// "Today", "Yesterday", "Thu, 24 Dec", or "Thu, 24 Dec 2025" for another year. `today` is YYYY-MM-DD.
export function dayLabel(iso: string, today: string = todayIso()): string {
  const [y, m, d] = iso.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000);
  if (diff === 0) return tr('Today');
  if (diff === 1) return tr('Yesterday');
  const day = days()[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${day}, ${d} ${monthsShort()[m - 1]}${y !== ty ? ` ${y}` : ''}`;
}

// Short amounts for tight spots such as calendar cells: ₹450, ₹1.3k, ₹12k, ₹1.2L, ₹3.4Cr.
export function compactRupees(paise: number): string {
  const r = Math.round(Math.abs(paise) / 100);
  const sign = paise < 0 ? '-' : '';
  const short = (n: number, unit: string) => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}${unit}`;
  if (r < 1000) return `${sign}\u20b9${r}`;
  if (r < 100000) return `${sign}\u20b9${short(r / 1000, 'k')}`;
  if (r < 10000000) return `${sign}\u20b9${short(r / 100000, 'L')}`;
  return `${sign}\u20b9${short(r / 10000000, 'Cr')}`;
}

// Weekday and month names for headings: "Thu", "Dec".
export function weekdayShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return days()[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function monthShort(iso: string): string {
  return monthsShort()[Number(iso.slice(5, 7)) - 1];
}

/** Short month names, January first: ['Jan', …] or the Tamil ones. */
export function monthNamesShort(): string[] {
  return [...monthsShort()];
}

/** One-letter weekday heads for a calendar, Sunday first. */
export function weekdayInitials(): string[] {
  return ta() ? ['ஞா', 'தி', 'செ', 'பு', 'வி', 'வெ', 'ச'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
}
