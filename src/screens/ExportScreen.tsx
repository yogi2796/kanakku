import React, { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import Shell from '../components/Shell';
import { Button } from '../components/ui';
import DateField from '../components/DateField';
import { debtsCsv, entriesCsv } from '../db';
import { currentMonth, monthLabel, todayIso } from '../format';
import { shareJson } from '../safety';
import { colors } from '../theme';
import { tr } from '../i18n';

// CSV files open in Excel, Google Sheets and any spreadsheet app.
export default function ExportScreen({ onBack }: { onBack: () => void }) {
  const [month, setMonth] = useState(currentMonth());

  const send = async (name: string, csv: string) => {
    try {
      const ok = await shareJson(name, csv, 'text/csv');
      if (!ok) Alert.alert(tr('Cannot share'), tr('Sharing is not available on this device.'));
    } catch {
      Alert.alert(tr('Export failed'), tr('The file could not be created.'));
    }
  };

  return (
    <Shell title={tr('Export to Excel (CSV)')} onBack={onBack}>
      <Text style={styles.meta}>{tr('Makes a spreadsheet file you can open in Excel or Google Sheets. Pick where to send it from the share sheet.')}</Text>
      <Text style={styles.sub}>{tr('One month')}</Text>
      <DateField value={month} onChange={(m) => setMonth(m.slice(0, 7))} monthOnly />
      <Button title={tr('Export {month}', { month: monthLabel(month) })} onPress={() => void send(`Kanakku-${month}.csv`, entriesCsv(month))} />
      <Text style={styles.sub}>{tr('Everything')}</Text>
      <Button title={tr('Export all entries')} variant="secondary" onPress={() => void send(`Kanakku-all-entries-${todayIso()}.csv`, entriesCsv())} />
      <Button title={tr('Export debts and payments')} variant="secondary" onPress={() => void send(`Kanakku-debts-${todayIso()}.csv`, debtsCsv())} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 14, fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
});
