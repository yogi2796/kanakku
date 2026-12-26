import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { colors } from '../theme';
import BackHeader from './BackHeader';

// Common frame for sub-screens: title (with a back arrow when opened from another screen) and a scrolling body.
export default function Shell(props: { title: string; onBack?: () => void; children: React.ReactNode }) {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      {props.onBack ? <BackHeader title={props.title} onBack={props.onBack} /> : <Text style={styles.h1}>{props.title}</Text>}
      {props.children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  h1: { fontSize: 24, fontWeight: '700', color: colors.text },
});
