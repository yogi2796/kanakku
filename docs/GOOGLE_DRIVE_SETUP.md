# Google Drive backup: one-time Google Cloud setup

The app code is done. For sign-in to work, Google must know your app. This takes about 15 minutes and costs nothing. Until it is done, "Connect Google Drive" shows "Google sign-in is not set up for this version of the app".

The app asks for one permission only: `https://www.googleapis.com/auth/drive.appdata`. It gives access to a hidden folder that only this app can read, never to the person's other Drive files. As far as I know it is not a "sensitive" scope, so Google's app verification should not be needed. Check this on the consent screen in step 3, which lists the scope's type.

## 1. Get the signing key fingerprint (SHA-1)
Google identifies your app by its package name plus the SHA-1 of the key that signed the APK.
```
npx eas-cli@latest credentials --platform android
```
Pick the build profile, then the keystore, and read the **SHA1 Fingerprint**. If no keystore exists yet, run one `production` build first (it creates and stores the keystore).

## 2. Create the project and turn on the Drive API
1. Go to https://console.cloud.google.com and create a project named Kanakku.
2. APIs and services, Library, search "Google Drive API", Enable.

## 3. Consent screen
1. APIs and services, OAuth consent screen (Google Auth platform), choose **External**.
2. App name Kanakku, support email and developer contact email.
3. Scopes: add `.../auth/drive.appdata` (shown as "See, create and delete its own configuration data in your Google Drive").
4. **Publish the app** (status "In production"). While it stays in "Testing" only the test users you list can sign in (maximum 100) and their sign-in expires after 7 days.

## 4. Create the Android OAuth client
APIs and services, Credentials, Create credentials, OAuth client ID, type **Android**:
- Package name: `com.yogeswaran.incometracker`
- SHA-1: the value from step 1

If you later publish through Google Play with Play App Signing, add a second Android client with the SHA-1 of Play's app signing key.

No Web client ID, no `google-services.json` and no server are needed, because the app only reads an access token on the phone.

## 5. Build and test
This adds native code, so a new APK is required (the app version is now 1.1.0, so over-the-air updates never reach old 1.0.0 builds):
```
npx eas-cli@latest build --platform android --profile production
```
Install it, then Settings, Backup and restore, Connect Google Drive. After it succeeds, open drive.google.com, Settings, Manage apps: Kanakku shows its hidden data size.
