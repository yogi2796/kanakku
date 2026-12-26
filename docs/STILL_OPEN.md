# Still open

Last updated 2026-12-24. Items are ordered by how much they matter before sharing the APK widely.

## Must do before Google Drive backup works
- Follow docs/GOOGLE_DRIVE_SETUP.md (Google Cloud project, Drive API, consent screen published, Android OAuth client with the signing key SHA-1). Without it the Connect button reports that sign-in is not set up.
- Build a new APK (version 1.1.0 adds native code). Over-the-air updates cannot deliver this.
- Run section K of docs/TESTING.md on a real phone. The Drive code is typechecked and its helper logic is unit-tested, but sign-in and upload have never run.

## Must do by hand before users get the APK
- Download a copy of the EAS signing key and keep it outside the repo (see `docs/RELEASING.md`).
- Test the `production` build on a real phone, including: first run (welcome screen), Delete all my data, Restore newest backup from a folder, Send feedback (opens the email app), PIN lock after a restart.
- Check that choosing a Google Drive folder works for the automatic backup on your phone. Android lets apps pick folders from Drive on some phones and not on others. I could not test this. If it does not work, users need a local folder such as Documents, and a manual copy to Drive.

## Known problems that were already there
- `npx eslint .` reports 13 errors outside the app code: `App.tsx` (missing display name, duplicate imports), `scripts/make-icons.js` and `tests/*` (`Buffer` and `__dirname` not defined). `npx eslint src` is clean.
- Node 20 is outdated for the Expo tools (they ask for 22.13 or newer). Everything still runs.
- The automatic backup files are still named `IncomeTracker-auto-<date>.json`, and the backup file format still carries the tag `IncomeTracker`. This is deliberate: renaming would stop old backups from being found, pruned or restored. Only user-facing text uses the name Kanakku.
- Nothing in this project has been run on a phone yet; checks so far are typecheck, the unit tests (73) and `expo-doctor`.
- The Google sign-in library (free version, v17) uses Google's older sign-in SDK on Android, which Google has deprecated. It still works today. The paid Universal Sign In replacement is not needed for this feature. If Google ever removes the old SDK, switch libraries.
- `npm install` reports 10 audit warnings (3 critical). I did not run `npm audit fix` because it may force breaking upgrades; most come from build tooling, not shipped code, but I have not checked each one.

## Feature gaps from the market comparison (not started)
High impact: automatic capture from bank SMS and UPI notifications; multi-currency and a region setting; search and filters on all entries; receipt photos; PDF monthly report; more languages (Tamil, Hindi).
Medium: split expenses; credit card billing cycles; bill and subscription list; net worth view; spending insights and forecast; category icons and colours.
Low: tax tools, trips or projects, voice entry, bank statement import.

## Done in the release-blocker work
- Personal debts, goals and categories removed from the app (they live in `tests/fixtures/myPlan.json`, and `scripts/make-my-plan-backup.mjs` builds your own restore file).
- Separate `production` build profile and update channel.
- Privacy screen and Delete all my data.
- App name unified to Kanakku in the app and on exported files.
- Feedback button and contact address (ywaran900@gmail.com, set in `src/config.ts`).
- Google Drive backup: connect, daily upload to a hidden Drive folder (newest 7 kept), restore, disconnect, delete cloud copies, restore on the welcome screen.
- Restore from the automatic-backup folder (welcome screen and Settings), and an earlier backup reminder (7 days) when no automatic backup is set up.
