import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { exportAll, getSetting, importAll, setSetting } from './db';
import { DRIVE_PREFIX, DRIVE_SCOPE, DriveFile, driveFileName, driveFilesToDelete, httpErrorMessage, multipartBody, newestDriveFile } from './driveLogic';
import { todayIso } from './format';
import { tr } from './i18n';

// Backup to the person's own Google Drive, in the hidden app-data folder that only this app can read.
// Nothing leaves the phone until they connect an account. Settings used: drive_email, drive_last, drive_error.

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';

class DriveHttpError extends Error {
  constructor(public status: number) {
    super(`Drive HTTP ${status}`);
  }
}

let configured = false;
function configure(): void {
  if (configured) return;
  GoogleSignin.configure({ scopes: [DRIVE_SCOPE] });
  configured = true;
}

function friendly(e: unknown): string {
  if (e instanceof DriveHttpError) return httpErrorMessage(e.status);
  if (isErrorWithCode(e)) {
    if (e.code === statusCodes.SIGN_IN_CANCELLED) return tr('Sign-in was cancelled.');
    if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return tr('Google Play services are missing or out of date on this phone.');
    if (String(e.code) === '10' || /DEVELOPER_ERROR/i.test(e.message)) {
      return tr('Google sign-in is not set up for this version of the app (the app signing key is not registered in Google Cloud).');
    }
    if (String(e.code) === '7' || /network/i.test(e.message)) return tr('No internet connection.');
  }
  if (e instanceof TypeError) return tr('No internet connection.'); // how fetch reports an unreachable network
  return tr('Google Drive could not be reached. Try again later.');
}

export function driveAccount(): string | null {
  return getSetting('drive_email') || null;
}

export function driveStatus(): { email: string | null; last: string | null; error: string | null } {
  return { email: driveAccount(), last: getSetting('drive_last') || null, error: getSetting('drive_error') || null };
}

// Signs in and asks for permission to use the hidden app-data folder. Returns an error text, or null.
export async function connectDrive(): Promise<string | null> {
  try {
    configure();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return tr('Sign-in was cancelled.');
    let user = res.data;
    if (!user.scopes.includes(DRIVE_SCOPE)) {
      const added = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
      if (!added || added.type !== 'success' || !added.data.scopes.includes(DRIVE_SCOPE)) {
        return tr('Permission to store backups in Google Drive was not given.');
      }
      user = added.data;
    }
    setSetting('drive_email', user.user.email);
    setSetting('drive_error', '');
    return null;
  } catch (e) {
    return friendly(e);
  }
}

// One authorised web request. A rejected token is cleared and the request is tried once more with a fresh one.
async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  configure();
  const { accessToken } = await GoogleSignin.getTokens();
  const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401 && retry) {
    await GoogleSignin.clearCachedAccessToken(accessToken);
    return call(url, init, false);
  }
  if (!res.ok) throw new DriveHttpError(res.status);
  return res;
}

async function listFiles(): Promise<DriveFile[]> {
  const q = encodeURIComponent(`name contains '${DRIVE_PREFIX}'`);
  const fields = encodeURIComponent('files(id,name)');
  const res = await call(`${FILES}?spaces=appDataFolder&q=${q}&pageSize=100&fields=${fields}`);
  const body = (await res.json()) as { files?: DriveFile[] };
  return body.files ?? [];
}

async function removeFile(id: string): Promise<void> {
  try {
    await call(`${FILES}/${id}`, { method: 'DELETE' });
  } catch {
    // an old copy that cannot be removed is harmless
  }
}

let running = false;

// Uploads today's backup. Without `force` it does nothing unless connected and not yet done today.
// Returns an error text, or null (success, or nothing to do).
export async function backupToDrive(force = false): Promise<string | null> {
  if (!driveAccount() || running) return null;
  const today = todayIso();
  if (!force && getSetting('drive_last') === today) return null;
  running = true;
  try {
    const existing = await listFiles();
    const name = driveFileName(today);
    const boundary = `kanakku${Date.now()}`;
    await call(UPLOAD, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody(name, exportAll(), boundary),
    });
    // The new copy is safe in Drive before any older one is removed.
    for (const old of driveFilesToDelete(existing, name)) await removeFile(old.id);
    setSetting('drive_last', today);
    setSetting('last_backup', today);
    setSetting('drive_error', '');
    return null;
  } catch (e) {
    const msg = friendly(e);
    setSetting('drive_error', msg);
    return msg;
  } finally {
    running = false;
  }
}

// Restores the newest cloud backup, signing in first when this phone is not connected yet (a new phone).
// Returns an error text, or null when the data was restored.
export async function restoreFromDrive(): Promise<string | null> {
  try {
    configure();
    if (!driveAccount() || !GoogleSignin.hasPreviousSignIn()) {
      const err = await connectDrive();
      if (err) return err;
    }
    const newest = newestDriveFile(await listFiles());
    if (!newest) return tr('No backup was found in this Google account.');
    const res = await call(`${FILES}/${newest.id}?alt=media`);
    return importAll(await res.text());
  } catch (e) {
    return friendly(e);
  }
}

// Signs out of Google on this phone. Cloud copies stay unless `deleteCloudCopies` is true.
// Returns an error text (and stays connected) if the cloud copies could not be deleted.
export async function disconnectDrive(deleteCloudCopies: boolean): Promise<string | null> {
  try {
    if (deleteCloudCopies && driveAccount()) {
      for (const f of await listFiles()) await call(`${FILES}/${f.id}`, { method: 'DELETE' });
    }
  } catch (e) {
    return friendly(e);
  }
  await signOutQuietly(deleteCloudCopies);
  setSetting('drive_email', '');
  setSetting('drive_last', '');
  setSetting('drive_error', '');
  return null;
}

// Used by Delete all my data: forget the Google account on this phone without touching cloud copies.
export async function signOutQuietly(revoke = false): Promise<void> {
  try {
    configure();
    if (revoke) await GoogleSignin.revokeAccess();
    await GoogleSignin.signOut();
  } catch {
    // not signed in, or no network: nothing to undo
  }
}
