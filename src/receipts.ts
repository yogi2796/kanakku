import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

// Receipt photos are copied into the app's own folder; the entry keeps the file's address.
// They stay on this phone: backups hold the entries, not the photos.

const folder = () => new Directory(Paths.document, 'receipts');

export type PickResult = { uri: string } | { error: string } | null; // null: the person cancelled

/** Takes a photo or picks one from the gallery. Returns a temporary address until saveReceipt. */
export async function pickReceipt(source: 'camera' | 'gallery'): Promise<PickResult> {
  try {
    if (source === 'camera') {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return { error: 'The camera is blocked for Kanakku. Allow it in Android settings, or pick a photo from the gallery.' };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true };
    const r = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (r.canceled || !r.assets?.length) return null;
    return { uri: r.assets[0].uri };
  } catch {
    return { error: 'Could not open the camera or gallery.' };
  }
}

/** Copies a picked photo into the app's receipts folder and returns its lasting address. */
export function saveReceipt(tempUri: string, entryId: number): string {
  const dir = folder();
  if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
  const ext = (/\.(jpe?g|png|webp|heic)$/i.exec(tempUri)?.[1] ?? 'jpg').toLowerCase();
  const dest = new File(dir, `entry-${entryId}-${Date.now()}.${ext}`);
  new File(tempUri).copy(dest);
  return dest.uri;
}

export function deleteReceiptFile(uri: string | null): void {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

export function receiptExists(uri: string | null): boolean {
  if (!uri) return false;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** Deletes photos no entry points at any more (entry deleted). Run at start, after any undo is over. */
export function cleanupReceipts(inUse: string[]): void {
  try {
    const dir = folder();
    if (!dir.exists) return;
    // Compared by file name, so a different way of writing the same address never deletes a photo in use.
    const names = new Set(inUse.map((u) => decodeURIComponent(u.split('/').pop() ?? '')));
    for (const x of dir.list()) if (x instanceof File && x.name.startsWith('entry-') && !names.has(x.name)) x.delete();
  } catch {
    // not important enough to stop the app
  }
}
