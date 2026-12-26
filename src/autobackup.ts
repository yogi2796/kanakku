import { Directory, File } from 'expo-file-system';
import { exportAll, getSetting, importAll, setSetting } from './db';
import { todayIso } from './format';
import { AUTO_PREFIX, autoBackupDue, autoFileName, namesToDelete, newestName } from './autobackupLogic';
import { tr } from './i18n';

// Automatic backup: once a day, on opening the app, a copy of all data is written into a folder you chose
// (for example a Google Drive or Dropbox folder, or Downloads). Only the newest 7 copies are kept.

export interface AutoBackupStatus { folder: string | null; last: string | null; error: string | null }

export function autoBackupStatus(): AutoBackupStatus {
  const uri = getSetting('auto_backup_uri');
  return {
    folder: uri ? decodeURIComponent(uri).split(/[/:]/).filter(Boolean).pop() ?? 'Chosen folder' : null,
    last: getSetting('auto_backup_last'),
    error: getSetting('auto_backup_error'),
  };
}

// Lets the user pick a folder; the app keeps permission to write there.
export async function chooseBackupFolder(): Promise<string | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    setSetting('auto_backup_uri', dir.uri);
    setSetting('auto_backup_error', '');
    setSetting('auto_backup_last', ''); // write one at the next opportunity
    return null;
  } catch {
    return tr('No folder was chosen.');
  }
}

export function stopAutoBackup(): void {
  setSetting('auto_backup_uri', '');
  setSetting('auto_backup_error', '');
}

// Returns an error text, or null (success, or nothing to do).
export function writeAutoBackup(force = false): string | null {
  const uri = getSetting('auto_backup_uri');
  if (!uri) return null;
  const today = todayIso();
  if (!force && !autoBackupDue(today, getSetting('auto_backup_last') || null)) return null;
  try {
    const dir = new Directory(uri);
    const name = autoFileName(today);
    for (const x of dir.list()) {
      if (x instanceof File && x.name.startsWith(name.replace('.json', ''))) x.delete(); // replace today's earlier copy
    }
    const file = dir.createFile(name, 'application/json');
    file.writeSync(exportAll());
    const files = dir.list().filter((x): x is File => x instanceof File);
    const doomed = new Set(namesToDelete(files.map((f) => f.name)));
    for (const f of files) {
      if (!doomed.has(f.name)) continue;
      try {
        f.delete();
      } catch {
        // an old copy that cannot be removed is harmless
      }
    }
    setSetting('auto_backup_last', today);
    setSetting('last_backup', today);
    setSetting('auto_backup_error', '');
    return null;
  } catch {
    const msg = 'The backup folder could not be written to. Choose the folder again.';
    setSetting('auto_backup_error', msg);
    return msg;
  }
}

// Lets the person pick the folder that holds the automatic backups (for example on a new phone) and restores the newest one.
// Returns an error text, or null when the data was restored.
export async function restoreFromFolder(): Promise<string | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return tr('No folder was chosen.');
  }
  try {
    const files = dir.list().filter((x): x is File => x instanceof File);
    const newest = newestName(files.map((f) => f.name));
    if (!newest) return tr('No automatic backup ({AUTOPREFIX}...json) was found in that folder.', { AUTOPREFIX: AUTO_PREFIX });
    const file = files.find((f) => f.name === newest)!;
    return importAll(await file.text());
  } catch {
    return tr('The backup in that folder could not be read.');
  }
}
