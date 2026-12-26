# Releasing to other users

Two build profiles, two update channels. They never mix.

| Profile | Channel | Who gets it |
|---|---|---|
| `preview` | `preview` | You (your own phone). Keep using this for your own installs. |
| `production` | `production` | Everyone else. |

An over-the-air update only reaches builds on the same channel and the same `version` in app.json (`runtimeVersion` policy is `appVersion`).

## Version 1.1.0 and Google Drive backup
Version 1.1.0 added a native library (Google sign-in). Builds made before it (1.0.0) can never receive its code over the air, and updates for 1.1.0 never reach 1.0.0 builds, because the runtime version follows `version` in app.json. Everyone, including you, must install a new APK once. Do the Google Cloud setup in docs/GOOGLE_DRIVE_SETUP.md first, or the Connect button will report that sign-in is not set up.

## Build the APK for users
```
npx eas-cli@latest build --platform android --profile production
```
Share the install link or the downloaded APK. Users must allow "install unknown apps".

## Push a fix to users only
```
npx eas-cli@latest update --channel production --message "what changed"
```
Pushing to `--channel preview` reaches only your phone. Never push to `production` without testing on a `production` build first.

## New version number
Bump `version` in app.json for any change that touches native code (a new APK is then required) and add 1 to `android.versionCode` for every APK you publish.

## Signing key (do not lose it)
Let EAS manage the keystore (answer yes the first time). Then download a copy and store it somewhere safe, outside the repo:
```
npx eas-cli@latest credentials --platform android
```
Choose the keystore download option. Without this key you cannot ship an update that installs over your users' app; they would have to uninstall and lose their data.

## Your own plan
Your personal debts and goals are not in the app. To load them on your phone:
```
node scripts/make-my-plan-backup.mjs
```
Send `private/my-plan-backup.json` to the phone, then Restore (welcome screen, or Settings, Backup and restore). The `private/` folder is git-ignored; never share it.
