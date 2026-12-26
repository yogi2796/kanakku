import { describe, expect, it } from 'vitest';
import { addDays, billLook, daysBetween, dueText, nextDueDate, perMonthPaise, perYearPaise } from '../src/bills';

describe('bill dates', () => {
  it('moves monthly bills on and keeps to the anchor day through short months', () => {
    expect(nextDueDate('2027-01-31', 'monthly', 31)).toBe('2027-02-28');
    expect(nextDueDate('2027-02-28', 'monthly', 31)).toBe('2027-03-31');
    expect(nextDueDate('2028-01-30', 'monthly', 30)).toBe('2028-02-29'); // leap year
    expect(nextDueDate('2026-12-05', 'monthly', 5)).toBe('2027-01-05');
  });

  it('handles every other frequency', () => {
    expect(nextDueDate('2026-12-28', 'weekly', 28)).toBe('2027-01-04');
    expect(nextDueDate('2026-11-15', 'bimonthly', 15)).toBe('2027-01-15');
    expect(nextDueDate('2026-11-30', 'quarterly', 30)).toBe('2027-02-28');
    expect(nextDueDate('2026-08-10', 'halfyearly', 10)).toBe('2027-02-10');
    expect(nextDueDate('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
  });

  it('counts days and words the due date', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(addDays('2027-03-01', -2)).toBe('2027-02-27');
    expect(dueText('2026-12-26', '2026-12-26')).toBe('Due today');
    expect(dueText('2026-12-27', '2026-12-26')).toBe('Due tomorrow');
    expect(dueText('2027-01-02', '2026-12-26')).toBe('Due in 7 days');
    expect(dueText('2026-12-25', '2026-12-26')).toBe('Overdue by 1 day');
    expect(dueText('2026-12-20', '2026-12-26')).toBe('Overdue by 6 days');
  });

  it('spreads the cost over a month and a year', () => {
    expect(perYearPaise(19900, 'monthly')).toBe(238800);
    expect(perYearPaise(149900, 'yearly')).toBe(149900);
    expect(perMonthPaise(149900, 'yearly')).toBe(12492);
    expect(perMonthPaise(10000, 'weekly')).toBe(43333);
    expect(perYearPaise(120000, 'bimonthly')).toBe(720000);
  });

  it('picks an icon from the name', () => {
    expect(billLook('Netflix', 'subscription').icon).toBe('film-outline');
    expect(billLook('TNEB electricity', 'bill').icon).toBe('flash-outline');
    expect(billLook('Something', 'bill').icon).toBe('receipt-outline');
    expect(billLook('Something', 'subscription').icon).toBe('refresh-circle-outline');
  });
});
