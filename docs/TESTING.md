# Testing Kanakku

Two kinds of checks. Automatic tests run on the computer and cover the money and data logic. The phone checklist
covers what only a real phone can show: screens, gestures, notifications, fingerprint.

## 1. Automatic tests (run on the computer)

```
npm test
```

They check: rupee formatting and amount parsing, interest, debt payments creating and removing expenses,
recurring items (month catch-up, short months, pause and resume), savings goals, account balances and transfers,
budgets and reports, backup and restore (including bad files), the upgrade from the database already on the phone
(data kept, safety copy made, nothing changed if the upgrade fails), and the PIN wrong-attempt wait.

They do not check anything you see or touch on the phone.

## 2. Phone checklist

Do these in order on a build you have installed. Tick each one. Write down anything odd, with the screen name.

### Before you start (2 minutes)
- [ ] Settings → Backup and restore → **Save a backup**. Send it to yourself (Drive or WhatsApp). Do this before every new build.

### A. First launch after an upgrade
- [ ] The app opens (no blank or red screen).
- [ ] Home shows your earlier entries and the same "Left this month" as before.
- [ ] Settings → Backup and restore shows an **Automatic safety copy** (only on the first launch after an upgrade).
- [ ] Debts tab lists all debts; payments you had ticked are still ticked.

### B. Adding and editing entries
- [ ] Home → **+** opens Add with the amount box ready. Type 1234567: it shows `12,34,567`.
- [ ] Save an expense. A message appears at the bottom and you return to where you were.
- [ ] Add again: the same category and account are pre-selected.
- [ ] Date: tap the date, pick a day. **Today** and **Yesterday** buttons work.
- [ ] Entries: tap an entry, change the amount, save. The list shows the new amount.
- [ ] Entries: swipe an entry left. It disappears and **Undo** appears. Tap Undo: it comes back.
- [ ] Swipe another, wait 5 seconds: it is gone for good.
- [ ] Scroll the Entries list up and down: scrolling is smooth and does not trigger swipes.
- [ ] Search by a word from a note; change the month with the arrows; try the Expenses / Income buttons.

### C. Debts
- [ ] Tick a payment: a haptic tick, and an expense appears in Entries (category EMI / Debt). Home's Left drops by that amount.
- [ ] Untick it: the expense disappears.
- [ ] Tick a payment, delete that expense in Entries: the payment shows unpaid again.
- [ ] ⋮ menu on a payment: Edit and Delete work.
- [ ] Edit a gold loan's rate: the payoff amount recalculates.
- [ ] Add a debt, add a payment to it, delete the debt.

### D. Recurring, budgets, goals, accounts
- [ ] Recurring: add rent on day 1. This month's entry appears if the day has passed.
- [ ] Recurring: pause it, resume it. No extra old months appear in Entries.
- [ ] Recurring: add an item on day 31. It is accepted.
- [ ] Budgets: set a limit below this month's spending. Home shows a Budget alert.
- [ ] Goals: Add 1000 to a goal. Entries shows a Savings expense. Delete that entry: the goal balance drops back.
- [ ] Goals: new goal "New bike", ₹60,000, "6 months". The bike icon is picked from the name, and it says about ₹10,000 a month.
- [ ] Goals: Add money shows this month's amount ready to save; pick Cash. History shows it "From Cash". Delete it there: the entry goes too, and Undo brings both back.
- [ ] Goals: Home shows a Savings goals card. The forecast lists "Savings goals" with what is still to save this month, and Free to spend is lower by that much.
- [ ] Goals: reach a target: the toast says so and the goal moves to Reached. Close a goal: it moves to Closed and leaves the forecast; Open again brings it back.
- [ ] Goals made before this version keep their saved amount, get an icon from their name, and have no month until you set one in Edit.
- [ ] Account balances: set an opening balance, record a transfer. Balances change, Home's totals do not.

### E. Reports and Home
- [ ] Reports tab: month arrows work; tap a bar in the 6-month chart to see its amounts.
- [ ] Home: ‹ › change the month; "Coming up" shows pending items for the current month.

### F. Reminders and backup
- [ ] Reminders: turn one on, allow notifications. Set a time two minutes ahead: the notification arrives.
- [ ] Backup → Save a backup: the share sheet opens. Save it somewhere.
- [ ] Restore: pick that file. Your data is the same afterwards. (Try it after adding one test entry: it should vanish.)

### G. Security
- [ ] Set a PIN. Close the app completely, open it: it asks for the PIN.
- [ ] Wrong PIN 5 times: the app makes you wait. Close and reopen: the wait is still there.
- [ ] Turn on fingerprint, close and reopen: the fingerprint prompt appears; the PIN still works.
- [ ] Put the app in the background for over 30 seconds, return: it locks.

### H. Look and feel
- [ ] Phone in dark mode, app reopened: every screen readable, buttons clear.
- [ ] Phone's largest text size: no text is cut off on Home, Entries, Add, Debts.
- [ ] Android back button: from Add it returns to the previous tab; inside Settings pages it goes up one level.

