// Date maths and labels for bills and subscriptions. No database here, so it is easy to test.
import type { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { tr } from './i18n';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type BillFreq = 'weekly' | 'monthly' | 'bimonthly' | 'quarterly' | 'halfyearly' | 'yearly';
export type BillKind = 'subscription' | 'bill';

export const FREQS: { key: BillFreq; label: string; short: string; perYear: number; months: number }[] = [
  { key: 'weekly', label: tr('Every week'), short: 'week', perYear: 52, months: 0 },
  { key: 'monthly', label: tr('Every month'), short: 'month', perYear: 12, months: 1 },
  { key: 'bimonthly', label: tr('Every 2 months'), short: tr('2 months'), perYear: 6, months: 2 },
  { key: 'quarterly', label: tr('Every 3 months'), short: tr('3 months'), perYear: 4, months: 3 },
  { key: 'halfyearly', label: tr('Every 6 months'), short: tr('6 months'), perYear: 2, months: 6 },
  { key: 'yearly', label: tr('Every year'), short: 'year', perYear: 1, months: 12 },
];

export function freqInfo(f: string) {
  return FREQS.find((x) => x.key === f) ?? FREQS[1];
}

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

// The due date after `due`. Monthly-type bills keep to their anchor day (31 → 28 Feb → 31 Mar).
export function nextDueDate(due: string, freq: string, anchorDay: number): string {
  const f = freqInfo(freq);
  const d = fromIso(due);
  if (f.months === 0) {
    d.setDate(d.getDate() + 7);
    return toIso(d);
  }
  const k = d.getFullYear() * 12 + d.getMonth() + f.months;
  const y = Math.floor(k / 12);
  const m = k % 12;
  const last = new Date(y, m + 1, 0).getDate();
  return toIso(new Date(y, m, Math.min(anchorDay, last)));
}

// Whole days from a to b (b later is positive).
export function daysBetween(a: string, b: string): number {
  return Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86400000);
}

export function addDays(iso: string, n: number): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
}

// The cost of one payment spread over a month / a year, in paise.
export const perYearPaise = (amountPaise: number, freq: string) => amountPaise * freqInfo(freq).perYear;
export const perMonthPaise = (amountPaise: number, freq: string) => Math.round(perYearPaise(amountPaise, freq) / 12);

// "Overdue by 3 days", "Due today", "Due tomorrow", "Due in 5 days".
export function dueText(due: string, today: string): string {
  const n = daysBetween(today, due);
  if (n < 0) return n === -1 ? tr('Overdue by 1 day') : tr('Overdue by {v} days', { v: -n });
  if (n === 0) return tr('Due today');
  if (n === 1) return tr('Due tomorrow');
  return tr('Due in {n} days', { n: n });
}

// A fitting icon and colour from the name, so "Netflix" or "EB bill" look right without asking.
const LOOKS: [RegExp, IconName, string][] = [
  [/netflix|prime|hotstar|zee5|sony ?liv|jio ?cinema|ott|movie/i, 'film-outline', '#e50914'],
  [/spotify|music|gaana|wynk|apple music/i, 'musical-notes-outline', '#1db954'],
  [/youtube/i, 'logo-youtube', '#ff0000'],
  [/recharge|mobile|phone|jio|airtel|vi\b|vodafone|bsnl|postpaid|prepaid/i, 'phone-portrait-outline', '#2563eb'],
  [/internet|wifi|wi-fi|broadband|fiber|fibre|act\b/i, 'wifi-outline', '#0891b2'],
  [/electric|eb\b|power|tneb|current/i, 'flash-outline', '#f59e0b'],
  [/water/i, 'water-outline', '#0ea5e9'],
  [/gas|lpg|cylinder/i, 'flame-outline', '#ea580c'],
  [/rent|house|maintenance/i, 'home-outline', '#7c3aed'],
  [/insurance|lic|policy|health cover/i, 'shield-checkmark-outline', '#059669'],
  [/school|college|fees|tuition|course/i, 'school-outline', '#d97706'],
  [/gym|fitness|yoga/i, 'barbell-outline', '#db2777'],
  [/dth|tv|tata ?play|sun direct|cable/i, 'tv-outline', '#4f46e5'],
  [/news|paper|magazine/i, 'newspaper-outline', '#64748b'],
  [/cloud|google one|icloud|storage|software|app/i, 'cloud-outline', '#3b82f6'],
  [/milk|maid|cook|driver/i, 'people-outline', '#14b8a6'],
];

export function billLook(name: string, kind: string): { icon: IconName; color: string } {
  for (const [re, icon, color] of LOOKS) if (re.test(name)) return { icon, color };
  return kind === 'subscription' ? { icon: 'refresh-circle-outline', color: '#8b5cf6' } : { icon: 'receipt-outline', color: '#64748b' };
}

// One-tap starting points in the add form.
export const PRESETS: { name: string; kind: BillKind; freq: BillFreq; variable?: boolean }[] = [
  { name: 'Netflix', kind: 'subscription', freq: 'monthly' },
  { name: 'Prime Video', kind: 'subscription', freq: 'yearly' },
  { name: 'JioHotstar', kind: 'subscription', freq: 'quarterly' },
  { name: 'Spotify', kind: 'subscription', freq: 'monthly' },
  { name: 'YouTube Premium', kind: 'subscription', freq: 'monthly' },
  { name: 'Google One', kind: 'subscription', freq: 'monthly' },
  { name: 'Mobile recharge', kind: 'bill', freq: 'monthly' },
  { name: 'Internet', kind: 'bill', freq: 'monthly' },
  { name: 'Electricity (EB)', kind: 'bill', freq: 'bimonthly', variable: true },
  { name: 'Water', kind: 'bill', freq: 'monthly', variable: true },
  { name: 'Gas cylinder', kind: 'bill', freq: 'monthly', variable: true },
  { name: 'DTH / TV', kind: 'bill', freq: 'monthly' },
  { name: 'Rent', kind: 'bill', freq: 'monthly' },
  { name: 'Insurance', kind: 'bill', freq: 'yearly' },
  { name: 'School fees', kind: 'bill', freq: 'quarterly' },
  { name: 'Gym', kind: 'subscription', freq: 'monthly' },
];
