import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { Button } from '../components/ui';
import { restoreFromFolder } from '../autobackup';
import { restoreFromDrive } from '../drive';
import { applyDueRecurring, importAll, markWelcomed } from '../db';
import { todayIso } from '../format';
import { colors } from '../theme';
import { tr } from '../i18n';

// Shown only the first time the app opens on a phone. Lets a new phone pick up where the old one left off.
export default function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);

  const restore = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/*', '*/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    setBusy(true);
    try {
      const err = importAll(await new File(picked.assets[0].uri).text());
      if (err) {
        Alert.alert(tr('Restore failed'), err);
        return;
      }
      applyDueRecurring(todayIso());
      markWelcomed();
      onDone();
    } catch {
      Alert.alert(tr('Restore failed'), tr('The file could not be read.'));
    } finally {
      setBusy(false);
    }
  };

  const restoreFolder = async () => {
    setBusy(true);
    try {
      const err = await restoreFromFolder();
      if (err) {
        Alert.alert(tr('Restore failed'), err);
        return;
      }
      applyDueRecurring(todayIso());
      markWelcomed();
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const restoreCloud = async () => {
    setBusy(true);
    try {
      const err = await restoreFromDrive();
      if (err) {
        Alert.alert(tr('Restore failed'), err);
        return;
      }
      applyDueRecurring(todayIso());
      markWelcomed();
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const fresh = () => {
    markWelcomed();
    onDone();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{tr('Welcome to Kanakku')}</Text>
      <Text style={styles.meta}>{tr('Your data stays on this phone. Is this a new phone?')}</Text>
      <Button title={tr('Restore from my old phone\'s backup')} onPress={restore} disabled={busy} />
      <Text style={styles.meta}>
        {tr('On the old phone open Settings, Backup and restore, then Save a backup and send the file to yourself (Google Drive, WhatsApp or email). On this phone download that file, then tap the button above and choose it.')}</Text>
      {Platform.OS === 'android' ? <>
        <Button title={tr('Restore from Google Drive')} onPress={() => void restoreCloud()} disabled={busy} />
        <Text style={styles.meta}>{tr('Sign in with the Google account you used for the cloud backup on your old phone.')}</Text>
      </> : null}
      <Button title={tr('Restore from my backup folder')} variant="secondary" onPress={() => void restoreFolder()} disabled={busy} />
      <Text style={styles.meta}>{tr('If the old phone saved automatic backups to a folder (for example one synced to Google Drive), choose that folder and the newest backup is restored.')}</Text>
      <Button title={tr('Start fresh')} variant="secondary" onPress={fresh} disabled={busy} />
      {busy ? <ActivityIndicator color={colors.accent} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24, paddingTop: 80, gap: 12 },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted, lineHeight: 21 },
});