### J. Added in the second round (undo, split, tags, export, backup, widget, updates)
- [ ] Delete a category, an account, a goal, a recurring item, a transfer, a debt and a debt payment: each deletes at once and shows **Undo**. Tap Undo: it is back exactly as before (a deleted debt comes back with its payments and paid entries).
- [ ] Entries: long-press an entry. Menu offers Copy to today / Delete. Copy to today adds one entry dated today.
- [ ] Edit an entry: Copy to today works; Delete shows Undo, and Undo of a paid debt payment's entry keeps the payment ticked.
- [ ] Goals: Edit changes name and target.
- [ ] Add: tap "Split between categories", give 2,000 as total, 1,500 + 500 as parts. Two entries appear. If the parts do not add up, saving is refused.
- [ ] Add: type a tag (e.g. Amma) and save. Entries shows #Amma, search finds it, Reports shows "By tag".
- [ ] Add: the "Repeat a recent entry" chips fill amount, category, account, note and tag.
- [ ] Settings → Export to Excel (CSV): share it to yourself, open in Excel/Sheets. Rupee amounts and notes look right.
- [ ] Backup → Choose a backup folder (a Google Drive or Downloads folder): "Back up now" puts a file there. Open the app the next day: a new file appears; only the newest 7 stay.
- [ ] New phone: install on another phone (or after clearing app data): the Welcome screen offers "Restore from my old phone's backup". Restore with a saved file: all data appears.
- [ ] Home screen: long-press, Widgets, Kanakku, "Left this month". It shows this month's left amount; after adding an entry and leaving the app it updates. With a PIN set, it says "Locked".
- [ ] Settings → About and updates: shows the version. "Check for updates" says you have the latest version (after an update is published, it downloads it).
- [ ] The app icon is a blue square with a white rupee sign, the app is named "Kanakku", and the splash screen shows the rupee mark (light and dark).

### K. Google Drive backup (needs the one-time setup in docs/GOOGLE_DRIVE_SETUP.md)
- [ ] Settings → Backup and restore → Connect Google Drive: pick an account, allow it. It says "Connected" and shows the account and today's date as the last cloud backup.
- [ ] drive.google.com → Settings → Manage apps shows Kanakku using a little hidden data.
- [ ] Add an entry, close the app, turn the phone's date forward a day (or wait), open the app: Last cloud backup becomes the new date.
- [ ] Turn on airplane mode, tap Back up to Google Drive now: "No internet connection." and nothing breaks.
- [ ] Restore from Google Drive on the same phone: asks to replace, then data is back.
- [ ] Clear app data (or use a second phone): the Welcome screen's "Restore from Google Drive" signs in and restores everything.
- [ ] Disconnect: Last backup line disappears; copies stay in Drive. Delete my cloud backups: Manage apps no longer lists data.
- [ ] Settings → Privacy → Delete all my data: signs out of Google; reconnecting asks for the account again.

### L. Split bills, year in review, bank SMS
- [ ] Add: expense 2,000, Food, tap "Split with friends", add Priya and Ravi, Equal shares. Save split. Entries shows only your share (668); Debts → Owed to me lists Priya 666 and Ravi 666.
- [ ] Debts → Owed to me → Split a bill opens Add with friends ready. "I paid only for them" saves no expense for you. "Type amounts" refuses to save when the shares don't add up.
- [ ] Owed to me → a friend from a split: the detail shows "Split of ..." with your share and each friend's status. Deleting the expense keeps the friends' debts.
- [ ] Reports → Summary cards → Year: the card shows the year, "since <month>" if you started mid-year, "so far" for this year, the 12-month bars, top categories and best month. Share as picture and as text.
- [ ] 1 to 14 January: Home shows "Your <last year> in review is ready". Opening it once hides it.
- [ ] Add → Paste a bank SMS: paste a real debit SMS. Amount, note (shop name), date and category fill in; the green line says what was read. Save, paste the same SMS again: a warning says an entry of that amount on that day is already saved.
- [ ] Paste a credit (salary) SMS: the form switches to Income. Paste a balance-only or OTP message: it says it could not find an amount.
- [ ] Choose an account after an SMS fill and save. The next SMS from the same card number picks that account by itself.
- [ ] Messages app: long-press a bank SMS → Share → Kanakku. Kanakku opens Add with the SMS read and the form filled. Try it with Kanakku closed, open in the background, and locked with a PIN (it fills after unlocking).

### M. Statement import, spending alerts, receipt photos, Tamil
- [ ] Bank website → download a statement as CSV (Excel files: open and "Save as CSV" first). Settings → Import bank statement → choose it. The list shows each transaction with a guessed name and category; ones already in Kanakku are marked and unticked; totals and balance lines are skipped.
- [ ] Change one category: other rows from the same shop change too. Pick the account, untick a row, Import. The toast says how many; tap Undo at once and they are gone. Import again and keep them.
- [ ] Settings → Reminders → Spending alerts is on. Set a Food budget, then add Food expenses until it passes 80%, then 100%: each time the save message warns and a notification arrives (once per level per month).
- [ ] Add one expense much bigger than usual in a category with some history (at least ₹1,000 and about 3× the usual): "Bigger than usual" warning and notification. Turn Spending alerts off: no more warnings.
- [ ] Add → Add receipt photo → Camera (allow the camera) and Gallery. Save: Entries shows a small camera mark. Edit the entry → tap the photo to see it full size → Replace → Remove (asks first).
- [ ] Receipt photos are not in backup files. After restoring a backup on a new phone, the entry says the photo is not on this phone.
- [ ] Settings → Appearance → தமிழ் → Apply and restart. Walk every tab: text is in Tamil, nothing overlaps or is cut in half, amounts and dates read right. Category and account names stay as you typed them. Switch back to English.
- [ ] On a new install (or a test phone with no data): Settings → Try with sample data. Every tab and Settings section (budgets, bills, goals, recurring, debts, owed to me, reports, year card) shows filled-in data, nothing dated in the future. Settings → Remove sample data empties it again; PIN, theme and language stay. On a phone that already has your data the option does not appear.

### I. If something breaks
- The app shows **"Something went wrong"** with buttons: **Share a copy of my data** first, then try again.
- After a crash, Home shows "The app stopped unexpectedly" with the error text. Send that text to whoever helps.
- Do not uninstall the app until you have a saved backup file somewhere outside the phone.
