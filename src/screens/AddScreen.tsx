import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AmountInput, { cleanAmount, groupIndian } from '../components/AmountInput';
import CategoryPicker, { categoryLabel } from '../components/CategoryPicker';
import DateField from '../components/DateField';
import TagField from '../components/TagField';
import ReceiptField from '../components/ReceiptField';
import { saveReceipt } from '../receipts';
import FriendSplit, { FriendSplitState, computeShares } from '../components/FriendSplit';
import { namesText } from '../split';
import SmsPaste from '../components/SmsPaste';
import { SmsEntry, categoryHint } from '../sms';
import { Account, Category, Kind, Template, addFriendSplit, addSplitTransactions, addTransaction, getAccounts, getCategories, getSetting, hasSimilarEntry, lentPeople, setReceipt, smsCategoryGuess, recentTemplates, setSetting } from '../db';
import { dayLabel, parseToPaise, rupees, todayIso } from '../format';
import { Button, Chip } from '../components/ui';
import { success } from '../haptics';
import { showToast } from '../toast';
import { alertsAfterSave, snapshotBeforeSave } from '../spendAlerts';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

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
  const [friendsOn, setFriendsOn] = useState(false);
  const [friendSplit, setFriendSplit] = useState<FriendSplitState>({ friends: [], includeMe: true, equal: true });
  const [people, setPeople] = useState<{ person: string; phone: string }[]>([]);
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsDigits, setSmsDigits] = useState<string | null>(null); // last digits of the account in the pasted SMS
  const [smsFilled, setSmsFilled] = useState(false);
  const [receipt, setReceiptUri] = useState<string | null>(null); // picked photo, copied into the app on save
  // What an SMS filled in for the other kind, applied once that kind's categories have loaded.
  const pending = useRef<{ kind: Kind; categoryId: number | null; accountId: number | null; date: string } | null>(null);

  // Other screens can open this one ready to split a bill: navigate('Add', { friends: true }).
  const route = useRoute();
  const wantFriends = (route.params as { friends?: boolean } | undefined)?.friends;
  const [seenFriends, setSeenFriends] = useState<boolean | undefined>(undefined);
  if (wantFriends !== seenFriends) {
    setSeenFriends(wantFriends);
    if (wantFriends) {
      setKind('expense');
      setSplit(false);
      setFriendsOn(true);
    }
  }
  useEffect(() => {
    if (wantFriends) navigation.setParams({ friends: undefined } as never);
  }, [wantFriends, navigation]);

  // A bank SMS shared from the Messages app: navigate('Add', { smsText, smsAt }). smsAt makes each share new.
  const shareParams = route.params as { smsText?: string; smsAt?: number } | undefined;
  const [sharedSms, setSharedSms] = useState<{ text: string; at: number } | null>(null);
  if (shareParams?.smsText && shareParams.smsAt && shareParams.smsAt !== sharedSms?.at) {
    setSharedSms({ text: shareParams.smsText, at: shareParams.smsAt });
    setSmsOpen(true);
  }
  useEffect(() => {
    if (shareParams?.smsText) navigation.setParams({ smsText: undefined, smsAt: undefined } as never);
  }, [shareParams?.smsText, navigation]);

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
    setPeople(lentPeople());
    const mains = cats.filter((c) => c.parentId === null);
    setParts([{ categoryId: mains[0]?.id ?? null, amount: '' }, { categoryId: mains[1]?.id ?? mains[0]?.id ?? null, amount: '' }]);
    setFormKey((n) => n + 1);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(kind);
      const p = pending.current;
      if (p && p.kind === kind) {
        if (p.categoryId !== null) setCategoryId(p.categoryId);
        if (p.accountId !== null) setAccountId(p.accountId);
        setDate(p.date);
        pending.current = null;
      } else {
        setDate(todayIso());
      }
      const t = setTimeout(() => amountRef.current?.focus(), 200);
      return () => clearTimeout(t);
    }, [kind, load]),
  );

  const fillFromSms = (e: SmsEntry, text: string): string => {
    const today = todayIso();
    const d = e.date && e.date <= today ? e.date : today;
    const cat = smsCategoryGuess(e.party, e.kind, categoryHint(e.party, text, e.kind));
    const remembered = e.accountDigits ? Number(getSetting(`sms_acc_${e.accountDigits}`)) : NaN;
    const acc = accounts.find((a) => a.id === remembered)?.id ?? (e.accountDigits ? accounts.find((a) => a.name.includes(e.accountDigits as string))?.id : undefined) ?? null;
    setSplit(false);
    setFriendsOn(false);
    setAmount(String(e.amountPaise / 100));
    setNote(e.party);
    setSmsDigits(e.accountDigits);
    setSmsFilled(true);
    if (e.kind === kind) {
      if (cat !== null) setCategoryId(cat);
      if (acc !== null) setAccountId(acc);
      setDate(d);
    } else {
      pending.current = { kind: e.kind, categoryId: cat, accountId: acc, date: d };
      setKind(e.kind);
    }
    // One sentence per case, so each language can order the words its own way.
    const day = dayLabel(d, today);
    const when = /^(today|yesterday)$/i.test(day) || day === tr('Today') || day === tr('Yesterday') ? day.toLowerCase() : tr('on {day}', { day });
    const vars = { amount: rupees(e.amountPaise), party: e.party, when };
    const what = e.kind === 'income'
      ? (e.party ? tr('Received {amount} from {party} {when}', vars) : tr('Received {amount} {when}', vars))
      : (e.party ? tr('Paid {amount} to {party} {when}', vars) : tr('Paid {amount} {when}', vars));
    const accText = e.accountDigits ? tr(' · account ••{digits}', { digits: e.accountDigits }) : '';
    return `${what}${accText}. ${tr('Check the category and account, then save.')}${cat === null ? ` ${tr('Pick a category: this one is new.')}` : ''}`;
  };

  // Remembers which account an SMS's last digits belong to, for next time.
  const rememberSmsAccount = () => {
    if (smsDigits && accountId !== null) setSetting(`sms_acc_${smsDigits}`, String(accountId));
    setSmsDigits(null);
    setSmsFilled(false);
    setSmsOpen(false);
  };

  const save = () => {
    const paise = parseToPaise(amount);
    if (paise === null) {
      Alert.alert(tr('Check the amount'), tr('Enter a number such as 450 or 1200.50.'));
      return;
    }
    if (categoryId === null || accountId === null) return;
    if (friendsOn && kind === 'expense') {
      const shares = computeShares(paise, friendSplit);
      if (typeof shares === 'string') {
        Alert.alert(tr('Check the split'), shares);
        return;
      }
      const snap = shares.mePaise > 0 ? snapshotBeforeSave([categoryId], date) : null;
      const r = addFriendSplit({
        totalPaise: paise, mePaise: shares.mePaise, categoryId, accountId, date, note: note.trim(), tag,
        friends: friendSplit.friends.map((f, i) => ({ person: f.person, phone: f.phone, amountPaise: shares.friendsPaise[i] })),
      });
      if (typeof r === 'string') {
        Alert.alert(tr('Cannot save the split'), r);
        return;
      }
      setSetting(`last_cat_${kind}`, String(categoryId));
      setSetting('last_account', String(accountId));
      rememberSmsAccount();
      const owed = shares.friendsPaise.reduce((t, x) => t + x, 0);
      const names = namesText(friendSplit.friends.map((f) => f.person));
      const warn = alertsAfterSave(snap, [{ categoryId, amountPaise: shares.mePaise }]);
      showToast(tr('Split saved: {names} {v} you {owed}{v2}', { names: names, v: friendSplit.friends.length === 1 ? 'owes' : 'owe', owed: rupees(owed), v2: warn ? `. ${warn}` : '' }));
      success();
      setAmount('');
      setNote('');
      setTag('');
      setFriendsOn(false);
      setFriendSplit({ friends: [], includeMe: true, equal: true });
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }
    if (split) {
      const ps = parts.map((p) => ({ categoryId: p.categoryId, amountPaise: parseToPaise(p.amount) }));
      if (ps.some((p) => p.categoryId === null || p.amountPaise === null)) {
        Alert.alert(tr('Check the parts'), tr('Give every part a category and an amount.'));
        return;
      }
      const snap = kind === 'expense' ? snapshotBeforeSave(ps.map((p) => p.categoryId as number), date) : null;
      const err = addSplitTransactions(
        { kind, accountId, date, note: note.trim(), tag },
        ps.map((p) => ({ categoryId: p.categoryId as number, amountPaise: p.amountPaise as number })),
        paise,
      );
      if (err) {
        Alert.alert(tr('Check the parts'), err);
        return;
      }
      setSetting('last_account', String(accountId));
      rememberSmsAccount();
      const warn = alertsAfterSave(snap, ps.map((p) => ({ categoryId: p.categoryId as number, amountPaise: p.amountPaise as number })));
      showToast(tr('Split saved: {paise} in {length} parts{v}', { paise: rupees(paise), length: ps.length, v: warn ? `. ${warn}` : '' }));
      success();
      setAmount('');
      setNote('');
      setTag('');
      setSplit(false);
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }
    const snap = kind === 'expense' ? snapshotBeforeSave([categoryId], date) : null;
    const id = addTransaction({ kind, amountPaise: paise, categoryId, accountId, date, note: note.trim(), tag });
    if (receipt) {
      try {
        setReceipt(id, saveReceipt(receipt, id));
      } catch {
        Alert.alert(tr('Photo not saved'), tr('The entry is saved, but the receipt photo could not be kept. Add it again from Entries.'));
      }
      setReceiptUri(null);
    }
    const warn = alertsAfterSave(snap, [{ categoryId, amountPaise: paise }]);
    rememberSmsAccount();
    setSetting(`last_cat_${kind}`, String(categoryId));
    setSetting('last_account', String(accountId));
    const catName = categoryLabel(categories, categoryId);
    showToast(tr('{v} saved: {paise} · {catName}{v2}', { v: kind === 'income' ? tr('Income') : tr('Expense'), paise: rupees(paise), catName: catName, v2: warn ? `. ${warn}` : '' }));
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
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <View style={styles.toggle}>
        {(['expense', 'income'] as Kind[]).map((k) => (
          <Pressable key={k} style={[styles.toggleBtn, kind === k && styles.toggleOn]} onPress={() => setKind(k)} accessibilityRole="button">
            <Text style={[styles.toggleText, kind === k && styles.toggleTextOn]}>{k === 'expense' ? tr('Expense') : tr('Income')}</Text>
          </Pressable>
        ))}
      </View>

      {smsOpen ? (
        <SmsPaste key={sharedSms?.at ?? 0} initialText={sharedSms?.text} onFill={fillFromSms} onClose={() => setSmsOpen(false)} />
      ) : (
        <Pressable style={styles.smsBtn} onPress={() => setSmsOpen(true)} accessibilityRole="button">
          <Ionicons name="chatbox-ellipses-outline" size={18} color={colors.accent} />
          <Text style={styles.smsBtnText}>{tr('Paste a bank SMS')}</Text>
          <Text style={styles.smsBtnSub}>{tr('fills this in for you')}</Text>
        </Pressable>
      )}

      {recent.length > 0 && !smsFilled && (
        <View>
          <Text style={styles.label}>{tr('Repeat a recent entry')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {recent.map((t, i) => (
              <Chip key={i} label={`${t.note || t.categoryName} · ${rupees(t.amountPaise)}`} onPress={() => applyTemplate(t)} />
            ))}
          </ScrollView>
        </View>
      )}

      <AmountInput big inputRef={amountRef} value={amount} onChangeText={setAmount} />

      {split ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>{tr('Split the total between categories')}</Text>
          {parts.map((p, i) => (
            <View key={i} style={styles.part}>
              <CategoryPicker categories={categories} value={p.categoryId} onChange={(id) => setPart(i, { categoryId: id })} />
              <View style={styles.partRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={groupIndian(p.amount)}
                  onChangeText={(t) => setPart(i, { amount: cleanAmount(t) })}
                  keyboardType="decimal-pad"
                  placeholder={tr('Amount')}
                  placeholderTextColor={colors.muted}
                />
                {parts.length > 2 && <Button title={tr('Remove')} variant="secondary" onPress={() => setParts((ps) => ps.filter((_, j) => j !== i))} />}
              </View>
            </View>
          ))}
          <Text style={{ color: total !== null && partsSum === total ? colors.income : colors.muted }}>
            {total === null ? tr('Enter the total above first.') : partsSum === total ? tr('Parts match the total.') : tr('Left to share: {rupees}', { rupees: rupees(total - partsSum) })}
          </Text>
          <Button title={tr('Add another part')} variant="secondary" onPress={() => setParts((ps) => [...ps, { categoryId: categories[0]?.id ?? null, amount: '' }])} />
          <Button title={tr('Back to a single category')} variant="secondary" onPress={() => setSplit(false)} />
        </View>
      ) : (
        <>
          <Text style={styles.label}>{tr('Category')}</Text>
          <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
          {!friendsOn ? (
            <View style={styles.chips}>
              <Chip label={tr('Split between categories')} onPress={() => setSplit(true)} />
              {kind === 'expense' ? <Chip label={tr('Split with friends')} onPress={() => setFriendsOn(true)} /> : null}
            </View>
          ) : null}
        </>
      )}

      {friendsOn && kind === 'expense' && !split ? (
        <>
          <FriendSplit totalPaise={total} state={friendSplit} onChange={setFriendSplit} people={people} categoryName={categoryLabel(categories, categoryId)} />
          <Button title={tr('Not split with friends')} variant="secondary" onPress={() => setFriendsOn(false)} />
        </>
      ) : null}

      <Text style={styles.label}>{tr('Account')}</Text>
      <View style={styles.chips}>
        {accounts.map((a) => (
          <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
        ))}
      </View>

      <Text style={styles.label}>{tr('Date')}</Text>
      <DateField value={date} onChange={setDate} chips />

      <Text style={styles.label}>{tr('Note (optional)')}</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder={tr('What was it for?')} placeholderTextColor={colors.muted} returnKeyType="done" onSubmitEditing={save} />

      <TagField key={formKey} value={tag} onChange={setTag} />
      {!split && !friendsOn ? <ReceiptField uri={receipt} onChange={setReceiptUri} /> : null}

      {smsFilled && total !== null && hasSimilarEntry(kind, total, date) ? (
        <Text style={styles.dupe}>{tr('An entry of {total} on this day is already saved. If it is this one, there is no need to save it again.', { total: rupees(total) })}</Text>
      ) : null}
      <Button title={kind === 'income' ? tr('Save income') : friendsOn ? tr('Save split') : tr('Save expense')} onPress={save} />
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
  smsBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, minHeight: 46, borderWidth: 1, borderColor: colors.line },
  smsBtnText: { color: colors.accent, fontWeight: '700' },
  smsBtnSub: { color: colors.muted, fontSize: 12, flex: 1 },
  dupe: { color: colors.expense, fontSize: 12, fontWeight: '600', lineHeight: 18 },
  part: { backgroundColor: colors.line, borderRadius: radius, padding: 10, gap: 8 },
  partRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  save: { marginTop: 22, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
