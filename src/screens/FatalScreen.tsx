import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/ui';
import { exportAll } from '../db';
import { listSafetyCopies, shareFile, shareJson } from '../safety';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

// Shown instead of a blank screen when the app cannot start or a screen crashes.
export default function FatalScreen(props: { title: string; reassurance: string; error: Error; onRetry?: () => void }) {
  const [busy, setBusy] = useState(false);
  const copies = listSafetyCopies();

  const shareData = async () => {
    setBusy(true);
    try {
      const ok = await shareJson(`Kanakku-rescue-${new Date().toISOString().slice(0, 10)}.json`, exportAll());
      if (!ok) Alert.alert(tr('Cannot share'), tr('Sharing is not available on this device.'));
    } catch {
      Alert.alert(tr('Could not read your data'), copies.length > 0 ? tr('Use "Share the latest safety copy" instead.') : tr('The data could not be exported.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Ionicons name="warning-outline" size={52} color={colors.expense} />
      <Text style={styles.title}>{props.title}</Text>
      <Text style={styles.text}>{props.reassurance}</Text>
      {props.onRetry ? <Button title={tr('Try again')} onPress={props.onRetry} /> : null}
      <Button title={tr('Share a copy of my data')} variant="secondary" onPress={() => void shareData()} disabled={busy} />
      {copies.length > 0 ? (
        <Button title={tr('Share the latest safety copy')} variant="secondary" onPress={() => void shareFile(copies[0].uri)} disabled={busy} />
      ) : null}
      <Text style={styles.detailLabel}>{tr('What went wrong (send this to whoever helps you):')}</Text>
      <Text selectable style={styles.detail}>{`${props.error.name}: ${props.error.message}`}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24, gap: 8, alignItems: 'stretch', paddingTop: 72 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
  text: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22, marginBottom: 8 },
  detailLabel: { marginTop: 22, fontSize: 12, color: colors.muted },
  detail: { fontSize: 12, color: colors.text, backgroundColor: colors.card, borderRadius: radius, padding: 12 },
});
