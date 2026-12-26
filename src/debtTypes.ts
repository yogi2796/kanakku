import type { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { tr } from './i18n';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface DebtType {
  key: string;
  label: string; // shown on chips and as a group heading
  icon: IconName;
  color: string;
  example: string; // placeholder for the name field
}

// The kinds of debt a person can pick. Stored in debts.type; anything unknown shows as "Other".
export const DEBT_TYPES: DebtType[] = [
  { key: 'home', label: tr('Home loan'), icon: 'home-outline', color: '#2f80ed', example: 'e.g. SBI home loan' },
  { key: 'vehicle', label: tr('Vehicle loan'), icon: 'car-outline', color: '#0e9f6e', example: 'e.g. Bike loan' },
  { key: 'personal', label: tr('Personal loan'), icon: 'person-outline', color: '#7c3aed', example: 'e.g. HDFC personal loan' },
  { key: 'education', label: tr('Education loan'), icon: 'school-outline', color: '#d97706', example: 'e.g. College loan' },
  { key: 'gold', label: tr('Gold loan'), icon: 'diamond-outline', color: '#ca8a04', example: 'e.g. Muthoot gold loan' },
  { key: 'card', label: tr('Credit card'), icon: 'card-outline', color: '#e11d48', example: 'e.g. ICICI Amazon Pay card' },
  { key: 'paylater', label: tr('Pay later / app EMI'), icon: 'phone-portrait-outline', color: '#0891b2', example: 'e.g. Phone on EMI' },
  { key: 'hand', label: tr('Hand loan'), icon: 'people-outline', color: '#db2777', example: 'e.g. Borrowed from Ravi' },
  { key: 'other', label: tr('Other'), icon: 'cash-outline', color: '#64748b', example: 'e.g. Chit fund' },
];

export function debtType(key: string | null | undefined): DebtType {
  return DEBT_TYPES.find((t) => t.key === key) ?? DEBT_TYPES[DEBT_TYPES.length - 1];
}

export const isCard = (key: string | null | undefined): boolean => key === 'card';

// "5th", "21st" and so on, for due days.
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}
