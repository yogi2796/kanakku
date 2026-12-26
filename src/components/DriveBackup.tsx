import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { Button } from './ui';
import { backupToDrive, connectDrive, disconnectDrive, driveStatus, restoreFromDrive } from '../drive';
import { colors } from '../theme';
import { tr } from '../i18n';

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
      Alert.alert(err ? tr('Google Drive') : doneTitle, err ?? doneText);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => (await connectDrive()) ?? (await backupToDrive(true)), 'Connected', 'Your data was saved to Google Drive. A new copy is saved the first time you open the app each day.');

  const restore = () =>
    Alert.alert(tr('Replace all data?'), tr('The newest Google Drive backup replaces everything in the app now. This cannot be undone.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Restore'), style: 'destructive', onPress: () => void run(restoreFromDrive, 'Restored', 'Your data is back. Switch tabs to see it.') },
    ]);

  const disconnect = () =>
    Alert.alert(tr('Disconnect Google Drive?'), tr('Automatic cloud backup stops. Copies already in your Drive stay there unless you delete them.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Disconnect'), onPress: () => void run(() => disconnectDrive(false), 'Disconnected', 'Google Drive backup is off.') },
    ]);

  const wipeCloud = () =>
    Alert.alert(tr('Delete cloud backups?'), tr('Every Kanakku backup in your Google Drive is deleted and the app disconnects. Your data on this phone is not touched.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Delete'), style: 'destructive', onPress: () => void run(() => disconnectDrive(true), 'Deleted', 'The cloud backups were deleted and Google Drive backup is off.') },
    ]);

  return (
    <>
      <Text style={styles.sub}>{tr('Google Drive backup')}</Text>
      <Text style={styles.meta}>
        {tr('Saves a copy of your data to your own Google Drive once a day. It goes into a hidden app folder that only Kanakku can read, so it does not appear in your Drive files. The newest 7 copies are kept. Needs an internet connection.')}</Text>
      {st.email ? (
        <>
          <Text style={styles.meta}>{tr('Connected as {email}{v}', { email: st.email, v: st.last ? tr('\nLast cloud backup: {last}', { last: st.last }) : tr('\nNo cloud backup yet.') })}</Text>
          {st.error ? <Text style={[styles.meta, { color: colors.expense }]}>{st.error}</Text> : null}
          <Button title={tr('Back up to Google Drive now')} onPress={() => void run(() => backupToDrive(true), 'Saved', 'Your data was saved to Google Drive.')} disabled={busy} />
          <Button title={tr('Restore from Google Drive')} variant="secondary" onPress={restore} disabled={busy} />
          <Button title={tr('Disconnect')} variant="secondary" onPress={disconnect} disabled={busy} />
          <Button title={tr('Delete my cloud backups')} variant="danger" onPress={wipeCloud} disabled={busy} />
        </>
      ) : (
        <>
          <Button title={tr('Connect Google Drive')} onPress={() => void connect()} disabled={busy} />
          <Button title={tr('Restore from Google Drive')} variant="secondary" onPress={restore} disabled={busy} />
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
