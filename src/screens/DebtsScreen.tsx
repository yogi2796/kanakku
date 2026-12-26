import React, { useCallback, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  Debt,
  DebtPayment,
  deleteDebt,
  deletePayment,
  listDebtPayments,
  listDebts,
  recalcInterest,
  restoreSnapshot,
  setPaymentPaid,
  takeSnapshot,
} from '../db';
import { showToast } from '../toast';
import { rupees, todayIso } from '../format';
import { refreshRemindersOnStart } from '../reminders';
import BackHeader from '../components/BackHeader';
import EmptyState from '../components/EmptyState';
import ProgressBar from '../components/ProgressBar';
import { success, tick } from '../haptics';
import { colors, radius } from '../theme';
import { DebtForm, PaymentForm } from './DebtForms';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

type View_ =
  | { t: 'list' }
  | { t: 'detail'; id: number }
  | { t: 'debtForm'; id: number | null }
  | { t: 'payForm'; debtId: number; payId: number | null };

export default function DebtsScreen() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [view, setView] = useState<View_>({ t: 'list' });
  const [payments, setPayments] = useState<DebtPayment[]>([]);

  const detailId = view.t === 'detail' ? view.id : view.t === 'payForm' ? view.debtId : null;

  const reload = useCallback(() => {
    setDebts(listDebts());
    if (detailId !== null) setPayments(listDebtPayments(detailId));
  }, [detailId]);

  const go = (v: View_) => {
    setView(v);
  };

  useFocusEffect(
    useCallback(() => {
      reload();
      // Android back button steps out of a form or detail view first.
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (view.t === 'list') return false;
        if (view.t === 'payForm') setView({ t: 'detail', id: view.debtId });
        else if (view.t === 'debtForm' && view.id !== null) setView({ t: 'detail', id: view.id });
        else setView({ t: 'list' });
        return true;
      });
      return () => sub.remove();
    }, [reload, view]),
  );

  const toggle = (p: DebtPayment) => {
    if (p.paid) tick();
    else success();
    setPaymentPaid(p.id, !p.paid, todayIso());
    void refreshRemindersOnStart();
    reload();
  };

  const totalPlanned = debts.reduce((s, d) => s + d.plannedPaise, 0);
  const totalPaid = debts.reduce((s, d) => s + d.paidPaise, 0);

  const done = (next: View_) => () => {
    void refreshRemindersOnStart();
    setDebts(listDebts());
    if (next.t === 'detail') setPayments(listDebtPayments(next.id));
    setView(next);
  };

  if (view.t === 'debtForm') {
    const d = view.id === null ? null : (debts.find((x) => x.id === view.id) ?? null);
    return <DebtForm key={view.id ?? 'new'} debt={d} onDone={done(view.id === null ? { t: 'list' } : { t: 'detail', id: view.id })} />;
  }
  if (view.t === 'payForm') {
    const d = debts.find((x) => x.id === view.debtId);
    if (!d) return null;
    const p = view.payId === null ? null : (payments.find((x) => x.id === view.payId) ?? null);
    return <PaymentForm key={view.payId ?? 'new'} debt={d} payment={p} onDone={done({ t: 'detail', id: view.debtId })} />;
  }

  if (view.t === 'detail') {
    const d = debts.find((x) => x.id === view.id);
    if (!d) return null;
    const canRecalc = d.ratePct > 0 && !!d.interestStart && payments.length === 1 && !payments[0].paid;
    const removeDebt = () => {
      const snap = takeSnapshot('debt', d.id);
      deleteDebt(d.id);
      done({ t: 'list' })();
      showToast(`Deleted ${d.name}`, { label: 'Undo', onPress: () => { restoreSnapshot(snap); reload(); } });
    };
    const removePay = (p: DebtPayment) => {
      const snap = takeSnapshot('payment', p.id);
      deletePayment(p.id);
      reload();
      showToast('Payment deleted', { label: 'Undo', onPress: () => { restoreSnapshot(snap); reload(); } });
    };
    const payMenu = (p: DebtPayment) =>
      Alert.alert(monthLabel(p.month), rupees(p.amountPaise), [
        { text: 'Edit', onPress: () => go({ t: 'payForm', debtId: d.id, payId: p.id }) },
        { text: 'Delete', style: 'destructive', onPress: () => removePay(p) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <BackHeader title={d.name} onBack={() => go({ t: 'list' })} />
        <Text style={styles.meta}>Borrowed {rupees(d.principalPaise)}</Text>
        {d.ratePct > 0 ? <Text style={styles.meta}>Interest {d.ratePct}% a year (simple) from {d.interestStart}</Text> : null}
        {d.note ? <Text style={styles.meta}>{d.note}</Text> : null}
        <Text style={styles.meta}>Paid {rupees(d.paidPaise)} of {rupees(d.plannedPaise)} planned</Text>
        <View style={styles.actions}>
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => go({ t: 'debtForm', id: d.id })}><Text style={styles.link}>Edit debt</Text></Pressable>
          {canRecalc ? (
            <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => { recalcInterest(d.id); reload(); }}><Text style={styles.link}>Recalculate from rate</Text></Pressable>
          ) : null}
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={removeDebt}><Text style={styles.danger}>Delete debt</Text></Pressable>
        </View>
        {payments.map((p) => (
          <Pressable key={p.id} style={styles.card} onPress={() => toggle(p)}>
            <View style={[styles.box, p.paid && styles.boxOn]}>{p.paid ? <Text style={styles.tick}>✓</Text> : null}</View>
            <Text style={[styles.flex, styles.name]}>{monthLabel(p.month)}</Text>
            <Text style={[styles.amt, p.paid && styles.done]}>{rupees(p.amountPaise)}</Text>
            <Pressable onPress={() => payMenu(p)} style={styles.dots} accessibilityLabel="More actions">
              <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
            </Pressable>
          </Pressable>
        ))}
        <Pressable style={styles.add} onPress={() => go({ t: 'payForm', debtId: d.id, payId: null })}>
          <Text style={styles.addText}>+ Add a payment</Text>
        </Pressable>
        <Text style={styles.hint}>Tap a row to mark it paid or unpaid. Marking paid adds an expense for today to Entries; unmarking removes it.</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.summary}>
        <Text style={styles.sumLabel}>Still to pay (plan)</Text>
        <Text style={styles.sumValue}>{rupees(totalPlanned - totalPaid)}</Text>
        <Text style={styles.sumSub}>Paid {rupees(totalPaid)} of {rupees(totalPlanned)}</Text>
      </View>
      {debts.map((d) => {
        const pct = d.plannedPaise ? Math.min(100, Math.round((d.paidPaise / d.plannedPaise) * 100)) : 0;
        const cleared = d.plannedPaise > 0 && d.paidPaise >= d.plannedPaise;
        return (
          <Pressable
            key={d.id}
            style={styles.debt}
            onPress={() => {
              setPayments(listDebtPayments(d.id));
              go({ t: 'detail', id: d.id });
            }}
          >
            <View style={styles.row}>
              <Text style={[styles.name, styles.flex]}>{d.name}</Text>
              <Text style={styles.amt}>{rupees(d.plannedPaise - d.paidPaise)}</Text>
            </View>
            <ProgressBar pct={pct} />
            <Text style={styles.meta}>
              {cleared ? 'Cleared' : `Next: ${d.nextMonth ? monthLabel(d.nextMonth) : '-'}`} · {pct}% paid
            </Text>
          </Pressable>
        );
      })}
      {debts.length === 0 ? (
        <EmptyState icon="cash-outline" title="No debts" text="Add a debt to plan and track its payments." />
      ) : null}
      <Pressable style={styles.add} onPress={() => go({ t: 'debtForm', id: null })}>
        <Text style={styles.addText}>+ Add a debt</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  flex: { flex: 1 },
  dots: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  summary: { backgroundColor: colors.accentFill, borderRadius: radius, padding: 18, gap: 4 },
  sumLabel: { color: '#dbe4ff', fontSize: 13 },
  sumValue: { color: '#ffffff', fontSize: 30, fontWeight: '700' },
  sumSub: { color: '#dbe4ff', fontSize: 13 },
  debt: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 18, flexWrap: 'wrap' },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  amt: { fontSize: 16, fontWeight: '700', color: colors.expense },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  meta: { fontSize: 12, color: colors.muted },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13 },
  danger: { color: colors.expense, fontWeight: '600', fontSize: 13 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.income },
  back: { color: colors.accent, fontWeight: '600', fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '700', color: colors.text },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius, padding: 14 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.income, borderColor: colors.income },
  tick: { color: '#ffffff', fontWeight: '700' },
  add: { backgroundColor: colors.card, borderRadius: radius, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: colors.line },
  addText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 8 },
});
