
import { tr } from './i18n';// Savings goal planning: how much to save each month to reach a target by a month, and how the goal is doing.
// No database here, so it is easy to test.

export interface GoalFacts {
  targetPaise: number; // 0 = no target amount
  savedPaise: number;
  targetMonth: string | null; // YYYY-MM, reach it by the end of this month
  monthPaise: number; // net saved into the goal this calendar month
  recentPaise: number; // net saved over the last three months (this month included)
  firstMonth?: string | null; // YYYY-MM of the first money moved in, to know how many months the pace covers
}

export type GoalStatus = 'reached' | 'overdue' | 'ontrack' | 'todo' | 'open';

export interface GoalPlan {
  status: GoalStatus;
  pct: number; // 0..100
  remainingPaise: number;
  monthsLeft: number | null; // months from this one to the target month, both included
  monthlyPaise: number | null; // needed each month, worked out from the start of this month
  thisMonthLeftPaise: number; // still to put in this month to stay on plan
  pacePaise: number; // average a month recently
  etaMonth: string | null; // when the goal is reached at the recent pace
}

export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const upToRupee = (paise: number) => Math.ceil(paise / 100) * 100;

export function goalPlan(g: GoalFacts, today: string): GoalPlan {
  const month = today.slice(0, 7);
  const remaining = Math.max(0, g.targetPaise - g.savedPaise);
  const pct = g.targetPaise > 0 ? Math.min(100, Math.floor((g.savedPaise / g.targetPaise) * 100)) : 0;
  // The pace needs at least one earlier month: part of this month alone says little.
  const span = g.firstMonth === undefined ? 3 : g.firstMonth ? Math.min(3, monthsBetween(g.firstMonth, month) + 1) : 0;
  const pacePaise = span >= 2 ? Math.max(0, Math.round(g.recentPaise / span / 100) * 100) : 0;
  const etaMonth = remaining > 0 && pacePaise > 0 ? addMonths(month, Math.max(0, Math.ceil(remaining / pacePaise) - 1)) : null;
  const base = { pct, remainingPaise: remaining, pacePaise, etaMonth };

  if (g.targetPaise > 0 && remaining === 0) {
    return { ...base, status: 'reached', monthsLeft: null, monthlyPaise: null, thisMonthLeftPaise: 0, etaMonth: null };
  }
  if (g.targetPaise === 0 || !g.targetMonth) {
    return { ...base, status: 'open', monthsLeft: null, monthlyPaise: null, thisMonthLeftPaise: 0 };
  }
  const monthsLeft = monthsBetween(month, g.targetMonth) + 1;
  if (monthsLeft < 1) {
    return { ...base, status: 'overdue', monthsLeft: 0, monthlyPaise: remaining, thisMonthLeftPaise: remaining };
  }
  // The monthly amount is fixed at the start of the month, so saving during the month does not move it.
  const atMonthStart = remaining + Math.max(0, g.monthPaise);
  const monthlyPaise = upToRupee(atMonthStart / monthsLeft);
  const thisMonthLeftPaise = Math.min(remaining, Math.max(0, monthlyPaise - g.monthPaise));
  return { ...base, status: thisMonthLeftPaise === 0 ? 'ontrack' : 'todo', monthsLeft, monthlyPaise, thisMonthLeftPaise };
}

export interface GoalLook { key: string; label: string; icon: string; color: string }

// Icon names are Ionicons.
export const GOAL_LOOKS: GoalLook[] = [
  { key: 'emergency', label: tr('Emergency'), icon: 'medkit', color: '#ef4444' },
  { key: 'bike', label: tr('Bike'), icon: 'bicycle', color: '#f97316' },
  { key: 'car', label: tr('Car'), icon: 'car-sport', color: '#0ea5e9' },
  { key: 'phone', label: tr('Phone'), icon: 'phone-portrait', color: '#6366f1' },
  { key: 'laptop', label: tr('Gadget'), icon: 'laptop', color: '#8b5cf6' },
  { key: 'travel', label: tr('Travel'), icon: 'airplane', color: '#06b6d4' },
  { key: 'home', label: tr('Home'), icon: 'home', color: '#10b981' },
  { key: 'education', label: tr('Education'), icon: 'school', color: '#2563eb' },
  { key: 'wedding', label: tr('Wedding'), icon: 'heart', color: '#ec4899' },
  { key: 'gold', label: tr('Gold'), icon: 'diamond', color: '#eab308' },
  { key: 'festival', label: tr('Festival'), icon: 'sparkles', color: '#d946ef' },
  { key: 'gift', label: tr('Gift'), icon: 'gift', color: '#f43f5e' },
  { key: 'flag', label: tr('Other'), icon: 'flag', color: '#f59e0b' },
];

// A good icon for a goal name typed before icons existed, or while typing a new one.
export function guessLook(name: string): GoalLook {
  const n = name.toLowerCase();
  const hit = (words: string[]) => words.some((w) => n.includes(w));
  const by = (key: string) => GOAL_LOOKS.find((l) => l.key === key)!;
  if (hit(['emergency', 'medical', 'hospital'])) return by('emergency');
  if (hit(['bike', 'scooter', 'cycle', 'activa'])) return by('bike');
  if (hit(['car'])) return by('car');
  if (hit(['phone', 'mobile', 'iphone'])) return by('phone');
  if (hit(['laptop', 'tv', 'computer', 'gadget', 'camera'])) return by('laptop');
  if (hit(['trip', 'travel', 'tour', 'holiday', 'vacation'])) return by('travel');
  if (hit(['house', 'home', 'flat', 'land', 'plot'])) return by('home');
  if (hit(['school', 'college', 'fees', 'education', 'study'])) return by('education');
  if (hit(['wedding', 'marriage'])) return by('wedding');
  if (hit(['gold', 'jewel'])) return by('gold');
  if (hit(['diwali', 'deepavali', 'pongal', 'festival', 'christmas', 'eid'])) return by('festival');
  if (hit(['gift', 'birthday'])) return by('gift');
  return by('flag');
}

// The icon and colour to show: the ones picked, or a guess from the name for goals made before icons existed.
export function goalLook(g: { name: string; icon: string; color: string }): { icon: string; color: string } {
  if (g.icon) return { icon: g.icon, color: g.color || GOAL_LOOKS.find((l) => l.icon === g.icon)?.color || '#f59e0b' };
  const l = guessLook(g.name);
  return { icon: l.icon, color: l.color };
}
