import { describe, expect, it } from 'vitest';
import { emptyDb } from './helpers';

describe('sample data', () => {
  it('fills every section of an empty app, and removing it keeps settings', async () => {
    const db = await emptyDb();
    const sample = await import('../src/sampleData');
    db.setSetting('lang', 'ta');
    expect(sample.canLoadSampleData()).toBe(true);

    expect(sample.loadSampleData('2026-12-26')).toBeNull();
    expect(sample.hasSampleData()).toBe(true);
    expect(sample.canLoadSampleData()).toBe(false);

    const t = JSON.parse(db.exportAll()).tables;
    expect(t.transactions.length).toBeGreaterThan(100);
    for (const table of ['debts', 'debt_payments', 'recurring', 'budgets', 'goals', 'goal_moves', 'transfers', 'bills', 'bill_payments', 'splits', 'lent', 'lent_repayments']) {
      expect(t[table].length, table).toBeGreaterThan(0);
    }
    expect(db.listTags()).toEqual(expect.arrayContaining(['Amma', 'School', 'Trip']));
    expect(db.getCategories('expense').some((c) => c.name === 'Movies' && c.parentId !== null)).toBe(true);
    // nothing is dated in the future, and this month's salary came from the recurring item (once)
    expect(t.transactions.every((x: { date: string }) => x.date <= '2026-12-26')).toBe(true);
    expect(db.listTransactions('2026-12').filter((x) => x.note.startsWith('Monthly salary'))).toHaveLength(1);
    expect(db.monthSummary('2026-11').incomePaise).toBeGreaterThan(6500000);

    sample.removeSampleData();
    expect(db.appIsEmpty()).toBe(true);
    expect(sample.hasSampleData()).toBe(false);
    expect(sample.canLoadSampleData()).toBe(true);
    expect(db.getSetting('lang')).toBe('ta');
    expect(db.getAccounts().map((a) => a.name)).toEqual(['Bank', 'Cash']);
  });

  it('refuses to load into an app that already has data', async () => {
    const db = await emptyDb();
    const sample = await import('../src/sampleData');
    const food = db.getCategories('expense').find((c) => c.name === 'Food')!.id;
    db.addTransaction({ kind: 'expense', amountPaise: 10000, categoryId: food, accountId: db.getAccounts()[0].id, date: '2026-12-01', note: '' });
    expect(sample.canLoadSampleData()).toBe(false);
    expect(sample.loadSampleData('2026-12-26')).not.toBeNull();
    expect(db.listTransactions()).toHaveLength(1);
  });
});
