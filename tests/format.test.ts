import { describe, expect, it } from 'vitest';
import { compactRupees, dayLabel, monthShort, parseToPaise, rupees, weekdayShort } from '../src/format';

describe('rupees', () => {
  it('groups digits the Indian way', () => {
    expect(rupees(0)).toBe('₹0');
    expect(rupees(99900)).toBe('₹999');
    expect(rupees(100000)).toBe('₹1,000');
    expect(rupees(12345600)).toBe('₹1,23,456');
    expect(rupees(123456700)).toBe('₹12,34,567');
  });
  it('shows paise only when there are some', () => {
    expect(rupees(150)).toBe('₹1.50');
    expect(rupees(105)).toBe('₹1.05');
  });
  it('keeps the minus sign', () => {
    expect(rupees(-4495000)).toBe('-₹44,950');
  });
});

describe('parseToPaise', () => {
  it('reads plain and decimal amounts', () => {
    expect(parseToPaise('450')).toBe(45000);
    expect(parseToPaise('1200.5')).toBe(120050);
    expect(parseToPaise('1200.50')).toBe(120050);
    expect(parseToPaise('0.05')).toBe(5);
  });
  it('ignores commas and a trailing dot', () => {
    expect(parseToPaise('1,23,456')).toBe(12345600);
    expect(parseToPaise('12.')).toBe(1200);
  });
  it('rejects empty, zero, negative and over-precise input', () => {
    expect(parseToPaise('')).toBeNull();
    expect(parseToPaise('0')).toBeNull();
    expect(parseToPaise('-5')).toBeNull();
    expect(parseToPaise('1.234')).toBeNull();
    expect(parseToPaise('abc')).toBeNull();
  });
  it('does not drift on floating point values', () => {
    expect(parseToPaise('0.1')).toBe(10);
    expect(parseToPaise('19.99')).toBe(1999);
    expect(parseToPaise('1000000.29')).toBe(100000029);
  });
});

import { AUTO_KEEP, autoBackupDue, autoFileName, namesToDelete, newestName } from '../src/autobackupLogic';

describe('automatic backup rules', () => {
  it('is due once per day', () => {
    expect(autoBackupDue('2027-01-05', null)).toBe(true);
    expect(autoBackupDue('2027-01-05', '2027-01-04')).toBe(true);
    expect(autoBackupDue('2027-01-05', '2027-01-05')).toBe(false);
  });
  it('keeps only the newest copies and never touches other files', () => {
    const names = Array.from({ length: 10 }, (_, i) => autoFileName(`2027-01-${String(i + 1).padStart(2, '0')}`));
    const del = namesToDelete([...names, 'holiday-photo.json', 'notes.txt']);
    expect(del).toEqual(names.slice(0, 10 - AUTO_KEEP).reverse());
    expect(del).not.toContain('holiday-photo.json');
  });
});

describe('newest automatic backup', () => {
  it('picks the latest dated backup and ignores other files', () => {
    const names = [autoFileName('2027-01-03'), autoFileName('2027-01-09'), autoFileName('2026-12-30'), 'holiday-photo.json', 'zzz.json'];
    expect(newestName(names)).toBe(autoFileName('2027-01-09'));
  });

  it('returns null when the folder holds no automatic backup', () => {
    expect(newestName(['notes.txt', 'other.json'])).toBeNull();
    expect(newestName([])).toBeNull();
  });
});

describe('dayLabel', () => {
  it('names today and yesterday', () => {
    expect(dayLabel('2026-12-26', '2026-12-26')).toBe('Today');
    expect(dayLabel('2026-12-25', '2026-12-26')).toBe('Yesterday');
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Yesterday');
  });
  it('shows weekday, day and month, and the year only when it differs', () => {
    expect(dayLabel('2026-12-24', '2026-12-26')).toBe('Thu, 24 Dec');
    expect(dayLabel('2025-12-24', '2026-12-26')).toBe('Wed, 24 Dec 2025');
  });
});

describe('compactRupees', () => {
  it('shortens amounts for calendar cells', () => {
    expect(compactRupees(45000)).toBe('\u20b9450');
    expect(compactRupees(135200)).toBe('\u20b91.4k');
    expect(compactRupees(1805000)).toBe('\u20b918k');
    expect(compactRupees(9600000)).toBe('\u20b996k');
    expect(compactRupees(12000000)).toBe('\u20b91.2L');
    expect(compactRupees(450000000)).toBe('\u20b945L');
    expect(compactRupees(3400000000)).toBe('\u20b93.4Cr');
    expect(compactRupees(-99900)).toBe('-\u20b9999');
  });

  it('names the weekday and month of a date', () => {
    expect(weekdayShort('2026-12-24')).toBe('Thu');
    expect(monthShort('2026-12-24')).toBe('Dec');
  });
});
