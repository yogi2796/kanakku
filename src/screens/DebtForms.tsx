import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { Debt, DebtPayment, addDebt, addPayment, payoffWithInterest, recalcInterest, updateDebt, updatePayment } from '../db';
import AmountInput from '../components/AmountInput';
import { Button } from '../components/ui';
import BackHeader from '../components/BackHeader';
import DateField from '../components/DateField';
import { parseToPaise, rupees } from '../format';
import { colors, radius } from '../theme';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function DebtForm({ debt, onDone }: { debt: Debt | null; onDone: () => void }) {
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const noteRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const rateRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [name, setName] = useState(debt?.name ?? '');
  const [amount, setAmount] = useState(debt ? String(debt.principalPaise / 100) : '');
  const [note, setNote] = useState(debt?.note ?? '');
  const [rate, setRate] = useState(debt && debt.ratePct > 0 ? String(debt.ratePct) : '');
  const [start, setStart] = useState(debt?.interestStart ?? '');

  const save = () => {
    const principal = parseToPaise(amount);
    if (!name.trim()) return Alert.alert('Enter a name');
    if (principal === null) return Alert.alert('Check the amount', 'Enter the amount borrowed, such as 50000.');
    const ratePct = rate.trim() === '' ? 0 : Number(rate);
    if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 100) return Alert.alert('Check the rate', 'Enter a yearly rate such as 8.5, or leave it empty.');
    if (ratePct > 0 && !MONTH_RE.test(start.trim())) return Alert.alert('Check the month', 'Interest starts in a month written like 2026-10.');
    const input = { name: name.trim(), principalPaise: principal, note: note.trim(), ratePct, interestStart: ratePct > 0 ? start.trim() : null };
    const err = debt ? updateDebt(debt.id, input) : addDebt(input);
    if (err) return Alert.alert('Cannot save', err);
    if (debt) recalcInterest(debt.id);
    onDone();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <BackHeader title={debt ? 'Edit debt' : 'Add a debt'} onBack={onDone} />
      <Text style={styles.label}>Name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} returnKeyType="next" onSubmitEditing={() => amountRef.current?.focus()} />
      <Text style={styles.label}>Amount borrowed (₹)</Text>
      <AmountInput inputRef={amountRef} value={amount} onChangeText={setAmount} />
      <Text style={styles.label}>Note (optional)</Text>
      <TextInput ref={noteRef} style={styles.input} value={note} onChangeText={setNote} returnKeyType="next" onSubmitEditing={() => rateRef.current?.focus()} />
      <Text style={styles.label}>Yearly interest rate % (optional, simple interest)</Text>
      <TextInput ref={rateRef} style={styles.input} value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder="e.g. 8.5" placeholderTextColor={colors.muted} returnKeyType="done" />
      <Text style={styles.label}>Interest counted from</Text>
      <DateField monthOnly value={start} onChange={setStart} />
      <Text style={styles.hint}>
        With a rate, a debt that has one payment is set to the amount borrowed plus interest up to the month of that payment
        (months counted from the start month, inclusive).
      </Text>
      <Button title="Save" onPress={save} />
    </ScrollView>
  );
}

export function PaymentForm({ debt, payment, onDone }: { debt: Debt; payment: DebtPayment | null; onDone: () => void }) {
  const [month, setMonth] = useState(payment?.month ?? '');
  const [amount, setAmount] = useState(payment ? String(payment.amountPaise / 100) : '');

  const suggestion =
    debt.ratePct > 0 && debt.interestStart && MONTH_RE.test(month.trim())
      ? payoffWithInterest(debt.principalPaise, debt.ratePct, debt.interestStart, month.trim())
      : null;

  const save = () => {
    const paise = parseToPaise(amount);
    if (!MONTH_RE.test(month.trim())) return Alert.alert('Check the month', 'Write it like 2027-03.');
    if (paise === null) return Alert.alert('Check the amount', 'Enter a number such as 6000.');
    if (payment) updatePayment(payment.id, month.trim(), paise);
    else addPayment(debt.id, month.trim(), paise);
    onDone();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <BackHeader title={payment ? 'Edit payment' : 'Add a payment'} onBack={onDone} />
      <Text style={styles.hint}>{debt.name}</Text>
      <Text style={styles.label}>Month</Text>
      <DateField monthOnly value={month} onChange={setMonth} />
      <Text style={styles.label}>Amount (₹)</Text>
      <AmountInput value={amount} onChangeText={setAmount} />
      {suggestion !== null ? (
        <Pressable onPress={() => setAmount(String(suggestion / 100))}>
          <Text style={styles.link}>Borrowed plus interest to that month is {rupees(suggestion)}. Tap to use it.</Text>
        </Pressable>
      ) : null}
      {payment?.paid ? <Text style={styles.hint}>This payment is marked paid, so its expense entry is updated to the new amount.</Text> : null}
      <Button title="Save" onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 40 },
  back: { color: colors.accent, fontWeight: '600', fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '700', color: colors.text },
  label: { marginTop: 8, fontSize: 13, color: colors.muted },
  hint: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13 },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  save: { marginTop: 18, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
