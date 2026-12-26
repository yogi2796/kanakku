import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Shell from '../components/Shell';
import { Chip } from '../components/ui';
import {
  AccountBalance,
  Transfer,
  addTransfer,
  deleteTransfer,
  listAccountBalances,
  listTransfers,
  restoreSnapshot,
  setOpeningBalance,
  takeSnapshot,
} from '../db';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import AmountInput from '../components/AmountInput';
import DateField from '../components/DateField';
import { parseToPaise, rupees, todayIso } from '../format';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

export default function AccountsScreen({ onBack }: { onBack: () => void }) {
  const [accounts, setAccounts] = useState<AccountBalance[]>(listAccountBalances);
  const [transfers, setTransfers] = useState<Transfer[]>(listTransfers);
  const [openingFor, setOpeningFor] = useState<number | null>(null);
  const [openingText, setOpeningText] = useState('');
  const [fromId, setFromId] = useState<number | null>(accounts[0]?.id ?? null);
  const [toId, setToId] = useState<number | null>(accounts[1]?.id ?? null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');

  const reload = () => {
    setAccounts(listAccountBalances());
    setTransfers(listTransfers());
  };

  const saveOpening = (id: number) => {
    const raw = openingText.trim();
    const paise = raw === '' || raw === '0' ? 0 : parseToPaise(raw);
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 25000, or 0.'));
    setOpeningBalance(id, paise);
    setOpeningFor(null);
    reload();
  };

  const transfer = () => {
    const paise = parseToPaise(amount);
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 5000.'));
    if (fromId === null || toId === null) return;
    const err = addTransfer({ fromId, toId, amountPaise: paise, date, note: note.trim() });
    if (err) return Alert.alert(tr('Cannot transfer'), err);
    setAmount('');
    setNote('');
    reload();
  };

  const remove = (t: Transfer) =>
    confirmDelete(tr('Delete this transfer of {amountPaise}?', { amountPaise: rupees(t.amountPaise) }), tr('{fromName} to {toName}. You can undo right after.', { fromName: t.fromName, toName: t.toName }), () => {
      const snap = takeSnapshot('transfer', t.id);
      deleteTransfer(t.id);
      reload();
      showToast(tr('Transfer deleted: {amountPaise}', { amountPaise: rupees(t.amountPaise) }), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
    });

  const chips = (selected: number | null, pick: (id: number) => void) => (
    <View style={styles.chips}>
      {accounts.map((a) => (
        <Chip key={a.id} label={a.name} selected={selected === a.id} onPress={() => pick(a.id)} />
      ))}
    </View>
  );

  return (
    <Shell title={tr('Account balances')} onBack={onBack}>
      <Text style={styles.meta}>
        {tr('Balance = opening balance + income - expenses, adjusted for transfers. Set each opening balance to what the account holds before your first entry.')}</Text>
      {accounts.map((a) => (
        <View key={a.id} style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.name}>{a.name}</Text>
            <Text style={[styles.bal, { color: a.balancePaise >= 0 ? colors.income : colors.expense }]}>{rupees(a.balancePaise)}</Text>
          </View>
          {openingFor === a.id ? (
            <View style={styles.row}>
              <View style={styles.flex}>
                <AmountInput onCard value={openingText} onChangeText={setOpeningText} placeholder={tr('Opening balance')} />
              </View>
              <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => saveOpening(a.id)}><Text style={styles.link}>{tr('Save')}</Text></Pressable>
              <Pressable onPress={() => setOpeningFor(null)}><Text style={styles.meta}>{tr('Cancel')}</Text></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => { setOpeningFor(a.id); setOpeningText(a.openingPaise ? String(a.openingPaise / 100) : ''); }}>
              <Text style={styles.link}>{tr('Opening balance {openingPaise} · change', { openingPaise: rupees(a.openingPaise) })}</Text>
            </Pressable>
          )}
        </View>
      ))}

      <View style={styles.card}>
        <Text style={styles.name}>{tr('Move money between accounts')}</Text>
        <Text style={styles.meta}>{tr('From')}</Text>
        {chips(fromId, setFromId)}
        <Text style={styles.meta}>{tr('To')}</Text>
        {chips(toId, setToId)}
        <AmountInput onCard value={amount} onChangeText={setAmount} placeholder={tr('Amount')} />
        <DateField onCard chips value={date} onChange={setDate} />
        <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder={tr('Note (optional)')} placeholderTextColor={colors.muted} />
        <Pressable style={styles.btn} onPress={transfer}><Text style={styles.btnText}>{tr('Record transfer')}</Text></Pressable>
        <Text style={styles.meta}>{tr('Transfers change balances only. They are not income or spending.')}</Text>
      </View>

      {transfers.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.name}>{tr('Recent transfers')}</Text>
          {transfers.map((t) => (
            <View key={t.id} style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.text}>{t.fromName} → {t.toName} · {rupees(t.amountPaise)}</Text>
                <Text style={styles.meta}>{t.date}{t.note ? ` · ${t.note}` : ''}</Text>
              </View>
              <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => remove(t)}><Text style={styles.danger}>{tr('Delete')}</Text></Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { color: colors.text },
  bal: { fontSize: 20, fontWeight: '700' },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13 },
  danger: { color: colors.expense, fontWeight: '600', fontSize: 13 },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.bg },
  chipOn: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  btn: { backgroundColor: colors.accentFill, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#ffffff', fontWeight: '700' },
});
