import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SCHEMA_VERSION, setSafetyCopyHook } from './db';

const KEEP = 3; // newest safety copies kept on the phone

function folder(): Directory {
  const dir = new Directory(Paths.document, 'safety');
  if (!dir.exists) dir.create();
  return dir;
}

const nameOf = (f: File) => f.uri.split('/').pop() ?? 'copy.json';

export interface SafetyCopy { name: string; uri: string }

// Newest first. The file names start with the date, so sorting the names sorts by time.
export function listSafetyCopies(): SafetyCopy[] {
  try {
    return folder()
      .list()
      .filter((x): x is File => x instanceof File)
      .map((f) => ({ name: nameOf(f), uri: f.uri }))
      .sort((a, b) => (a.name < b.name ? 1 : -1));
  } catch {
    return [];
  }
}

// Before the database is upgraded, the app saves everything it holds as a file in its own storage.
export function registerSafetyCopies(): void {
  setSafetyCopyHook((json, fromVersion) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = new File(folder(), `safety-copy-${stamp}-v${fromVersion}-to-v${SCHEMA_VERSION}.json`);
    file.create();
    file.writeSync(json);
    for (const old of listSafetyCopies().slice(KEEP)) {
      try {
        new File(old.uri).delete();
      } catch {
        // an old copy that cannot be removed is harmless
      }
    }
  });
}

// Opens the share sheet for a file, so a copy can be sent to Drive, WhatsApp or email.
export async function shareFile(uri: string, mimeType = 'application/json', dialogTitle = 'Save a copy of your data'): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType, dialogTitle });
  return true;
}

// Writes text to a temporary file and shares it.
export async function shareJson(fileName: string, json: string, mimeType = 'application/json', dialogTitle?: string): Promise<boolean> {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
  return shareFile(file.uri, mimeType, dialogTitle);
}
