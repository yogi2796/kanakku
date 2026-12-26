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

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
}
