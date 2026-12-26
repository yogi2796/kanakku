import * as Notifications from 'expo-notifications';
import { Directory, Paths } from 'expo-file-system';
import { deleteAllData } from './db';
import { signOutQuietly } from './drive';
import { clearLastCrash } from './crash';
import { removePin } from './pin';
import { refreshWidget } from './widget/refresh';

// Removes everything the app keeps on this phone: the database, PIN, scheduled reminders, safety copies and the
// last-crash note, and signs out of Google. Backup files the person saved elsewhere (Drive, Downloads, a chosen folder) are theirs and
// are not touched; the Backup screen has a separate button to delete the copies in their Google Drive.
export async function deleteEverything(): Promise<void> {
  deleteAllData();
  await signOutQuietly(); // forgets the Google account on this phone; copies already in Google Drive stay
  await removePin();
  clearLastCrash();
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // no notification permission means nothing was scheduled
  }
  try {
    const safety = new Directory(Paths.document, 'safety');
    if (safety.exists) safety.delete();
  } catch {
    // an unremovable safety folder only holds old copies of data that is already gone from the database
  }
  refreshWidget();
}
