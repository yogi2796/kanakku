// Pure helpers for the Google Drive backup. Kept apart from the network code so they can be tested.

// The "app data" folder is hidden from the person's normal Drive and readable only by this app.
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_PREFIX = 'Kanakku-drive-';
export const DRIVE_KEEP = 7; // newest cloud backups kept

export interface DriveFile { id: string; name: string }

export const driveFileName = (todayIso: string): string => `${DRIVE_PREFIX}${todayIso}.json`;

const own = (files: DriveFile[]): DriveFile[] => files.filter((f) => f.name.startsWith(DRIVE_PREFIX) && f.name.endsWith('.json'));

// The most recent backup (names start with the date, so sorting by name sorts by time).
export function newestDriveFile(files: DriveFile[]): DriveFile | null {
  const sorted = own(files).sort((a, b) => (a.name < b.name ? 1 : -1));
  return sorted[0] ?? null;
}

// Files to remove after `newName` was uploaded: earlier uploads under the same name, and everything past the newest `keep`
// (the new file counts as one of them). Only this app's own files are ever returned.
export function driveFilesToDelete(existing: DriveFile[], newName: string, keep = DRIVE_KEEP): DriveFile[] {
  const mine = own(existing);
  const same = mine.filter((f) => f.name === newName);
  const others = mine.filter((f) => f.name !== newName).sort((a, b) => (a.name < b.name ? 1 : -1));
  return [...same, ...others.slice(Math.max(0, keep - 1))];
}

// The body of a Drive "multipart" upload: JSON metadata, then the file content.
export function multipartBody(name: string, content: string, boundary: string): string {
  const meta = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' });
  return (
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n` +
    `--${boundary}--`
  );
}

// A short, friendly message for a failed Drive web request.
export function httpErrorMessage(status: number): string {
  if (status === 401 || status === 403) {
    return 'Google refused access. Disconnect and connect again. If it keeps failing, the Google Drive API may not be turned on for the app in Google Cloud.';
  }
  if (status === 429 || status >= 500) return 'Google Drive is busy right now. Try again later.';
  return `Google Drive returned an error (${status}).`;
}
