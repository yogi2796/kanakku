import { describe, expect, it } from 'vitest';
import { openDb } from './helpers';

const rs = (n: number) => n * 100;

async function setup() {
  const db = await openDb(undefined);
  const rep = await import('../src/reportExport'); // same module instance as db
  const { periodFor } = await import('../src/period');
  const cat = (kind: 'income' | 'expense', name: string) => db.getCategories(kind).find((c) => c.name === name)!.id;
  const bank = db.getAccounts()[0].id;
  const add = (kind: 'income' | 'expense', name: string, rupeesAmt: number, date: string, note = '') =>
    db.addTransaction({ kind, amountPaise: rs(rupeesAmt), categoryId: cat(kind, name), accountId: bank, date, note });
  return { db, rep, periodFor, cat, add };
}

describe('report export', () => {
  it('overview holds the summary, categories, months and every entry in the range', async () => {
    const { rep, periodFor, add } = await setup();
    add('income', 'Salary', 90000, '2026-11-01');
    add('expense', 'Food', 1500, '2026-11-10', 'Groceries');
    add('expense', 'Rent', 18000, '2026-12-02');
    add('expense', 'Food', 999, '2027-01-01'); // outside the range
    const doc = rep.buildReport('overview', periodFor('custom', '2026-12-26', { from: '2026-11-01', to: '2026-12-31' }), null, '2026-12-26');
    expect(doc.title).toBe('Overview');
    expect(doc.summary.find((s) => s.label === 'Spent')!.value).toEqual({ paise: rs(19500), sign: undefined });
    expect(doc.sections.map((s) => s.heading)).toEqual(['Where the money went', 'Where the money came from', 'Month by month', 'All entries']);
    expect(doc.sections.at(-1)!.rows).toHaveLength(3);

    const csv = rep.reportCsv(doc);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Where the money went');
    expect(csv).toContain('2026-11-10,Expense,Food,Bank,Groceries,,-1500');
    expect(csv).not.toContain('2027-01-01');
  });

  it('category report defaults to the biggest spending and lists only its entries', async () => {
    const { rep, periodFor, add } = await setup();
    add('expense', 'Food', 500, '2026-12-03');
    add('expense', 'Rent', 18000, '2026-12-02');
    const doc = rep.buildReport('category', periodFor('this', '2026-12-26'), null, '2026-12-26');
    expect(doc.title).toBe('Category report: Rent');
    expect(doc.sections.at(-1)!.rows).toHaveLength(1);
    expect(rep.reportFileBase('category', doc)).toBe('Kanakku-Category-Rent-2026-12-01-to-2026-12-31');
  });

  it('debt and savings reports carry plan status and goal movements', async () => {
    const { db, rep, periodFor } = await setup();
    db.addDebt({ name: 'Fibe', principalPaise: rs(20000), note: '', ratePct: 0, interestStart: null });
    const fibe = db.listDebts()[0].id;
    db.addPayment(fibe, '2026-12', rs(10000));
    db.addPayment(fibe, '2027-01', rs(10000));
    db.setPaymentPaid(db.listDebtPayments(fibe)[0].id, true, '2026-12-05');
    const debts = rep.buildReport('debts', periodFor('this', '2026-12-26'), null, '2026-12-26');
    expect(debts.sections[1].rows).toEqual([['December 2026', 'Fibe', { paise: rs(10000), sign: undefined }, 'Paid']]);
    expect(debts.summary.find((s) => s.label === 'Still to pay (all debts)')!.value).toEqual({ paise: rs(10000), sign: undefined });

    db.addGoal('Emergency', rs(50000));
    db.moveGoalMoney(db.listGoals()[0].id, rs(5000), '2026-12-10');
    const sav = rep.buildReport('savings', periodFor('this', '2026-12-26'), null, '2026-12-26');
    expect(sav.sections[0].rows[0][0]).toBe('Emergency');
    expect(sav.sections[0].rows[0][5]).toBe('10%');
  });

  it('PDF HTML escapes names and right-aligns amount columns', async () => {
    const { rep } = await setup();
    const html = rep.reportHtml(
      {
        title: 'Overview', periodLabel: 'December 2026', from: '2026-12-01', to: '2026-12-31', generated: '2026-12-26',
        summary: [{ label: 'Spent', value: { paise: rs(1234567) } }],
        sections: [{ heading: 'Where <b>money</b> went', columns: ['Category', 'Amount'], rows: [['Food & "snacks"', { paise: rs(500), sign: '-' }]] }],
      },
      '#7c3aed',
    );
    expect(html).toContain('Where &lt;b&gt;money&lt;/b&gt; went');
    expect(html).toContain('Food &amp; &quot;snacks&quot;');
    expect(html).toContain('₹12,34,567');
    expect(html).toContain('<td class="num out">-₹500</td>');
    expect(html).toContain('background: #7c3aed');
  });
});
