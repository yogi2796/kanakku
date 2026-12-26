import { describe, expect, it } from 'vitest';
import { categoryHint, parseBankSms, tidyName } from '../src/sms';

const rs = (n: number) => n * 100;

describe('reading a pasted bank SMS', () => {
  it('UPI payment to a merchant handle (SBI style)', () => {
    const r = parseBankSms('Dear UPI user A/C X1234 debited by 450.00 on date 25Dec26 trf to SWIGGY Refno 435678901234. If not u? call 1800111109. -SBI');
    // no Rs before the amount here, so nothing is filled rather than a guess
    expect(r).toBeNull();
    const r2 = parseBankSms('Rs.450.00 debited from A/c XX1234 on 25-12-26 to VPA swiggy@icici (UPI Ref No 435678901234). Not you? Call 1800');
    expect(r2).toEqual({ kind: 'expense', amountPaise: rs(450), party: 'Swiggy', date: '2026-12-25', accountDigits: '1234' });
  });

  it('HDFC UPI sent to a person', () => {
    const r = parseBankSms('Sent Rs.250.00\nFrom HDFC Bank A/C *5678\nTo RAVI KUMAR\nOn 24/12/26\nRef 435678901234\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808');
    expect(r).toEqual({ kind: 'expense', amountPaise: rs(250), party: 'Ravi Kumar', date: '2026-12-24', accountDigits: '5678' });
  });

  it('card spend, ignoring the available limit', () => {
    const r = parseBankSms('INR 2,500.00 spent using ICICI Bank Card XX9876 on 24-Dec-26 on FLIPKART. Avl Limit: INR 1,20,000.00. If not you, call 1800 2662');
    expect(r).toMatchObject({ kind: 'expense', amountPaise: rs(2500), party: 'Flipkart', date: '2026-12-24', accountDigits: '9876' });
    const h = parseBankSms('Spent Rs.1,299 On HDFC Bank Card 4321 At AMAZON PAY On 2026-12-23:10:15:30 Bal Rs.45,000');
    expect(h).toMatchObject({ kind: 'expense', amountPaise: rs(1299), party: 'Amazon Pay', date: '2026-12-23', accountDigits: '4321' });
  });

  it('ICICI account debit with the merchant before "credited"', () => {
    const r = parseBankSms('ICICI Bank Acct XX123 debited for Rs 500.00 on 24-Dec-26; Zomato credited. UPI:435678901234. Call 18002662 for dispute.');
    expect(r).toMatchObject({ kind: 'expense', amountPaise: rs(500), party: 'Zomato', date: '2026-12-24', accountDigits: '123' });
  });

  it('Axis UPI with the merchant in the reference', () => {
    const r = parseBankSms('INR 340.00 debited A/c no. XX4321 25-12-26 10:12:33 UPI/P2M/435678901234/BIGBASKET Not you? SMS BLOCK 4321 to 919951860002');
    expect(r).toMatchObject({ kind: 'expense', amountPaise: rs(340), party: 'Bigbasket', date: '2026-12-25' });
  });

  it('salary and transfers coming in, ignoring the balance', () => {
    const r = parseBankSms('Rs.50,000.00 credited to A/c XX1234 on 01-12-26 by NEFT from ACME SOFTWARE PVT LTD. Avl Bal Rs.1,20,000.00');
    expect(r).toMatchObject({ kind: 'income', amountPaise: rs(50000), party: 'Acme Software Pvt Ltd', date: '2026-12-01', accountDigits: '1234' });
    const u = parseBankSms('Received Rs 666.00 in your Kotak Bank AC X1234 from priya.s@okaxis on 26-12-26. UPI Ref:435678901234.');
    expect(u).toMatchObject({ kind: 'income', amountPaise: rs(666), party: 'Priya S', date: '2026-12-26' });
  });

  it('a balance before the amount is not taken as the amount', () => {
    const r = parseBankSms('Avl Bal Rs 9,000.00. Your A/c XX1234 is debited with Rs 120.00 on 26-12-2026 at RAPIDO.');
    expect(r).toMatchObject({ amountPaise: rs(120), party: 'Rapido', date: '2026-12-26' });
  });

  it('turns down OTPs, offers and text without an amount', () => {
    expect(parseBankSms('123456 is your OTP for a transaction of Rs 999 at AMAZON. Do not share it.')).toBeNull();
    expect(parseBankSms('Get a personal loan up to Rs 5,00,000 at 10.5%! Apply now.')).toBeNull();
    expect(parseBankSms('Hello, how are you?')).toBeNull();
    expect(parseBankSms('')).toBeNull();
  });

  it('tidies names and suggests a category', () => {
    expect(tidyName('swiggy.instamart@icici')).toBe('Swiggy Instamart');
    expect(tidyName('paytmqr2810050501011@paytm')).toBe('Paytmqr');
    expect(tidyName('12345@ybl')).toBe('');
    expect(categoryHint('Swiggy', '', 'expense')).toBe('Food');
    expect(categoryHint('Rapido', '', 'expense')).toBe('Transport');
    expect(categoryHint('Ravi Kumar', 'sent', 'expense')).toBeNull();
    expect(categoryHint('Acme', 'SALARY for Dec credited', 'income')).toBe('Salary');
  });
});
