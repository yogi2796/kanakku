import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Debt,
  DebtPayment,
  addDebt,
  addPayment,
  addPaymentSchedule,
  debtIdByName,
  emiFor,
  monthRange,
  payoffWithInterest,
  recalcInterest,
  updateDebt,
  updatePayment,
} from '../db';
import { DEBT_TYPES, debtType, isCard } from '../debtTypes';
import AmountInput from '../components/AmountInput';
import { Button } from '../components/ui';
import BackHeader from '../components/BackHeader';
import DateField from '../components/DateField';
import { currentMonth, parseToPaise, rupees } from '../format';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function parseDay(s: string): number | null | 'bad' {
  if (s.trim() === '') return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 'bad';
}

// Month, To month and EMI amount, with a "work it out from the rate" shortcut. Used when adding a loan and
// on its own screen for adding more months later.
function EmiFields(props: {
  from: string; setFrom: (v: string) => void;
  to: string; setTo: (v: string) => void;
  amount: string; setAmount: (v: string) => void;
  principalPaise: number | null; ratePct: number;
}) {
  const { from, to } = props;
  const months = MONTH_RE.test(from) && MONTH_RE.test(to) ? monthRange(from, to).length : 0;
  const emi = props.principalPaise && months ? emiFor(props.principalPaise, props.ratePct, months) : 0;
  const paise = parseToPaise(props.amount);
  return (
    <>
      <View style={styles.twoCol}>
        <View style={styles.flex}>
          <Text style={styles.label}>{tr('First EMI month')}</Text>
          <DateField monthOnly value={from} onChange={props.setFrom} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.label}>{tr('Last EMI month')}</Text>
          <DateField monthOnly value={to} onChange={props.setTo} />
        </View>
      </View>
      <Text style={styles.label}>{tr('EMI each month (₹)')}</Text>
      <AmountInput value={props.amount} onChangeText={props.setAmount} />
      {emi > 0 ? (
        <Pressable onPress={() => props.setAmount(String(emi / 100))} style={styles.suggest} accessibilityRole="button">
          <Ionicons name="calculator-outline" size={16} color={colors.accent} />
          <Text style={styles.link}>
            {tr('{v} Tap to use it.', { v: props.ratePct > 0 ? tr('At {ratePct}% over {months} months the EMI is {emi}.', { ratePct: props.ratePct, months: months, emi: rupees(emi) }) : tr('{rupees} over {months} months is {emi} a month.', { rupees: rupees(props.principalPaise ?? 0), months: months, emi: rupees(emi) }) })}</Text>
        </Pressable>
      ) : null}
      {months > 0 && paise ? (
        <Text style={styles.summary}>
          {tr('{months} {v} · {rupees} in all', { months: months, v: months === 1 ? 'payment' : 'payments', rupees: rupees(paise * months) })}</Text>
      ) : null}
      {MONTH_RE.test(from) && MONTH_RE.test(to) && months === 0 ? <Text style={styles.warn}>{tr('The last month is before the first month.')}</Text> : null}
    </>
  );
}

function checkEmi(from: string, to: string, amount: string): { from: string; to: string; paise: number } | string {
  const paise = parseToPaise(amount);
  if (!MONTH_RE.test(from) || !MONTH_RE.test(to)) return tr('Pick the first and last EMI months.');
  if (monthRange(from, to).length === 0) return tr('The last month is before the first month.');
  if (paise === null) return tr('Enter the EMI amount, such as 12500.');
  return { from, to, paise };
}

