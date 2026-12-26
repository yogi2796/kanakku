// Wording for lent-money reminders. No React Native here, so it is easy to test.
import { monthShort, rupees } from './format';

const dm = (iso: string) => `${Number(iso.slice(8, 10))} ${monthShort(iso)}`;

// A friendly reminder with the amount and dates; mentions only what is left when part has been paid back.
export function reminderText(l: { person: string; amountPaise: number; repaidPaise: number; outstandingPaise: number; date: string; dueDate: string | null }): string {
  const first = l.person.trim().split(/\s+/)[0];
  const due = l.dueDate ? ` (we said ${dm(l.dueDate)})` : '';
  const part = l.repaidPaise > 0 ? `the remaining ${rupees(l.outstandingPaise)} of the ${rupees(l.amountPaise)}` : `the ${rupees(l.amountPaise)}`;
  return `Hi ${first}, hope you are doing well. Just a gentle reminder about ${part} I lent you on ${dm(l.date)}${due}. Please send it when you can. Thank you!`;
}
