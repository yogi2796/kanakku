import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import AmountInput, { cleanAmount, groupIndian } from '../components/AmountInput';
import DateField from '../components/DateField';
import TagField from '../components/TagField';
import { Account, Category, Kind, Template, addSplitTransactions, addTransaction, getAccounts, getCategories, getSetting, recentTemplates, setSetting } from '../db';
import { parseToPaise, rupees, todayIso } from '../format';
import { Button, Chip } from '../components/ui';
import { success } from '../haptics';
import { showToast } from '../toast';
import { colors, radius } from '../theme';

export default function AddScreen() {
  const navigation = useNavigation();
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayIso());
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [tag, setTag] = useState('');
  const [recent, setRecent] = useState<Template[]>([]);
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<{ categoryId: number | null; amount: string }[]>([{ categoryId: null, amount: '' }, { categoryId: null, amount: '' }]);
  const [formKey, setFormKey] = useState(0); // new key = fresh TagField

  // Start on the category and account used last time, when they still exist.
  const load = useCallback((k: Kind) => {
    const cats = getCategories(k);
    setCategories(cats);
    const lastCat = Number(getSetting(`last_cat_${k}`));
    setCategoryId(cats.find((c) => c.id === lastCat)?.id ?? cats[0]?.id ?? null);
    const accs = getAccounts();
    setAccounts(accs);
    const lastAcc = Number(getSetting('last_account'));
    setAccountId(accs.find((a) => a.id === lastAcc)?.id ?? accs[0]?.id ?? null);
    setRecent(recentTemplates(k, 5));
    setParts([{ categoryId: cats[0]?.id ?? null, amount: '' }, { categoryId: cats[1]?.id ?? cats[0]?.id ?? null, amount: '' }]);
    setFormKey((n) => n + 1);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(kind);
      setDate(todayIso());
      const t = setTimeout(() => amountRef.current?.focus(), 200);
      return () => clearTimeout(t);
    }, [kind, load]),
  );

  const save = () => {
    const paise = parseToPaise(amount);
    if (paise === null) {
      Alert.alert('Check the amount', 'Enter a number such as 450 or 1200.50.');
      return;
    }
    if (categoryId === null || accountId === null) return;
    if (split) {
      const ps = parts.map((p) => ({ categoryId: p.categoryId, amountPaise: parseToPaise(p.amount) }));
      if (ps.some((p) => p.categoryId === null || p.amountPaise === null)) {
        Alert.alert('Check the parts', 'Give every part a category and an amount.');
        return;
      }
      const err = addSplitTransactions(
        { kind, accountId, date, note: note.trim(), tag },
        ps.map((p) => ({ categoryId: p.categoryId as number, amountPaise: p.amountPaise as number })),
        paise,
      );
      if (err) {
        Alert.alert('Check the parts', err);
        return;
      }
      setSetting('last_account', String(accountId));
      showToast(`Split saved: ${rupees(paise)} in ${ps.length} parts`);
      success();
      setAmount('');
      setNote('');
      setTag('');
      setSplit(false);
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }
    addTransaction({ kind, amountPaise: paise, categoryId, accountId, date, note: note.trim(), tag });
    setSetting(`last_cat_${kind}`, String(categoryId));
    setSetting('last_account', String(accountId));
    const catName = categories.find((c) => c.id === categoryId)?.name ?? '';
    showToast(`${kind === 'income' ? 'Income' : 'Expense'} saved: ${rupees(paise)} · ${catName}`);
    success();
    setAmount('');
    setNote('');
    setTag('');
    if (navigation.canGoBack()) navigation.goBack();
  };

  const applyTemplate = (t: Template) => {
    setAmount(String(t.amountPaise / 100));
    setCategoryId(t.categoryId);
    setAccountId(t.accountId);
    setNote(t.note);
    setTag(t.tag);
  };

  const total = parseToPaise(amount);
  const partsSum = parts.reduce((s, p) => s + (parseToPaise(p.amount) ?? 0), 0);
  const setPart = (i: number, patch: Partial<{ categoryId: number | null; amount: string }>) =>
    setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <View style={styles.toggle}>
        {(['expense', 'income'] as Kind[]).map((k) => (
          <Pressable key={k} style={[styles.toggleBtn, kind === k && styles.toggleOn]} onPress={() => setKind(k)} accessibilityRole="button">
            <Text style={[styles.toggleText, kind === k && styles.toggleTextOn]}>{k === 'expense' ? 'Expense' : 'Income'}</Text>
          </Pressable>
        ))}
      </View>

      {recent.length > 0 && (
        <View>
          <Text style={styles.label}>Repeat a recent entry</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
            {recent.map((t, i) => (
              <Chip key={i} label={`${t.note || t.categoryName} · ${rupees(t.amountPaise)}`} onPress={() => applyTemplate(t)} />
            ))}
          </ScrollView>
        </View>
      )}

      <AmountInput big inputRef={amountRef} value={amount} onChangeText={setAmount} />

      {split ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Split the total between categories</Text>
          {parts.map((p, i) => (
            <View key={i} style={styles.part}>
              <View style={styles.chips}>
                {categories.map((c) => (
                  <Chip key={c.id} label={c.name} selected={p.categoryId === c.id} onPress={() => setPart(i, { categoryId: c.id })} />
                ))}
              </View>
              <View style={styles.partRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={groupIndian(p.amount)}
                  onChangeText={(t) => setPart(i, { amount: cleanAmount(t) })}
                  keyboardType="decimal-pad"
                  placeholder="Amount"
                  placeholderTextColor={colors.muted}
                />
                {parts.length > 2 && <Button title="Remove" variant="secondary" onPress={() => setParts((ps) => ps.filter((_, j) => j !== i))} />}
              </View>
            </View>
          ))}
          <Text style={{ color: total !== null && partsSum === total ? colors.income : colors.muted }}>
            {total === null ? 'Enter the total above first.' : partsSum === total ? 'Parts match the total.' : `Left to share: ${rupees(total - partsSum)}`}
          </Text>
          <Button title="Add another part" variant="secondary" onPress={() => setParts((ps) => [...ps, { categoryId: categories[0]?.id ?? null, amount: '' }])} />
          <Button title="Back to a single category" variant="secondary" onPress={() => setSplit(false)} />
        </View>
      ) : (
        <>
          <Text style={styles.label}>Category</Text>
          <View style={styles.chips}>
            {categories.map((c) => (
              <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
            ))}
          </View>
          <Chip label="Split between categories" onPress={() => setSplit(true)} />
        </>
      )}

      <Text style={styles.label}>Account</Text>
      <View style={styles.chips}>
        {accounts.map((a) => (
          <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
        ))}
      </View>

      <Text style={styles.label}>Date</Text>
      <DateField value={date} onChange={setDate} chips />

      <Text style={styles.label}>Note (optional)</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="What was it for?" placeholderTextColor={colors.muted} returnKeyType="done" onSubmitEditing={save} />

      <TagField key={formKey} value={tag} onChange={setTag} />

      <Button title={kind === 'income' ? 'Save income' : 'Save expense'} onPress={save} />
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
  part: { backgroundColor: colors.line, borderRadius: radius, padding: 10, gap: 8 },
  partRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  save: { marginTop: 22, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
