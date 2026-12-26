
import { tr } from './i18n';// Splitting a bill you paid with friends: your share is spending, theirs is money they owe you.
// No database here, so it is easy to test.

export interface SplitShares { mePaise: number; friendsPaise: number[] }

// Equal shares in whole rupees. The paise left over go to you when you are in the split, otherwise to the
// first friends, so the shares always add up to the total.
export function equalSplit(totalPaise: number, friends: number, includeMe: boolean): SplitShares {
  const n = friends + (includeMe ? 1 : 0);
  if (friends < 1 || totalPaise <= 0 || n < 1) return { mePaise: includeMe ? Math.max(0, totalPaise) : 0, friendsPaise: Array(Math.max(0, friends)).fill(0) };
  const each = Math.floor(totalPaise / n / 100) * 100;
  let rest = totalPaise - each * n;
  const friendsPaise = Array(friends).fill(each);
  if (includeMe) return { mePaise: each + rest, friendsPaise };
  for (let i = 0; rest >= 100; i = (i + 1) % friends, rest -= 100) friendsPaise[i] += 100;
  friendsPaise[0] += rest;
  return { mePaise: 0, friendsPaise };
}

// Typed shares: you pay what the friends do not. Returns an error message when they come to more than the total.
export function customSplit(totalPaise: number, friendsPaise: number[]): SplitShares | string {
  const sum = friendsPaise.reduce((s, p) => s + p, 0);
  if (friendsPaise.some((p) => p <= 0)) return tr('Give every friend an amount.');
  if (sum > totalPaise) return tr('The friends’ shares come to more than the total.');
  return { mePaise: totalPaise - sum, friendsPaise };
}

// "Ravi", "Ravi and Priya", "Ravi, Priya and 2 others".
export function namesText(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return tr('{v} and {v2}', { v: names[0], v2: names[1] });
  if (names.length === 3) return tr('{v}, {v2} and {v3}', { v: names[0], v2: names[1], v3: names[2] });
  return tr('{v}, {v2} and {v3} others', { v: names[0], v2: names[1], v3: names.length - 2 });
}
