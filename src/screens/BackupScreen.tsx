import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import Shell from '../components/Shell';
import DriveBackup from '../components/DriveBackup';
import { Button } from '../components/ui';
import { exportAll, importAll, setSetting } from '../db';
import { autoBackupStatus, chooseBackupFolder, restoreFromFolder, stopAutoBackup, writeAutoBackup } from '../autobackup';
import { todayIso } from '../format';
import { listSafetyCopies, shareFile } from '../safety';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

export default function BackupScreen({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [copies] = useState(listSafetyCopies);
  const [auto, setAuto] = useState(autoBackupStatus);

  const pickFolder = async () => {
    const err = await chooseBackupFolder();
    if (err) return Alert.alert(tr('No folder'), err);
    const fail = writeAutoBackup(true);
    setAuto(autoBackupStatus());
    Alert.alert(fail ? tr('Folder not usable') : tr('Automatic backup is on'), fail ?? tr('A backup was just saved there. A new one is saved the first time you open the app each day; the newest 7 are kept.'));
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const file = new File(Paths.cache, `Kanakku-backup-${todayIso()}.json`);
      if (file.exists) file.delete();
      file.create();
      await file.write(exportAll());
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(tr('Cannot share'), tr('Sharing is not available on this device.'));
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup' });
      setSetting('last_backup', todayIso());
    } catch {
      Alert.alert(tr('Backup failed'), tr('The backup file could not be created.'));
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/*', '*/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    const uri = picked.assets[0].uri;
    Alert.alert(tr('Replace all data?'), tr('Everything in the app now is replaced by the backup. This cannot be undone.'), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Restore'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const text = await new File(uri).text();
            const err = importAll(text);
            Alert.alert(err ? tr('Restore failed') : tr('Restored'), err ?? tr('Your data is back. Switch tabs to see it.'));
          } catch {
            Alert.alert(tr('Restore failed'), tr('The file could not be read.'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const doRestoreFolder = () =>
    Alert.alert(tr('Replace all data?'), tr('You will choose the folder that holds your automatic backups. The newest backup in it replaces everything in the app now. This cannot be undone.'), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Choose folder'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const err = await restoreFromFolder();
            Alert.alert(err ? tr('Restore failed') : tr('Restored'), err ?? tr('Your data is back. Switch tabs to see it.'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Shell title={tr('Backup and restore')} onBack={onBack}>
      <Text style={styles.meta}>
        {tr('Your data lives only on this phone. Save a backup now and then to Google Drive, WhatsApp or email yourself, so a lost or reset phone does not lose everything.')}</Text>
      <Button title={tr('Save a backup')} onPress={doExport} disabled={busy} />
      <Button title={tr('Restore from a backup file')} variant="secondary" onPress={doRestore} disabled={busy} />
      <Button title={tr('Restore newest backup from a folder')} variant="secondary" onPress={doRestoreFolder} disabled={busy} />
      {busy ? <ActivityIndicator color={colors.accent} /> : null}

      {Platform.OS === 'android' ? <DriveBackup /> : null}

      {Platform.OS === 'android' ? <>
      <Text style={styles.sub}>{tr('Automatic daily backup')}</Text>
      <Text style={styles.meta}>
        {tr('Choose a folder, ideally one that Google Drive or another cloud app syncs. The app saves a backup there by itself every day.')}</Text>
      {auto.folder ? (
        <>
          <Text style={styles.meta}>{tr('Folder: {folder}{v}', { folder: auto.folder, v: auto.last ? tr('\nLast backup: {last}', { last: auto.last }) : '' })}</Text>
          {auto.error ? <Text style={[styles.meta, { color: colors.expense }]}>{auto.error}</Text> : null}
          <Button title={tr('Back up now')} variant="secondary" onPress={() => { const e = writeAutoBackup(true); setAuto(autoBackupStatus()); if (e) Alert.alert(tr('Backup failed'), e); }} />
          <Button title={tr('Change folder')} variant="secondary" onPress={() => void pickFolder()} />
          <Button title={tr('Turn off')} variant="secondary" onPress={() => { stopAutoBackup(); setAuto(autoBackupStatus()); }} />
        </>
      ) : (
        <Button title={tr('Choose a backup folder')} onPress={() => void pickFolder()} />
      )}
      </> : null}

      <Text style={styles.sub}>{tr('Moving to a new phone')}</Text>
      <Text style={styles.meta}>
        {tr('1. Here, tap Save a backup and send the file to yourself.')}{'\n'}{tr('2. Install the app on the new phone and open it.')}{'\n'}{tr('3. On the welcome screen tap Restore from my old phone\'s backup and choose the file.')}{'\n'}{tr('If the app is already set up on the new phone, use Restore from a backup file above instead.')}</Text>

      {copies.length > 0 ? (
        <>
          <Text style={styles.sub}>{tr('Automatic safety copies')}</Text>
          <Text style={styles.meta}>
            {tr('Saved by the app just before it upgraded your data. Keep the newest until you are sure everything is fine. To use one, share it to yourself and restore it with the button above.')}</Text>
          {copies.map((c) => (
            <Button key={c.name} title={tr('Share {slice}', { slice: c.name.replace('safety-copy-', '').slice(0, 16) })} variant="secondary" onPress={() => void shareFile(c.uri)} />
          ))}
        </>
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 18, fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  btn: { backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  alt: { backgroundColor: colors.line },
  btnText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
