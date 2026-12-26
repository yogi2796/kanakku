import { monthSummary } from '../db';
import { currentMonth, monthLabel, rupees } from '../format';
import { hasPin } from '../pin';
import type { LeftWidgetData } from './LeftWidget';

// Works without the app running (the widget's background task calls this), so it never throws.
export function leftWidgetData(): LeftWidgetData {
  const month = currentMonth();
  const base = { month: monthLabel(month), left: '', leftNegative: false, detail: '' };
  try {
    if (hasPin()) return { ...base, message: 'Locked. Tap to open.' };
    const s = monthSummary(month);
    const left = s.incomePaise - s.expensePaise;
    return { message: null, month: base.month, left: rupees(left), leftNegative: left < 0, detail: `Spent ${rupees(s.expensePaise)} of ${rupees(s.incomePaise)}` };
  } catch {
    return { ...base, message: 'Open the app once.' };
  }
}
