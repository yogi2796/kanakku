import { afterEach, describe, expect, it } from 'vitest';
import { setLangForNow, tr } from '../src/i18n';
import { TA } from '../src/i18n/ta';
import { dayLabel, monthLabel, monthNamesShort } from '../src/format';

afterEach(() => setLangForNow('en'));

describe('language', () => {
  it('English by default, with {marks} filled in', () => {
    expect(tr('Save expense')).toBe('Save expense');
    expect(tr('Paid {amount} to {party} {when}', { amount: '₹450', party: 'Swiggy', when: 'today' })).toBe('Paid ₹450 to Swiggy today');
  });

  it('Tamil when chosen; unknown text stays English', () => {
    setLangForNow('ta');
    expect(tr('Save expense')).toBe('செலவைச் சேமி');
    expect(tr('{when} {party}-க்கு {amount} செலுத்தப்பட்டது')).toBe('{when} {party}-க்கு {amount} செலுத்தப்பட்டது');
    expect(tr('Paid {amount} to {party} {when}', { amount: '₹450', party: 'Swiggy', when: 'இன்று' })).toBe('இன்று Swiggy-க்கு ₹450 செலுத்தப்பட்டது');
    expect(tr('Not in the list')).toBe('Not in the list');
    expect(monthLabel('2026-12')).toBe('டிசம்பர் 2026');
    expect(monthNamesShort()[0]).toBe('ஜன');
    expect(dayLabel('2026-12-26', '2026-12-26')).toBe('இன்று');
  });

  it('every Tamil text keeps only {marks} its English text has', () => {
    const marks = (s: string) => new Set(s.match(/\{\w+\}/g) ?? []);
    for (const [en, ta] of Object.entries(TA)) {
      const allowed = marks(en);
      for (const m of marks(ta)) expect(allowed.has(m), `${en} → ${ta}`).toBe(true);
      expect(ta.trim().length, en).toBeGreaterThan(0);
    }
  });
});
