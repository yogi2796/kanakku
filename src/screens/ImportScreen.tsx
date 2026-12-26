import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import Shell from '../components/Shell';
import CategoryPicker, { categoryLabel } from '../components/CategoryPicker';
import { Button, Chip } from '../components/ui';
import { Account, Category, addImportedEntries, deleteImportedEntries, getAccounts, getCategories, getSetting, hasSimilarEntry, setSetting, smsCategoryGuess } from '../db';
import { StatementRow, readStatement } from '../statement';
import { categoryHint } from '../sms';
import { dayLabel, rupees } from '../format';
import { showToast } from '../toast';
import { success } from '../haptics';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

interface Line extends StatementRow { key: number; on: boolean; dupe: boolean; categoryId: number | null }

const fallback = (cats: Category[], kind: 'income' | 'expense') =>
  cats.find((c) => c.parentId === null && c.name === (kind === 'income' ? 'Other income' : 'Other'))?.id ?? cats[0]?.id ?? null;

// Brings in a bank statement saved as CSV: every row is shown with a guessed category; rows that look
// already added are left unticked. Nothing is saved until "Import".
export default function ImportScreen({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [fileName, setFileName] = useState('');
  const [accounts] = useState<Account[]>(() => getAccounts());
  const [accountId, setAccountId] = useState<number | null>(() => {
    const last = Number(getSetting('import_account') ?? getSetting('last_account'));
    return accounts.find((a) => a.id === last)?.id ?? accounts[0]?.id ?? null;
  });
  const [cats] = useState(() => ({ income: getCategories('income'), expense: getCategories('expense') }));
  const [editing, setEditing] = useState<number | null>(null);
  const [show, setShow] = useState<'all' | 'expense' | 'income'>('all');

  const pick = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/*', 'application/vnd.ms-excel', '*/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    if (/\.(xlsx?|pdf)$/i.test(asset.name)) {
      Alert.alert(tr('Save it as CSV first'), tr('This file is Excel or PDF. Open it in Excel or Google Sheets and save (download) it as CSV, or download the statement from net banking as CSV.'));
      return;
    }
    setBusy(true);
    try {
      const text = await new File(asset.uri).text();
      const r = readStatement(text);
      if (typeof r === 'string') {
        Alert.alert(tr('Could not read the statement'), r);
        return;
      }
      setFileName(asset.name);
      setSkipped(r.skipped);
      setLines(
        r.rows.map((row, i) => {
          const list = cats[row.kind];
          const guess = smsCategoryGuess(row.party, row.kind, categoryHint(row.party, row.text, row.kind));
          const dupe = hasSimilarEntry(row.kind, row.amountPaise, row.date);
          return { ...row, key: i, on: !dupe, dupe, categoryId: list.some((c) => c.id === guess) ? guess : fallback(list, row.kind) };
        }),
      );
    } catch {
      Alert.alert(tr('Could not read the file'), tr('Choose the CSV file again.'));
    } finally {
      setBusy(false);
    }
  };

  const update = (key: number, change: Partial<Line>) => setLines((ls) => ls && ls.map((l) => (l.key === key ? { ...l, ...change } : l)));

  // Picking a category for one shop picks it for the other rows from that shop too.
  const setCategory = (line: Line, categoryId: number) =>
    setLines((ls) => ls && ls.map((l) => (l.key === line.key || (line.party && l.party === line.party && l.kind === line.kind) ? { ...l, categoryId } : l)));

  const chosen = useMemo(() => (lines ?? []).filter((l) => l.on && l.categoryId !== null), [lines]);
  const visible = (lines ?? []).filter((l) => show === 'all' || l.kind === show);
  const total = (k: 'income' | 'expense') => chosen.filter((l) => l.kind === k).reduce((s, l) => s + l.amountPaise, 0);

  const doImport = () => {
    if (accountId === null || !chosen.length) return;
    const ids = addImportedEntries(
      chosen.map((l) => ({ kind: l.kind, amountPaise: l.amountPaise, categoryId: l.categoryId as number, accountId, date: l.date, note: l.party || l.text.slice(0, 60) })),
    );
    setSetting('import_account', String(accountId));
    success();
    showToast(tr('Imported {length} {v}', { length: ids.length, v: ids.length === 1 ? 'entry' : 'entries' }), { label: tr('Undo'), onPress: () => { deleteImportedEntries(ids); showToast(tr('Import undone')); } });
    onBack();
  };

  if (!lines) {
    return (
      <Shell title={tr('Import bank statement')} onBack={onBack}>
        <View style={styles.card}>
          <Text style={styles.h2}>{tr('How to get the file')}</Text>
          <Text style={styles.p}>{tr('1. In your bank\'s net banking or app, open the account statement and choose the dates.')}</Text>
          <Text style={styles.p}>{tr('2. Download it as')}{' '}<Text style={styles.b}>{tr('CSV')}</Text>{tr('. If the bank only gives Excel, open it in Excel or Google Sheets and save it as CSV.')}</Text>
          <Text style={styles.p}>{tr('3. Choose the file below. You check every row before anything is saved; rows that look already added are left out.')}</Text>
          <Text style={styles.meta}>{tr('Google Pay and PhonePe payments are in the statement too, because they go through your bank account. The file is read on this phone only.')}</Text>
        </View>
        {busy ? <ActivityIndicator color={colors.accent} /> : <Button title={tr('Choose statement file (CSV)')} onPress={() => void pick()} />}
      </Shell>
    );
  }

  const dupes = lines.filter((l) => l.dupe).length;
  const first = lines.reduce((a, l) => (l.date < a ? l.date : a), lines[0].date);
  const last = lines.reduce((a, l) => (l.date > a ? l.date : a), lines[0].date);

  return (
    <Shell title={tr('Import bank statement')} onBack={onBack}>
      <View style={styles.card}>
        <Text style={styles.h2} numberOfLines={1}>{fileName}</Text>
        <Text style={styles.p}>
          {tr('{length} transactions, {first} to {last}.{v}', { length: lines.length, first: dayLabel(first), last: dayLabel(last), v: dupes ? tr(' {dupes} look already added and are unticked.', { dupes: dupes }) : '' })}
          {skipped ? tr(' {skipped} other lines skipped (totals, balances).', { skipped: skipped }) : ''}
        </Text>
        <Text style={styles.label}>{tr('Save into account')}</Text>
        <View style={styles.chips}>
          {accounts.map((a) => <Chip key={a.id} label={a.name} selected={a.id === accountId} onPress={() => setAccountId(a.id)} />)}
        </View>
        <View style={styles.chips}>
          <Chip label={tr('All')} selected={show === 'all'} onPress={() => setShow('all')} />
          <Chip label={tr('Spent')} selected={show === 'expense'} onPress={() => setShow('expense')} />
          <Chip label={tr('Received')} selected={show === 'income'} onPress={() => setShow('income')} />
        </View>
      </View>

      {visible.map((l) => (
        <View key={l.key} style={[styles.row, !l.on && styles.rowOff]}>
          <View style={styles.rowTop}>
            <Pressable onPress={() => update(l.key, { on: !l.on })} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: l.on }} accessibilityLabel={tr('Import {v}', { v: l.party || l.text })}>
              <Ionicons name={l.on ? 'checkbox' : 'square-outline'} size={24} color={l.on ? colors.accent : colors.muted} />
            </Pressable>
            <View style={styles.flex}>
              <Text style={styles.party} numberOfLines={1}>{l.party || l.text}</Text>
              <Text style={styles.meta} numberOfLines={1}>{dayLabel(l.date)} · {l.text}</Text>
            </View>
            <Text style={[styles.amount, { color: l.kind === 'income' ? colors.income : colors.expense }]}>
              {l.kind === 'income' ? '+' : '−'}{rupees(l.amountPaise)}
            </Text>
          </View>
          {l.dupe ? <Text style={styles.dupe}>{tr('An entry of this amount on this day is already in Kanakku.')}</Text> : null}
          <Pressable style={styles.catBtn} onPress={() => setEditing(editing === l.key ? null : l.key)} accessibilityRole="button">
            <Ionicons name="pricetag" size={14} color={colors.accent} />
            <Text style={styles.catText}>{categoryLabel(cats[l.kind], l.categoryId) || tr('Choose a category')}</Text>
            <Ionicons name={editing === l.key ? 'chevron-up' : 'chevron-down'} size={14} color={colors.accent} />
          </Pressable>
          {editing === l.key ? (
            <CategoryPicker categories={cats[l.kind]} value={l.categoryId} onChange={(id) => setCategory(l, id)} />
          ) : null}
        </View>
      ))}

      <View style={styles.card}>
        <Text style={styles.p}>
          {tr('{length} ticked: spent {rupees}, received {rupees2}.', { length: chosen.length, rupees: rupees(total('expense')), rupees2: rupees(total('income')) })}</Text>
        <Button title={tr('Import {length} {v}', { length: chosen.length, v: chosen.length === 1 ? 'entry' : 'entries' })} onPress={doImport} disabled={!chosen.length || accountId === null} />
        <Button title={tr('Choose a different file')} variant="secondary" onPress={() => setLines(null)} />
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  h2: { fontSize: 16, fontWeight: '700', color: colors.text },
  p: { fontSize: 14, color: colors.text, lineHeight: 20 },
  b: { fontWeight: '800' },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  label: { fontSize: 13, color: colors.muted, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 8 },
  rowOff: { opacity: 0.55 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  party: { fontSize: 15, fontWeight: '600', color: colors.text },
  amount: { fontSize: 15, fontWeight: '700' },
  dupe: { fontSize: 12, color: colors.expense },
  catBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: tint(colors.accent, 0.08), borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  catText: { fontSize: 13, fontWeight: '600', color: colors.accent },
});
