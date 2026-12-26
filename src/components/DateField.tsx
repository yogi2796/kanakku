import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { todayIso } from '../format';
import { colors, radius } from '../theme';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function parse(v: string): Date {
  const [y, m, d] = v.split('-').map(Number);
  if (!y || !m) return new Date();
  return new Date(y, m - 1, d || 1);
}

function label(v: string, monthOnly?: boolean): string {
  if (!v) return monthOnly ? 'Pick a month' : 'Pick a date';
  const d = parse(v);
  return monthOnly ? `${MON[d.getMonth()]} ${d.getFullYear()}` : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
}

interface Props {
  value: string; // "YYYY-MM-DD", or "YYYY-MM" when monthOnly
  onChange: (v: string) => void;
  monthOnly?: boolean; // the calendar opens, but only the month is kept
  chips?: boolean; // Today / Yesterday shortcuts
  onCard?: boolean;
}

export default function DateField({ value, onChange, monthOnly, chips, onCard }: Props) {
  const open = () =>
    DateTimePickerAndroid.open({
      value: value ? parse(value) : new Date(),
      mode: 'date',
      // onValueChange fires only when a date is picked (Cancel calls onDismiss, which needs nothing here).
      onValueChange: (_e, d) => onChange(monthOnly ? iso(d).slice(0, 7) : iso(d)),
    });

  const pickDay = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    onChange(iso(d));
  };

  const today = todayIso();
  const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return iso(d); })();

  return (
    <View style={styles.wrap}>
      <Pressable style={[styles.field, onCard && styles.onCard]} onPress={open} accessibilityRole="button">
        <Ionicons name="calendar-outline" size={20} color={colors.accent} />
        <Text style={styles.text}>{label(value, monthOnly)}</Text>
      </Pressable>
      {chips && !monthOnly ? (
        <View style={styles.chips}>
          <Pressable style={[styles.chip, value === today && styles.chipOn]} onPress={() => pickDay(0)}>
            <Text style={[styles.chipText, value === today && styles.chipTextOn]}>Today</Text>
          </Pressable>
          <Pressable style={[styles.chip, value === yesterday && styles.chipOn]} onPress={() => pickDay(1)}>
            <Text style={[styles.chipText, value === yesterday && styles.chipTextOn]}>Yesterday</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 13 },
  onCard: { backgroundColor: colors.bg, borderRadius: 10 },
  text: { fontSize: 16, color: colors.text },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 13 },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
});
