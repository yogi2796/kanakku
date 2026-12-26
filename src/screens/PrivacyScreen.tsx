import React, { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import * as Updates from 'expo-updates';
import Shell from '../components/Shell';
import { Button } from '../components/ui';
import { FEEDBACK_EMAIL } from '../config';
import { deleteEverything } from '../privacy';
import { colors } from '../theme';
import { tr } from '../i18n';

// What the app does with your data, and a way to erase all of it.
export default function PrivacyScreen({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);

  const wipe = async () => {
    setBusy(true);
    try {
      await deleteEverything();
    } catch {
      setBusy(false);
      Alert.alert(tr('Could not delete'), tr('Something went wrong. Nothing more was changed. Close the app, open it again and try once more.'));
      return;
    }
    if (Updates.isEnabled) {
      try {
        await Updates.reloadAsync();
        return;
      } catch {
        // fall through to the message below
      }
    }
    setBusy(false);
    Alert.alert(tr('All data deleted'), tr('Close the app and open it again to start fresh.'));
  };

  const confirm = () =>
    Alert.alert(
      tr('Delete all data?'),
      tr('This erases every entry, debt, goal, budget, setting, the PIN and reminders from this phone. It cannot be undone. Backup files you saved elsewhere are not deleted.'),
      [
        { text: tr('Cancel'), style: 'cancel' },
        {
          text: tr('Delete everything'),
          style: 'destructive',
          onPress: () =>
            Alert.alert(tr('Are you sure?'), tr('Last chance: save a backup first if you may want this data again.'), [
              { text: tr('Cancel'), style: 'cancel' },
              { text: tr('Yes, delete'), style: 'destructive', onPress: () => void wipe() },
            ]),
        },
      ],
    );

  return (
    <Shell title={tr('Privacy and your data')} onBack={onBack}>
      <Text style={styles.sub}>{tr('Your data stays on this phone')}</Text>
      <Text style={styles.meta}>
        {tr('There is no account and no sign-in. Your entries, debts, goals and settings are stored only in the app\'s private storage on this phone. The app has no ads, no analytics and does not send your data to anyone.')}</Text>

      <Text style={styles.sub}>{tr('What goes over the internet')}</Text>
      <Text style={styles.meta}>
        {tr('The check for app updates (About and updates), which only asks whether a newer version exists. And, only if you turn it on, Google Drive backup: a copy of your data is sent to your own Google Drive, into a hidden folder only this app can read. Nothing is sent to us or anyone else.')}</Text>

      <Text style={styles.sub}>{tr('What you decide to share')}</Text>
      <Text style={styles.meta}>
        {tr('Backups and spreadsheet exports are files you create and send yourself (Google Drive, WhatsApp, email). Once a file leaves the app, its privacy depends on where you put it. The automatic backup writes into the folder you choose.')}</Text>

      <Text style={styles.sub}>{tr('Permissions')}</Text>
      <Text style={styles.meta}>
        {tr('Notifications for reminders, fingerprint or face unlock if you turn on the PIN lock, and your Google account if you turn on Drive backup. Each is optional.')}</Text>

      <Text style={styles.sub}>{tr('Lost phone')}</Text>
      <Text style={styles.meta}>
        {tr('Because nothing is stored online, a lost or reset phone loses your data unless you saved a backup. Use Backup and restore, and turn on the automatic backup to a cloud-synced folder.')}</Text>

      <Text style={styles.sub}>{tr('Questions')}</Text>
      <Text style={styles.meta}>{tr('Write to {FEEDBACKEMAIL}.', { FEEDBACKEMAIL: FEEDBACK_EMAIL })}</Text>

      <Text style={styles.sub}>{tr('Delete all my data')}</Text>
      <Text style={styles.meta}>{tr('Erases everything this app stores on this phone, signs out of Google, and returns the app to a new install. Uninstalling the app does the same. Copies already saved in your Google Drive are not deleted by this; delete them first in Backup and restore, Google Drive backup.')}</Text>
      <Button title={tr('Delete all my data')} variant="danger" onPress={confirm} disabled={busy} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 14, fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
});
