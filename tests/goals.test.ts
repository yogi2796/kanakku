import { describe, expect, it } from 'vitest';
import { addMonths, goalLook, goalPlan, guessLook, monthsBetween } from '../src/goals';

const rs = (n: number) => n * 100;
const base = { targetPaise: rs(60000), savedPaise: 0, targetMonth: '2027-06', monthPaise: 0, recentPaise: 0 };

describe('savings goal plan', () => {
  it('counts months and steps across years', () => {
    expect(monthsBetween('2026-12', '2027-06')).toBe(6);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -2)).toBe('2026-11');
  });

  it('splits what is left over the months to go, this month included', () => {
    const p = goalPlan(base, '2027-01-05');
    expect(p.monthsLeft).toBe(6);
    expect(p.monthlyPaise).toBe(rs(10000));
    expect(p.thisMonthLeftPaise).toBe(rs(10000));
    expect(p.status).toBe('todo');
  });

  it('keeps the monthly amount steady while saving during the month', () => {
    const p = goalPlan({ ...base, savedPaise: rs(4000), monthPaise: rs(4000) }, '2027-01-20');
    expect(p.monthlyPaise).toBe(rs(10000));
    expect(p.thisMonthLeftPaise).toBe(rs(6000));
    const done = goalPlan({ ...base, savedPaise: rs(10000), monthPaise: rs(10000) }, '2027-01-25');
    expect(done.status).toBe('ontrack');
    expect(done.thisMonthLeftPaise).toBe(0);
  });

  it('rounds the monthly amount up to a whole rupee', () => {
    expect(goalPlan({ ...base, targetPaise: rs(1000) }, '2027-04-01').monthlyPaise).toBe(33400); // 1000 / 3
  });

  it('is reached, overdue, or open without a month', () => {
    expect(goalPlan({ ...base, savedPaise: rs(60000) }, '2027-01-01').status).toBe('reached');
    const late = goalPlan({ ...base, savedPaise: rs(50000) }, '2027-07-02');
    expect([late.status, late.thisMonthLeftPaise]).toEqual(['overdue', rs(10000)]);
    expect(goalPlan({ ...base, targetMonth: null }, '2027-01-01').status).toBe('open');
    expect(goalPlan({ ...base, targetPaise: 0 }, '2027-01-01')).toMatchObject({ status: 'open', pct: 0, thisMonthLeftPaise: 0 });
  });

  it('estimates the month it is reached at the recent pace', () => {
    const p = goalPlan({ ...base, targetMonth: null, savedPaise: rs(30000), recentPaise: rs(15000) }, '2027-01-10');
    expect(p.pacePaise).toBe(rs(5000));
    expect(p.etaMonth).toBe('2027-06'); // six more months of 5,000, this one included
  });

  it('needs an earlier month before it has a pace, and counts only the months saved in', () => {
    const fresh = { ...base, targetMonth: null, recentPaise: rs(4000), monthPaise: rs(4000), firstMonth: '2027-01' };
    expect(goalPlan(fresh, '2027-01-10')).toMatchObject({ pacePaise: 0, etaMonth: null });
    expect(goalPlan({ ...fresh, recentPaise: rs(8000), firstMonth: '2026-12' }, '2027-01-10').pacePaise).toBe(rs(4000)); // two months, not three
    expect(goalPlan({ ...fresh, firstMonth: null }, '2027-01-10').pacePaise).toBe(0);
  });

  it('picks an icon from the name until one is chosen', () => {
    expect(guessLook('New bike').key).toBe('bike');
    expect(guessLook('Goa trip').key).toBe('travel');
    expect(guessLook('Something').key).toBe('flag');
    expect(goalLook({ name: 'Emergency fund', icon: '', color: '' }).icon).toBe('medkit');
    expect(goalLook({ name: 'Emergency fund', icon: 'gift', color: '#123456' })).toEqual({ icon: 'gift', color: '#123456' });
  });
});
