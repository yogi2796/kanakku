import React, { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Shell from '../components/Shell';
import {
  ReminderKey,
  getDebtDay,
  getReminderTime,
  isValidTime,
  reminderOn,
  saveDebtDay,
  saveReminderTime,
  setReminder,
} from '../reminders';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

const ITEMS: { key: ReminderKey; title: string; detail: string; time: boolean }[] = [
  { key: 'daily', title: tr('Daily reminder'), detail: tr('Every day: log today\'s spending.'), time: true },
  { key: 'debt', title: tr('Debt reminder'), detail: tr('Once a month: lists the debt payments still unpaid and their total.'), time: true },
  { key: 'bills', title: tr('Bill reminder'), detail: tr('Before each bill or subscription is due, as set on the bill (2 days before by default).'), time: true },
  { key: 'backup', title: tr('Backup reminder'), detail: tr('On the 5th of every month: save a backup outside the phone.'), time: true },
  { key: 'spending', title: tr('Spending alerts'), detail: tr('When you save an expense: warns when a category reaches 80% or 100% of its budget, or when an expense is 3 times bigger than usual for it.'), time: false },
];

export default function RemindersScreen({ onBack }: { onBack: () => void }) {
  const [on, setOn] = useState<Record<ReminderKey, boolean>>({ daily: reminderOn('daily'), debt: reminderOn('debt'), backup: reminderOn('backup'), bills: reminderOn('bills'), spending: reminderOn('spending') });
  const [times, setTimes] = useState<Record<ReminderKey, string>>({ daily: getReminderTime('daily'), debt: getReminderTime('debt'), backup: getReminderTime('backup'), bills: getReminderTime('bills'), spending: '' });
  const [debtDay, setDebtDay] = useState(String(getDebtDay()));

  const flip = async (key: ReminderKey, value: boolean) => {
    const err = await setReminder(key, value);
    if (err) return Alert.alert(tr('Cannot turn on'), err);
    setOn((s) => ({ ...s, [key]: value }));
  };

  const commitTime = async (key: ReminderKey) => {
    if (!isValidTime(times[key])) {
      Alert.alert(tr('Check the time'), tr('Use 24-hour time such as 21:00 or 09:30.'));
      setTimes((t) => ({ ...t, [key]: getReminderTime(key) }));
      return;
    }
    await saveReminderTime(key, times[key]);
    setTimes((t) => ({ ...t, [key]: getReminderTime(key) }));
  };

  const commitDay = async () => {
    const d = Number(debtDay);
    if (!Number.isInteger(d) || d < 1 || d > 31) {
      Alert.alert(tr('Check the day'), tr('Use a day from 1 to 31. Short months use their last day.'));
      setDebtDay(String(getDebtDay()));
      return;
    }
    await saveDebtDay(d);
  };

  return (
    <Shell title={tr('Reminders')} onBack={onBack}>
      <Text style={styles.meta}>{tr('Times are in 24-hour form, for example 21:00 is 9 PM. Change a time, then tap outside the box to save it.')}</Text>
      {ITEMS.map((it) => (
        <View key={it.key} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.name}>{it.title}</Text>
              <Text style={styles.meta}>{it.detail}</Text>
            </View>
            <Switch value={on[it.key]} onValueChange={(v) => void flip(it.key, v)} />
          </View>
          {it.time ? (
          <View style={styles.row}>
            <Text style={styles.label}>{tr('Time')}</Text>
            <TextInput
              style={styles.input}
              value={times[it.key]}
              onChangeText={(v) => setTimes((t) => ({ ...t, [it.key]: v }))}
              onEndEditing={() => void commitTime(it.key)}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
            {it.key === 'debt' ? (
              <>
                <Text style={styles.label}>{tr('Day of month')}</Text>
                <TextInput
                  style={styles.input}
                  value={debtDay}
                  onChangeText={setDebtDay}
                  onEndEditing={() => void commitDay()}
                  keyboardType="number-pad"
                  maxLength={2}
                />
              </>
            ) : null}
          </View>
          ) : null}
        </View>
      ))}
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 3 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  label: { fontSize: 13, color: colors.muted },
  input: { minWidth: 70, fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, textAlign: 'center' },
});
