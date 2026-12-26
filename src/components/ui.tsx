import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';

// Shared building blocks so buttons, chips and cards look the same on every screen.

export function Button(props: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean }) {
  const v = props.variant ?? 'primary';
  return (
    <Pressable
      style={[styles.button, v === 'secondary' && styles.secondary, v === 'danger' && styles.dangerBtn, props.disabled && styles.disabled]}
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
    >
      <Text style={[styles.buttonText, v === 'secondary' && { color: colors.text }, v === 'danger' && { color: colors.expense }]}>{props.title}</Text>
    </Pressable>
  );
}

export function Chip(props: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.chip, props.selected && styles.chipOn]} onPress={props.onPress} accessibilityRole="button" accessibilityState={{ selected: !!props.selected }}>
      <Text style={[styles.chipText, props.selected && styles.chipTextOn]}>{props.label}</Text>
    </Pressable>
  );
}

export function Card(props: { children: React.ReactNode; accent?: boolean }) {
  return <View style={[styles.card, props.accent && styles.cardAccent]}>{props.children}</View>;
}

const styles = StyleSheet.create({
  button: { minHeight: 50, marginTop: 14, backgroundColor: colors.accentFill, borderRadius: radius, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.line },
  dangerBtn: { backgroundColor: colors.line },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 16, gap: 8 },
  cardAccent: { borderLeftWidth: 4, borderLeftColor: colors.expense },
});