export function DebtForm({ debt, onDone }: { debt: Debt | null; onDone: (newId?: number) => void }) {
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [type, setType] = useState(debt?.type ?? 'personal');
  const [name, setName] = useState(debt?.name ?? '');
  const [amount, setAmount] = useState(debt ? String(debt.principalPaise / 100) : '');
  const [note, setNote] = useState(debt?.note ?? '');
  const [rate, setRate] = useState(debt && debt.ratePct > 0 ? String(debt.ratePct) : '');
  const [start, setStart] = useState(debt?.interestStart ?? '');
  const [dueDay, setDueDay] = useState(debt?.dueDay ? String(debt.dueDay) : '');
  const [logExpense, setLogExpense] = useState(debt ? debt.logExpense : true);
  const [touchedLog, setTouchedLog] = useState(false);
  // Monthly EMIs for a new loan (optional)
  const [withEmi, setWithEmi] = useState(false);
  const [emiFrom, setEmiFrom] = useState(currentMonth());
  const [emiTo, setEmiTo] = useState('');
  const [emiAmt, setEmiAmt] = useState('');

  const card = isCard(type);
  const t = debtType(type);
  const ratePct = Number(rate) > 0 ? Number(rate) : 0;

  const pickType = (k: string) => {
    setType(k);
    // Card purchases are usually entered as expenses already, so paying the bill should not add another.
    if (!debt && !touchedLog) setLogExpense(!isCard(k));
  };

  const save = () => {
    const principal = parseToPaise(amount);
    if (!name.trim()) return Alert.alert(tr('Enter a name'));
    if (principal === null) return Alert.alert(tr('Check the amount'), card ? tr('Enter the card limit, such as 100000.') : tr('Enter the amount borrowed, such as 50000.'));
    const rPct = rate.trim() === '' || card ? 0 : Number(rate);
    if (!Number.isFinite(rPct) || rPct < 0 || rPct > 100) return Alert.alert(tr('Check the rate'), tr('Enter a yearly rate such as 8.5, or leave it empty.'));
    const interestStart = rPct > 0 && MONTH_RE.test(start.trim()) ? start.trim() : rPct > 0 && withEmi ? emiFrom : null;
    if (rPct > 0 && !interestStart) return Alert.alert(tr('Check the month'), tr('Pick the month interest starts from.'));
    const day = parseDay(dueDay);
    if (day === 'bad') return Alert.alert(tr('Check the due day'), tr('Enter a day of the month from 1 to 31, or leave it empty.'));
    const emi = !debt && withEmi && !card ? checkEmi(emiFrom, emiTo, emiAmt) : null;
    if (typeof emi === 'string') return Alert.alert(tr('Check the EMI'), emi);

    const input = { name: name.trim(), principalPaise: principal, note: note.trim(), ratePct: rPct, interestStart, type, dueDay: day, logExpense };
    const err = debt ? updateDebt(debt.id, input) : addDebt(input);
    if (err) return Alert.alert(tr('Cannot save'), err);
    if (debt) {
      recalcInterest(debt.id);
      return onDone();
    }
    const id = debtIdByName(input.name) ?? undefined;
    if (id !== undefined && emi) addPaymentSchedule(id, emi.from, emi.to, emi.paise);
    onDone(id);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={debt ? tr('Edit debt') : tr('Add a debt')} onBack={() => onDone()} />

      <Text style={styles.label}>{tr('Type')}</Text>
      <View style={styles.typeGrid}>
        {DEBT_TYPES.map((dt) => {
          const on = dt.key === type;
          return (
            <Pressable
              key={dt.key}
              onPress={() => pickType(dt.key)}
              style={[styles.typeChip, on && { backgroundColor: tint(dt.color, 0.14), borderColor: dt.color }]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Ionicons name={dt.icon} size={16} color={on ? dt.color : colors.muted} />
              <Text style={[styles.typeText, on && { color: dt.color }]}>{dt.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>{card ? tr('Card name') : tr('Name')}</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder={t.example}
        placeholderTextColor={colors.muted}
        returnKeyType="next"
        onSubmitEditing={() => amountRef.current?.focus()}
      />
      <Text style={styles.label}>{card ? tr('Credit limit (₹)') : tr('Amount borrowed (₹)')}</Text>
      <AmountInput inputRef={amountRef} value={amount} onChangeText={setAmount} />

      <Text style={styles.label}>{card ? tr('Bill due day (1-31, optional)') : tr('EMI due day (1-31, optional)')}</Text>
      <TextInput
        style={styles.input}
        value={dueDay}
        onChangeText={(v) => setDueDay(v.replace(/[^0-9]/g, '').slice(0, 2))}
        keyboardType="number-pad"
        placeholder="e.g. 5"
        placeholderTextColor={colors.muted}
      />

      {!card ? (
        <>
          <Text style={styles.label}>{tr('Yearly interest rate % (optional)')}</Text>
          <TextInput style={styles.input} value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder="e.g. 8.5" placeholderTextColor={colors.muted} />
          {ratePct > 0 && !(withEmi && !debt) ? (
            <>
              <Text style={styles.label}>{tr('Interest counted from')}</Text>
              <DateField monthOnly value={start} onChange={setStart} />
              <Text style={styles.hint}>
                {tr('With a rate, a debt that has one payment is set to the amount borrowed plus simple interest up to the month of that payment.')}</Text>
            </>
          ) : null}
        </>
      ) : null}

      <Text style={styles.label}>{tr('Note (optional)')}</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} />

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={styles.switchTitle}>{tr('Add an expense when I mark a payment paid')}</Text>
          <Text style={styles.hint}>
            {card
              ? tr('Leave this off if you already enter your card purchases as expenses, so they are not counted twice.')
              : tr('The payment shows in Entries under "EMI / Debt" and in your reports.')}
          </Text>
        </View>
        <Switch value={logExpense} onValueChange={(v) => { setLogExpense(v); setTouchedLog(true); }} />
      </View>

      {!debt && !card ? (
        <View style={[styles.emiBox, withEmi && styles.emiBoxOn]}>
          <Pressable style={styles.switchRow} onPress={() => setWithEmi(!withEmi)} accessibilityRole="switch" accessibilityState={{ checked: withEmi }}>
            <Ionicons name="repeat-outline" size={22} color={colors.accent} />
            <View style={styles.flex}>
              <Text style={styles.switchTitle}>{tr('Monthly EMI')}</Text>
              <Text style={styles.hint}>{tr('Plan the same payment every month, from one month to another.')}</Text>
            </View>
            <Switch value={withEmi} onValueChange={setWithEmi} />
          </Pressable>
          {withEmi ? (
            <EmiFields
              from={emiFrom} setFrom={setEmiFrom} to={emiTo} setTo={setEmiTo} amount={emiAmt} setAmount={setEmiAmt}
              principalPaise={parseToPaise(amount)} ratePct={ratePct}
            />
          ) : null}
        </View>
      ) : null}

      <Button title={tr('Save')} onPress={save} />
    </ScrollView>
  );
}

// Adds monthly EMIs to an existing debt.
export function ScheduleForm({ debt, onDone }: { debt: Debt; onDone: () => void }) {
  const [from, setFrom] = useState(debt.nextMonth ?? currentMonth());
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState(debt.nextPaise ? String(debt.nextPaise / 100) : '');
  const card = isCard(debt.type);

  const save = () => {
    const emi = checkEmi(from, to, amount);
    if (typeof emi === 'string') return Alert.alert(tr('Check the EMI'), emi);
    const r = addPaymentSchedule(debt.id, emi.from, emi.to, emi.paise);
    if (r.skipped > 0) {
      Alert.alert(
        tr('Added {added} {v}', { added: r.added, v: r.added === 1 ? 'payment' : 'payments' }),
        tr('{skipped} {v} left as they were.', { skipped: r.skipped, v: r.skipped === 1 ? tr('month already had a payment and was') : tr('months already had a payment and were') }),
      );
    }
    onDone();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={card ? tr('Monthly payments') : tr('Monthly EMIs')} onBack={onDone} />
      <Text style={styles.hint}>{tr('{name}: adds one payment for every month in the range. Months that already have a payment are skipped.', { name: debt.name })}</Text>
      <EmiFields
        from={from} setFrom={setFrom} to={to} setTo={setTo} amount={amount} setAmount={setAmount}
        principalPaise={card || debt.paidPaise > 0 || debt.plannedPaise > 0 ? null : debt.principalPaise} ratePct={debt.ratePct}
      />
      <Button title={tr('Add payments')} onPress={save} />
    </ScrollView>
  );
}

export function PaymentForm({ debt, payment, onDone }: { debt: Debt; payment: DebtPayment | null; onDone: () => void }) {
  const card = isCard(debt.type);
  const [month, setMonth] = useState(payment?.month ?? '');
  const [amount, setAmount] = useState(payment ? String(payment.amountPaise / 100) : '');

  const suggestion =
    !card && debt.ratePct > 0 && debt.interestStart && MONTH_RE.test(month.trim())
      ? payoffWithInterest(debt.principalPaise, debt.ratePct, debt.interestStart, month.trim())
      : null;

  const save = () => {
    const paise = parseToPaise(amount);
    if (!MONTH_RE.test(month.trim())) return Alert.alert(tr('Check the month'), tr('Pick a month.'));
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 6000.'));
    if (payment) updatePayment(payment.id, month.trim(), paise);
    else addPayment(debt.id, month.trim(), paise);
    onDone();
  };

  const what = card ? tr('bill') : tr('payment');
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={payment ? tr('Edit {what}', { what: what }) : tr('Add a {what}', { what: what })} onBack={onDone} />
      <Text style={styles.hint}>{debt.name}</Text>
      <Text style={styles.label}>{card ? tr('Bill month') : tr('Month')}</Text>
      <DateField monthOnly value={month} onChange={setMonth} />
      <Text style={styles.label}>{card ? tr('Bill amount (₹)') : tr('Amount (₹)')}</Text>
      <AmountInput value={amount} onChangeText={setAmount} />
      {suggestion !== null ? (
        <Pressable onPress={() => setAmount(String(suggestion / 100))}>
          <Text style={styles.link}>{tr('Borrowed plus interest to that month is {suggestion}. Tap to use it.', { suggestion: rupees(suggestion) })}</Text>
        </Pressable>
      ) : null}
      {card && debt.principalPaise > 0 && (parseToPaise(amount) ?? 0) > debt.principalPaise ? (
        <Text style={styles.warn}>{tr('This is more than the card limit of {principalPaise}.', { principalPaise: rupees(debt.principalPaise) })}</Text>
      ) : null}
      {payment?.paid && debt.logExpense ? <Text style={styles.hint}>{tr('This {what} is marked paid, so its expense entry is updated to the new amount.', { what: what })}</Text> : null}
      <Button title={tr('Save')} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 40 },
  flex: { flex: 1 },
  label: { marginTop: 8, fontSize: 13, color: colors.muted },
  hint: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  warn: { fontSize: 12, color: colors.expense, fontWeight: '600' },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13, flex: 1 },
  summary: { fontSize: 13, color: colors.text, fontWeight: '700', marginTop: 2 },
  suggest: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', paddingVertical: 4 },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  twoCol: { flexDirection: 'row', gap: 10 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  typeText: { fontSize: 13, fontWeight: '600', color: colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  switchTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  emiBox: { backgroundColor: colors.card, borderRadius: radius + 4, padding: 12, paddingTop: 2, gap: 6, marginTop: 8, borderWidth: 1, borderColor: colors.line },
  emiBoxOn: { borderColor: colors.accent },
});
