import { describe, expect, it } from 'vitest';
import { findColumns, parseCsv, partyFromNarration, readStatement, readStatementAmount, readStatementDate, Statement } from '../src/statement';

const ok = (r: Statement | string): Statement => {
  if (typeof r === 'string') throw new Error(r);
  return r;
};

describe('csv', () => {
  it('handles quotes, commas inside quotes, semicolons and blank lines', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n\r\n1,2,3')).toEqual([['a', 'b, c', 'say "hi"'], ['1', '2', '3']]);
    expect(parseCsv('x;y\n1;2')).toEqual([['x', 'y'], ['1', '2']]);
    expect(parseCsv('\uFEFFx\ty\n1\t2')).toEqual([['x', 'y'], ['1', '2']]);
  });
});

describe('dates and amounts', () => {
  it('reads day-first dates', () => {
    expect(readStatementDate('05/12/2026')).toBe('2026-12-05');
    expect(readStatementDate('05-12-26')).toBe('2026-12-05');
    expect(readStatementDate('5.1.2027')).toBe('2027-01-05');
    expect(readStatementDate('2026-12-05 10:22:01')).toBe('2026-12-05');
    expect(readStatementDate('05-Dec-2026')).toBe('2026-12-05');
    expect(readStatementDate('05 Dec 26')).toBe('2026-12-05');
    expect(readStatementDate('31/02/2026')).toBeNull();
    expect(readStatementDate('Opening Balance')).toBeNull();
  });

  it('reads amounts with commas, signs, brackets and Dr/Cr', () => {
    expect(readStatementAmount('1,250.00')).toBe(125000);
    expect(readStatementAmount('-450')).toBe(-45000);
    expect(readStatementAmount('(450.00)')).toBe(-45000);
    expect(readStatementAmount('450.00 Dr')).toBe(-45000);
    expect(readStatementAmount('450.00Cr')).toBe(45000);
    expect(readStatementAmount('₹ 52,000')).toBe(5200000);
    expect(readStatementAmount('')).toBe(0);
    expect(readStatementAmount('abc')).toBeNull();
  });
});

describe('party from the description', () => {
  it('pulls the shop or person out of UPI, NEFT and card lines', () => {
    expect(partyFromNarration('UPI-SWIGGY-swiggy@icici-ICIC0000103-433212345678-UPI')).toBe('Swiggy');
    expect(partyFromNarration('UPI/433212345678/DMART AVENUE/dmart@ybl/YES BANK')).toBe('Dmart Avenue');
    expect(partyFromNarration('TO TRANSFER-UPI/DR/433212345678/RAVI KUMAR/SBIN/ravi@oksbi/Payment')).toBe('Ravi Kumar');
    expect(partyFromNarration('NEFT-HDFCN52026122312345-ACME SOFTWARE PVT LTD-0001-SALARY')).toBe('Acme Software Pvt Ltd');
    expect(partyFromNarration('POS 412345XXXXXX1234 AMAZON PAY IN')).toBe('Amazon Pay In');
    expect(partyFromNarration('ATW-512345XXXXXX1234-S1ANCH01-CHENNAI')).toBe('Cash withdrawal');
    expect(partyFromNarration('UPI/433212345678/ /zomato@hdfcbank/HDFC')).toBe('Zomato');
  });
});

describe('statements', () => {
  it('HDFC style: account lines above the header, withdrawal and deposit columns', () => {
    const csv = [
      'HDFC BANK Ltd.,,,,,,',
      'Account No : 50100012341234,,,,,,',
      'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
      '01/12/26,UPI-SWIGGY-swiggy@icici-ICIC0000103-433212345678-UPI,0000433212345678,01/12/26,450.00,,"1,20,000.00"',
      '02/12/26,NEFT-HDFCN52026122312345-ACME SOFTWARE PVT LTD-0001-SALARY,N12345,02/12/26,,"52,000.00","1,72,000.00"',
      ',,,,,,',
      'STATEMENT SUMMARY :-,,,,,,',
    ].join('\n');
    const s = ok(readStatement(csv));
    expect(s.rows).toEqual([
      { date: '2026-12-01', kind: 'expense', amountPaise: 45000, party: 'Swiggy', text: 'UPI-SWIGGY-swiggy@icici-ICIC0000103-433212345678-UPI' },
      { date: '2026-12-02', kind: 'income', amountPaise: 5200000, party: 'Acme Software Pvt Ltd', text: 'NEFT-HDFCN52026122312345-ACME SOFTWARE PVT LTD-0001-SALARY' },
    ]);
    expect(s.skipped).toBe(1); // the summary line
  });

  it('SBI, ICICI and Axis headers are found', () => {
    expect(findColumns(['Txn Date', 'Value Date', 'Description', 'Ref No./Cheque No.', 'Debit', 'Credit', 'Balance'])).toMatchObject({ date: 0, text: 2, debit: 4, credit: 5 });
    expect(findColumns(['S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount (INR )', 'Deposit Amount (INR )', 'Balance (INR )']))
      .toMatchObject({ date: 2, text: 4, debit: 5, credit: 6 });
    expect(findColumns(['Tran Date', 'CHQNO', 'PARTICULARS', 'DR', 'CR', 'BAL', 'SOL'])).toMatchObject({ date: 0, text: 2, debit: 3, credit: 4 });
    expect(findColumns(['Name', 'Account', 'Branch'])).toBeNull();
  });

  it('Kotak style: one amount column with a Dr/Cr column', () => {
    const csv = 'Sl. No.,Date,Description,Chq / Ref No.,Amount,Dr / Cr,Balance\n1,05-12-2026,UPI/DMART/dmart@ybl,123,"1,250.00",DR,"10,000.00"\n2,06-12-2026,Refund from Flipkart,456,300.00,CR,"10,300.00"';
    const s = ok(readStatement(csv));
    expect(s.rows.map((r) => [r.date, r.kind, r.amountPaise, r.party])).toEqual([
      ['2026-12-05', 'expense', 125000, 'Dmart'],
      ['2026-12-06', 'income', 30000, 'Refund From Flipkart'],
    ]);
  });

  it('signed amounts without a Dr/Cr column', () => {
    const s = ok(readStatement('Date,Details,Amount\n2026-12-05,Coffee Day,-180\n2026-12-06,Interest,12.50'));
    expect(s.rows.map((r) => [r.kind, r.amountPaise])).toEqual([['expense', 18000], ['income', 1250]]);
  });

  it('explains what is wrong', () => {
    expect(readStatement('')).toBe('The file is empty.');
    expect(readStatement('a,b\n1,2')).toMatch(/Could not find the columns/);
    expect(readStatement('Date,Narration,Debit,Credit\nTotal,,100,')).toMatch(/no transactions/);
  });
});
