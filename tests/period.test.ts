import { describe, expect, it } from 'vitest';
import { addMonths, chartMonths, labelFor, periodFor } from '../src/period';

const today = '2026-12-26';

describe('report periods', () => {
  it('this month and last month cover whole months', () => {
    expect(periodFor('this', today)).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026', months: 1 });
    expect(periodFor('last', today)).toMatchObject({ from: '2026-11-01', to: '2026-11-30', label: 'November 2026' });
    expect(periodFor('last', '2027-01-10')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodFor('last', '2028-03-05')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' }); // leap year
  });

  it('last 3 months includes this month; this year starts on 1 January', () => {
    expect(periodFor('last3', today)).toMatchObject({ from: '2026-10-01', to: '2026-12-31', label: 'Oct – Dec 2026', months: 3 });
    expect(periodFor('last3', '2027-02-02')).toMatchObject({ from: '2026-12-01', to: '2027-02-28', label: 'Dec 2026 – Feb 2027' });
    expect(periodFor('year', today)).toMatchObject({ from: '2026-01-01', to: '2026-12-31', label: 'Jan – Dec 2026', months: 12 });
    expect(periodFor('year', '2027-03-15')).toMatchObject({ from: '2027-01-01', to: '2027-03-31', label: 'Jan – Mar 2027' });
  });

  it('custom ranges swap reversed dates and label partial months by day', () => {
    expect(periodFor('custom', today, { from: '2026-12-20', to: '2026-11-05' })).toMatchObject({
      from: '2026-11-05', to: '2026-12-20', label: '5 Nov – 20 Dec 2026', months: 2,
    });
    expect(labelFor('2025-12-30', '2026-01-02')).toBe('30 Dec 2025 – 2 Jan 2026');
    expect(labelFor('2026-12-26', '2026-12-26')).toBe('26 Dec 2026');
  });

  it('charts show at least six months', () => {
    expect(chartMonths(periodFor('this', today))).toEqual({ fromMonth: '2026-07', toMonth: '2026-12' });
    expect(chartMonths(periodFor('year', today))).toEqual({ fromMonth: '2026-01', toMonth: '2026-12' });
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});
