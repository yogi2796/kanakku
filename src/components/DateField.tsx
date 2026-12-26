import React, { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { todayIso, monthNamesShort } from '../format';
import { colors, isDark, radius } from '../theme';
import { tr } from '../i18n';

const MON = monthNamesShort();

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
  const [iosDate, setIosDate] = useState<Date | null>(null); // the iPhone sheet is open while this is set
  const pick = (d: Date) => onChange(monthOnly ? iso(d).slice(0, 7) : iso(d));
  const open = () => {
    if (Platform.OS !== 'android') {
      setIosDate(value ? parse(value) : new Date());
      return;
    }
    DateTimePickerAndroid.open({
      value: value ? parse(value) : new Date(),
      mode: 'date',
      // onValueChange fires only when a date is picked (Cancel calls onDismiss, which needs nothing here).
      onValueChange: (_e, d) => pick(d),
    });
  };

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
            <Text style={[styles.chipText, value === today && styles.chipTextOn]}>{tr('Today')}</Text>
          </Pressable>
          <Pressable style={[styles.chip, value === yesterday && styles.chipOn]} onPress={() => pickDay(1)}>
            <Text style={[styles.chipText, value === yesterday && styles.chipTextOn]}>{tr('Yesterday')}</Text>
          </Pressable>
        </View>
      ) : null}
      {iosDate ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setIosDate(null)}>
          <Pressable style={styles.backdrop} onPress={() => setIosDate(null)} accessibilityLabel={tr('Close')} />
          <View style={styles.sheet}>
            <DateTimePicker
              value={iosDate}
              mode="date"
              display="inline"
              accentColor={colors.accent}
              themeVariant={isDark ? 'dark' : 'light'}
              onValueChange={(_e, d) => setIosDate(d)}
            />
            <View style={styles.sheetButtons}>
              <Pressable style={styles.sheetBtn} onPress={() => setIosDate(null)} accessibilityRole="button">
                <Text style={styles.cancelText}>{tr('Cancel')}</Text>
              </Pressable>
              <Pressable style={[styles.sheetBtn, styles.doneBtn]} onPress={() => { pick(iosDate); setIosDate(null); }} accessibilityRole="button">
                <Text style={styles.doneText}>{tr('Done')}</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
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
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 34, gap: 12 },
  sheetButtons: { flexDirection: 'row', gap: 10 },
  sheetBtn: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: radius, backgroundColor: colors.bg },
  doneBtn: { backgroundColor: colors.accentFill },
  cancelText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  doneText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
