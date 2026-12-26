import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Account,
  Category,
  Kind,
  Recurring,
  addRecurring,
  applyDueRecurring,
  deleteRecurring,
  getAccounts,
  getCategories,
  listRecurring,
  restoreSnapshot,
  setRecurringActive,
  takeSnapshot,
  updateRecurring,
} from '../db';
import AmountInput from '../components/AmountInput';
import EmptyState from '../components/EmptyState';
import CategoryPicker from '../components/CategoryPicker';
import { Button, Chip } from '../components/ui';
import BackHeader from '../components/BackHeader';
import { parseToPaise, rupees, todayIso } from '../format';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

export default function RecurringScreen({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<Recurring[]>([]);
  const [kind, setKind] = useState<Kind>('expense');
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [note, setNote] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const noteRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const pickKind = (k: Kind) => {
    setKind(k);
    const cats = getCategories(k);
    setCategories(cats);
    setCategoryId(cats.length ? cats[0].id : null);
  };

  useFocusEffect(
    useCallback(() => {
      setItems(listRecurring());
      const accs = getAccounts();
      setAccounts(accs);
      setAccountId((cur) => cur ?? (accs.length ? accs[0].id : null));
      const cats = getCategories(kind);
      setCategories(cats);
      setCategoryId((cur) => cur ?? (cats.length ? cats[0].id : null));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const save = () => {
    const paise = parseToPaise(amount);
    const d = Number(day);
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 18050.'));
    if (!Number.isInteger(d) || d < 1 || d > 31) return Alert.alert(tr('Check the day'), tr('Use a day from 1 to 31.'));
    if (categoryId === null || accountId === null) return;
    const fields = { kind, amountPaise: paise, categoryId, accountId, day: d, note: note.trim() };
    if (editId !== null) updateRecurring(editId, fields);
    else addRecurring(fields);
    const added = applyDueRecurring(todayIso());
    setItems(listRecurring());
    setAmount('');
    setNote('');
    setEditId(null);
    showToast(added > 0 ? tr('Saved. {added} entr{v} for this month added.', { added: added, v: added === 1 ? 'y' : 'ies' }) : tr('Recurring item saved'));
  };

  const startEdit = (r: Recurring) => {
    setEditId(r.id);
    setKind(r.kind);
    setCategories(getCategories(r.kind));
    setCategoryId(r.categoryId);
    setAccountId(r.accountId);
    setAmount(String(r.amountPaise / 100));
    setDay(String(r.day));
    setNote(r.note);
  };

  const cancelEdit = () => {
    setEditId(null);
    setAmount('');
    setNote('');
  };

  const remove = (r: Recurring) =>
    confirmDelete(tr('Delete this recurring item?'), tr('Entries it already added stay in Entries. You can undo right after.'), () => {
      const snap = takeSnapshot('recurring', r.id);
      deleteRecurring(r.id);
      setItems(listRecurring());
      showToast(tr('Recurring item deleted'), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); setItems(listRecurring()); } });
    });

  const toggle = (r: Recurring) => {
    setRecurringActive(r.id, !r.active);
    setItems(listRecurring());
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={tr('Recurring items')} onBack={onBack} />
      <Text style={styles.meta}>
        {tr('Each month, on the chosen day, an entry is added automatically the next time you open the app.')}</Text>

      {items.map((r) => (
        <View key={r.id} style={[styles.card, !r.active && styles.off]}>
          <View style={styles.flex}>
            <Text style={styles.name}>{r.categoryName}{r.note ? ` · ${r.note}` : ''}</Text>
            <Text style={styles.meta}>{tr('Day {day} · {accountName}{v}', { day: r.day, accountName: r.accountName, v: r.active ? '' : tr(' · paused') })}</Text>
          </View>
          <Text style={[styles.amt, { color: r.kind === 'income' ? colors.income : colors.expense }]}>
            {rupees(r.amountPaise)}
          </Text>
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => startEdit(r)}><Text style={styles.link}>{tr('Edit')}</Text></Pressable>
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => toggle(r)}><Text style={styles.link}>{r.active ? tr('Pause') : tr('Resume')}</Text></Pressable>
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => remove(r)}><Text style={styles.danger}>{tr('Delete')}</Text></Pressable>
        </View>
      ))}
      {items.length === 0 ? (
        <EmptyState icon="repeat" title={tr('No recurring items yet')} text={tr('Add rent, salary or EMIs below and they are entered for you each month.')} />
      ) : null}

      <Text style={styles.h2}>{editId !== null ? tr('Edit recurring item') : tr('Add a recurring item')}</Text>
      <View style={styles.toggle}>
        {(['expense', 'income'] as Kind[]).map((k) => (
          <Pressable key={k} style={[styles.toggleBtn, kind === k && styles.toggleOn]} onPress={() => pickKind(k)}>
            <Text style={[styles.toggleText, kind === k && styles.toggleTextOn]}>{k === 'expense' ? tr('Expense') : tr('Income')}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>{tr('Amount (₹)')}</Text>
      <AmountInput value={amount} onChangeText={setAmount} placeholder="18,050" />
      <Text style={styles.label}>{tr('Category')}</Text>
      <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
      <Text style={styles.label}>{tr('Account')}</Text>
      <View style={styles.chips}>
        {accounts.map((a) => (
          <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
        ))}
      </View>
      <Text style={styles.label}>{tr('Day of month (1 to 31; short months use their last day)')}</Text>
      <TextInput style={styles.input} value={day} onChangeText={setDay} keyboardType="number-pad" returnKeyType="next" onSubmitEditing={() => noteRef.current?.focus()} />
      <Text style={styles.label}>{tr('Note (optional)')}</Text>
      <TextInput ref={noteRef} style={styles.input} value={note} onChangeText={setNote} placeholder={tr('e.g. Chennai rent')} placeholderTextColor={colors.muted} returnKeyType="done" onSubmitEditing={save} />
      <Button title={editId !== null ? tr('Save changes') : tr('Save recurring item')} onPress={save} />
      {editId !== null ? <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={cancelEdit}><Text style={styles.link}>{tr('Cancel editing')}</Text></Pressable> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 40 },
  flex: { flex: 1 },
  back: { color: colors.accent, fontWeight: '600', fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '700', color: colors.text },
  h2: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 18 },
  meta: { fontSize: 12, color: colors.muted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius, padding: 12 },
  off: { opacity: 0.55 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  amt: { fontSize: 15, fontWeight: '700' },
  link: { color: colors.accent, fontWeight: '600' },
  danger: { color: colors.expense, fontWeight: '600' },
  label: { marginTop: 8, fontSize: 13, color: colors.muted },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  toggle: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius, padding: 4 },
  toggleBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radius - 4 },
  toggleOn: { backgroundColor: colors.card },
  toggleText: { color: colors.muted, fontWeight: '600' },
  toggleTextOn: { color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  save: { marginTop: 18, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
