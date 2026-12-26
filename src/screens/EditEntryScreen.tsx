import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AmountInput from '../components/AmountInput';
import BackHeader from '../components/BackHeader';
import DateField from '../components/DateField';
import TagField from '../components/TagField';
import ReceiptField from '../components/ReceiptField';
import { deleteReceiptFile, saveReceipt } from '../receipts';
import CategoryPicker from '../components/CategoryPicker';
import { Button, Chip } from '../components/ui';
import { Account, Category, Kind, Txn, deleteTransaction, duplicateTransaction, getAccounts, getCategories, getReceipt, setReceipt, restoreSnapshot, takeSnapshot, updateTransaction } from '../db';
import { parseToPaise, todayIso } from '../format';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

export default function EditEntryScreen({ txn, onDone }: { txn: Txn; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>(txn.kind);
  const [amount, setAmount] = useState(String(txn.amountPaise / 100));
  const [categoryId, setCategoryId] = useState<number | null>(txn.categoryId);
  const [accountId, setAccountId] = useState<number | null>(txn.accountId);
  const [date, setDate] = useState(txn.date);
  const [note, setNote] = useState(txn.note);
  const [tag, setTag] = useState(txn.tag);
  const [accounts] = useState<Account[]>(getAccounts);
  const [categories, setCategories] = useState<Category[]>(() => getCategories(txn.kind));
  const [receipt, setReceiptUri] = useState<string | null>(() => getReceipt(txn.id));

  // A photo change is saved straight away, apart from the other fields.
  const changeReceipt = (picked: string | null) => {
    try {
      const saved = picked ? saveReceipt(picked, txn.id) : null;
      setReceipt(txn.id, saved);
      deleteReceiptFile(receipt);
      setReceiptUri(saved);
      showToast(saved ? tr('Receipt photo saved') : tr('Receipt photo removed'));
    } catch {
      Alert.alert(tr('Could not save the photo'), tr('Try again, or pick a different photo.'));
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onDone(); return true; });
    return () => sub.remove();
  }, [onDone]);

  const pickKind = (k: Kind) => {
    setKind(k);
    const cats = getCategories(k);
    setCategories(cats);
    setCategoryId(k === txn.kind ? txn.categoryId : cats.length ? cats[0].id : null);
  };

  const remove = () =>
    confirmDelete(tr('Delete this entry?'), tr('You can undo right after.'), () => {
      const snap = takeSnapshot('transaction', txn.id);
      deleteTransaction(txn.id);
      showToast(tr('Entry deleted'), { label: tr('Undo'), onPress: () => restoreSnapshot(snap) });
      onDone();
    });

  const copyToToday = () => {
    if (duplicateTransaction(txn.id, todayIso())) showToast(tr('Copied to today'));
    onDone();
  };

  const save = () => {
    const paise = parseToPaise(amount);
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 450 or 1200.50.'));
    if (categoryId === null || accountId === null) return;
    updateTransaction(txn.id, { kind, amountPaise: paise, categoryId, accountId, date, note: note.trim(), tag });
    showToast(tr('Entry updated'));
    onDone();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={tr('Edit entry')} onBack={onDone} />

      <View style={styles.toggle}>
        {(['expense', 'income'] as Kind[]).map((k) => (
          <Pressable key={k} style={[styles.toggleBtn, kind === k && styles.toggleOn]} onPress={() => pickKind(k)}>
            <Text style={[styles.toggleText, kind === k && styles.toggleTextOn]}>{k === 'expense' ? tr('Expense') : tr('Income')}</Text>
          </Pressable>
        ))}
      </View>

      <AmountInput big value={amount} onChangeText={setAmount} />

      <Text style={styles.label}>{tr('Category')}</Text>
      <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />

      <Text style={styles.label}>{tr('Account')}</Text>
      <View style={styles.chips}>
        {accounts.map((a) => (
          <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
        ))}
      </View>

      <Text style={styles.label}>{tr('Date')}</Text>
      <DateField value={date} onChange={setDate} chips />

      <Text style={styles.label}>{tr('Note')}</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} returnKeyType="done" onSubmitEditing={save} />

      <TagField value={tag} onChange={setTag} />
      <ReceiptField uri={receipt} onChange={changeReceipt} />

      <Button title={tr('Save changes')} onPress={save} />
      <Button title={tr('Copy to today')} variant="secondary" onPress={copyToToday} />
      <Button title={tr('Delete entry')} variant="danger" onPress={remove} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 40 },
  toggle: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius, padding: 4 },
  toggleBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radius - 4 },
  toggleOn: { backgroundColor: colors.card },
  toggleText: { color: colors.muted, fontWeight: '600' },
  toggleTextOn: { color: colors.text },
  label: { marginTop: 10, fontSize: 13, color: colors.muted },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  save: { marginTop: 22, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
