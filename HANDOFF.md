# Handoff: personal debt plan and income/expense tracker app

Written 2026-12-23 from a long chat in the D:\JMS\JMS-React session. Paste this into a new session to continue.

## The user
Personal finance, India (Chennai and Madurai). Product/user prefers plain, short answers, tables, and numbers shown with their calculation. Amounts in rupees, Indian digit grouping. Android only, app is for the user alone.

## Money facts (monthly)
- Income 96,000. Chennai rent 18,050, Madurai rent 8,000, Chennai household 25,000. Living spend = 51,050. Left = 44,950.
- Debt budget 37,062 a month (Fibe 10,562 + Bhuvana 6,000 + Sankari Amma 20,000 + Girija 500 charge). Free money in 2027 = about 7,900 a month.

## Debts (schedule starts Jan 2027)
- Sankari Amma 45,000: 20k, 20k, 5k (Jan-Mar 2027).
- Bhuvana 24,000: 6,000 a month, Jan-Apr 2027.
- Fibe PL 64,800: 10,562 a month Jan-May, last payment 11,933 in Jun 2027.
- Girija 50,000: costs 500 a month until cleared.
- Mosui amba 60,000: no schedule, no interest.
- Gold loans with family: Girija 140,000 and Amma 100,000. Rate unknown; 8.5% a year simple interest assumed, counted from Oct 2026 to payoff month.

## Payoff plan (from the unused part of the 37,062 budget; free cash kept separate)
Order: Girija 50,000 (May 2027) -> gold 140k Girija (Oct 2027, 152,892 with interest) -> gold 100k Amma (Jan 2028, 111,333 with interest) -> Mosui 60,000 (Feb 2028). Debt-free Feb 2028. Total debt paid over the plan 510,468 (24,225 is gold loan interest). 8,400 is left over in Feb 2028 and goes to the emergency fund in Mar 2028.

## School fee (pre-KG)
22,000 every 3 months (upper end of 20-22k): Jun, Sep, Dec 2027 and Mar, Jun, Sep, Dec 2028. School fund gets 7,400 a month from Mar 2027. Admission, uniform, books, transport not included.

## Savings plan
- 2027: 7,900 a month = emergency fund 6,000 + index fund 1,900 in Jan-Feb; from Mar 2027 it is school fund 7,400 + emergency 500.
- From Mar 2028: school fund 7,400, emergency 15,000, index fund 10,000, yearly-costs fund 2,600 (35,000 saved), 9,950 left for other spending.
- Index fund assumed 12% a year (not guaranteed). Emergency fund passes 3 months of costs (153,150) in Nov 2028. Total saved by Dec 2028 about 321,669.

## Files made
- Claude Sheet (charts, paid checkboxes, totals): https://claude.ai/artifact/RMR8Q3QVoZ5PAsVqgyYy2K (tabs Dashboard, Plan)
- Excel: C:\Users\Yogeswaran\Documents\Debt-Savings-Plan-Master.xlsx (Master, Debt, Expenses, Investments, School Fee, Assumptions)
- Memory note: project_personal_debt_plan.md in the Claude memory folder.
- Mobile app: D:\IncomeTracker (Expo, React Native, TypeScript, expo-sqlite).

## Mobile app status (phase 1 done)
- Screens: Home (month summary, spending bars), Add (expense/income form), Entries (list, long-press delete).
- Code: App.tsx, src/db.ts (SQLite, paise integers, seeded categories and accounts), src/format.ts (rupee formatting), src/theme.ts, src/screens/*.
- tsc passes, expo-doctor passes 18/18. Not yet run on a device.
- This PC has no Android Studio or SDK. To run: install Expo Go on the phone, then `cd D:\IncomeTracker` and `npx expo start`, scan the QR code (same Wi-Fi). Add `--tunnel` if it cannot connect.

## Next steps
1. User tests phase 1 on the phone and reports problems.
2. Phase 2: custom categories and accounts. Phase 3: recurring items, reminders, budgets. Phase 4: debt tracker with the plan above pre-loaded, and savings goals. Phase 5: reports, export/backup, PIN lock.
3. Open questions: real gold loan interest rates, admission and other school costs, the user's other monthly costs (electricity, mobile, medical, travel).

## Rules to keep
- No npm/package installs without asking (the user declined one earlier).
- Do not touch the JMS-React repo for this app.
