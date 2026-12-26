import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { Button } from './ui';
import { backupToDrive, connectDrive, disconnectDrive, driveStatus, restoreFromDrive } from '../drive';
import { colors } from '../theme';

// The "Google Drive backup" block of the Backup screen.
export default function DriveBackup() {
  const [st, setSt] = useState(driveStatus);
  const [busy, setBusy] = useState(false);
  const refresh = () => setSt(driveStatus());

  const run = async (job: () => Promise<string | null>, doneTitle: string, doneText: string) => {
    setBusy(true);
    try {
      const err = await job();
      refresh();
      Alert.alert(err ? 'Google Drive' : doneTitle, err ?? doneText);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => (await connectDrive()) ?? (await backupToDrive(true)), 'Connected', 'Your data was saved to Google Drive. A new copy is saved the first time you open the app each day.');

  const restore = () =>
    Alert.alert('Replace all data?', 'The newest Google Drive backup replaces everything in the app now. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', style: 'destructive', onPress: () => void run(restoreFromDrive, 'Restored', 'Your data is back. Switch tabs to see it.') },
    ]);

  const disconnect = () =>
    Alert.alert('Disconnect Google Drive?', 'Automatic cloud backup stops. Copies already in your Drive stay there unless you delete them.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', onPress: () => void run(() => disconnectDrive(false), 'Disconnected', 'Google Drive backup is off.') },
    ]);

  const wipeCloud = () =>
    Alert.alert('Delete cloud backups?', 'Every Kanakku backup in your Google Drive is deleted and the app disconnects. Your data on this phone is not touched.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run(() => disconnectDrive(true), 'Deleted', 'The cloud backups were deleted and Google Drive backup is off.') },
    ]);

  return (
    <>
      <Text style={styles.sub}>Google Drive backup</Text>
      <Text style={styles.meta}>
        Saves a copy of your data to your own Google Drive once a day. It goes into a hidden app folder that only Kanakku can read, so it does not
        appear in your Drive files. The newest 7 copies are kept. Needs an internet connection.
      </Text>
      {st.email ? (
        <>
          <Text style={styles.meta}>Connected as {st.email}{st.last ? `\nLast cloud backup: ${st.last}` : '\nNo cloud backup yet.'}</Text>
          {st.error ? <Text style={[styles.meta, { color: colors.expense }]}>{st.error}</Text> : null}
          <Button title="Back up to Google Drive now" onPress={() => void run(() => backupToDrive(true), 'Saved', 'Your data was saved to Google Drive.')} disabled={busy} />
          <Button title="Restore from Google Drive" variant="secondary" onPress={restore} disabled={busy} />
          <Button title="Disconnect" variant="secondary" onPress={disconnect} disabled={busy} />
          <Button title="Delete my cloud backups" variant="danger" onPress={wipeCloud} disabled={busy} />
        </>
      ) : (
        <>
          <Button title="Connect Google Drive" onPress={() => void connect()} disabled={busy} />
          <Button title="Restore from Google Drive" variant="secondary" onPress={restore} disabled={busy} />
        </>
      )}
      {busy ? <ActivityIndicator color={colors.accent} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 18, fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
});
