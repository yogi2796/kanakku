import { describe, expect, it } from 'vitest';
import { reminderText } from '../src/lent';

describe('lent money reminder', () => {
  it('names the person, amount and dates', () => {
    expect(reminderText({ person: 'Ravi Kumar', amountPaise: 500000, repaidPaise: 0, outstandingPaise: 500000, date: '2026-12-03', dueDate: '2026-12-20' }))
      .toBe('Hi Ravi, hope you are doing well. Just a gentle reminder about the ₹5,000 I lent you on 3 Dec (we said 20 Dec). Please send it when you can. Thank you!');
  });
  it('mentions only what is left after a part payment, and leaves out a missing due date', () => {
    const t = reminderText({ person: 'Anu', amountPaise: 500000, repaidPaise: 200000, outstandingPaise: 300000, date: '2026-11-10', dueDate: null });
    expect(t).toContain('the remaining ₹3,000 of the ₹5,000 I lent you on 10 Nov.');
    expect(t).not.toContain('we said');
  });
});
