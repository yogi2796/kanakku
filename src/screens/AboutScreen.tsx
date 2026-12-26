import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text } from 'react-native';
import * as Updates from 'expo-updates';
import Shell from '../components/Shell';
import { Button } from '../components/ui';
import { FEEDBACK_EMAIL } from '../config';
import { SCHEMA_VERSION } from '../db';
import { colors } from '../theme';
import { tr } from '../i18n';

// Shows the version and fetches small app updates over the internet, without installing a new APK.
export default function AboutScreen({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState('');

  const check = async () => {
    setBusy(true);
    setMsg('');
    try {
      const res = await Updates.checkForUpdateAsync();
      if (!res.isAvailable) {
        setMsg('You have the latest version.');
        return;
      }
      await Updates.fetchUpdateAsync();
      setReady(true);
      setMsg('An update was downloaded. Restart the app to use it. Your data is not touched.');
    } catch {
      setMsg('Could not check for updates. Check your internet connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const feedback = async () => {
    const subject = encodeURIComponent(`Kanakku feedback (version ${Updates.runtimeVersion ?? '1.0.0'}, data format ${SCHEMA_VERSION})`);
    try {
      await Linking.openURL(`mailto:${FEEDBACK_EMAIL}?subject=${subject}`);
    } catch {
      Alert.alert(tr('No email app found'), tr('Write to {FEEDBACKEMAIL} from any email app.', { FEEDBACKEMAIL: FEEDBACK_EMAIL }));
    }
  };

  return (
    <Shell title={tr('About and updates')} onBack={onBack}>
      <Text style={styles.big}>{tr('Kanakku')}</Text>
      <Text style={styles.meta}>
        {tr('Version {v} · data format {SCHEMAVERSION}', { v: Updates.runtimeVersion ?? '1.0.0', SCHEMAVERSION: SCHEMA_VERSION })}
        {Updates.updateId ? tr('\nUpdate {slice}', { slice: Updates.updateId.slice(0, 8) }) : tr('\nOriginal install')}
      </Text>
      {Updates.isEnabled ? (
        <>
          <Text style={styles.meta}>{tr('Small improvements and fixes can arrive without installing a new file. The app checks when it opens; you can also check now.')}</Text>
          <Button title={tr('Check for updates')} onPress={() => void check()} disabled={busy} />
          {ready ? <Button title={tr('Restart now')} variant="secondary" onPress={() => void Updates.reloadAsync().catch(() => Alert.alert(tr('Could not restart'), tr('Close the app and open it again.')))} /> : null}
          {busy ? <ActivityIndicator color={colors.accent} /> : null}
          {msg ? <Text style={styles.meta}>{msg}</Text> : null}
        </>
      ) : (
        <Text style={styles.meta}>{tr('Updates over the internet are only available in the installed app, not while testing.')}</Text>
      )}
      <Text style={styles.sub}>{tr('Feedback and problems')}</Text>
      <Text style={styles.meta}>{tr('Found a bug or want a feature? Write to {FEEDBACKEMAIL}. The message only contains what you type and the version numbers above. Please do not send your financial data unless you choose to.', { FEEDBACKEMAIL: FEEDBACK_EMAIL })}</Text>
      <Button title={tr('Send feedback')} variant="secondary" onPress={() => void feedback()} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 14, fontSize: 16, fontWeight: '700', color: colors.text },
  big: { fontSize: 22, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
});
