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
import { AddButton, IconBubble, LetterBubble, Panel, SectionHeader, shared } from '../components/Display';
import ProgressBar from '../components/ProgressBar';
import { success, tick } from '../haptics';
import { colors, radius, tint } from '../theme';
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
    const pct = d.plannedPaise ? Math.min(100, Math.round((d.paidPaise / d.plannedPaise) * 100)) : 0;
    const paidCount = payments.filter((p) => p.paid).length;
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <BackHeader title={d.name} onBack={() => go({ t: 'list' })} />

        <View style={shared.hero}>
          <Text style={shared.heroLabel}>Still to pay</Text>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(Math.max(0, d.plannedPaise - d.paidPaise))}</Text>
          <ProgressBar pct={pct} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} />
          <Text style={shared.heroCaption}>Paid {rupees(d.paidPaise)} of {rupees(d.plannedPaise)} planned · {pct}%</Text>
        </View>

        <Panel>
          <InfoRow icon="cash-outline" label="Borrowed" value={rupees(d.principalPaise)} />
          {d.ratePct > 0 ? <InfoRow icon="trending-up-outline" label="Interest" value={`${d.ratePct}% a year, from ${d.interestStart}`} /> : null}
          <InfoRow icon="checkmark-done-outline" label="Payments made" value={`${paidCount} of ${payments.length}`} />
          {d.note ? <InfoRow icon="document-text-outline" label="Note" value={d.note} /> : null}
          <View style={styles.actions}>
            <Pressable style={styles.actionBtn} onPress={() => go({ t: 'debtForm', id: d.id })} accessibilityRole="button">
              <Ionicons name="create-outline" size={16} color={colors.accent} />
              <Text style={styles.link}>Edit</Text>
            </Pressable>
            {canRecalc ? (
              <Pressable style={styles.actionBtn} onPress={() => { recalcInterest(d.id); reload(); }} accessibilityRole="button">
                <Ionicons name="calculator-outline" size={16} color={colors.accent} />
                <Text style={styles.link}>Recalculate from rate</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.actionBtn, styles.actionDanger]} onPress={removeDebt} accessibilityRole="button">
              <Ionicons name="trash-outline" size={16} color={colors.expense} />
              <Text style={styles.danger}>Delete</Text>
            </Pressable>
          </View>
        </Panel>

        <Panel>
          <SectionHeader icon="calendar-outline" color={colors.accent} title="Payment plan" />
          {payments.map((p) => (
            <Pressable key={p.id} style={styles.payRow} onPress={() => toggle(p)} accessibilityRole="checkbox" accessibilityState={{ checked: p.paid }}>
              <Ionicons name={p.paid ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={p.paid ? colors.income : colors.muted} />
              <View style={styles.flex}>
                <Text style={[shared.rowName, p.paid && styles.done]}>{monthLabel(p.month)}</Text>
                <Text style={shared.rowSub}>{p.paid ? 'Paid' : 'Not paid yet'}</Text>
              </View>
              <Text style={[styles.amt, p.paid && styles.done]}>{rupees(p.amountPaise)}</Text>
              <Pressable onPress={() => payMenu(p)} style={styles.dots} accessibilityLabel="More actions">
                <Ionicons name="ellipsis-vertical" size={18} color={colors.muted} />
              </Pressable>
            </Pressable>
          ))}
          {payments.length === 0 ? <Text style={shared.rowSub}>No payments planned yet.</Text> : null}
        </Panel>

        <AddButton label="Add a payment" onPress={() => go({ t: 'payForm', debtId: d.id, payId: null })} />
        <Text style={styles.hint}>Tap a row to mark it paid or unpaid. Marking paid adds an expense for today to Entries; unmarking removes it.</Text>
      </ScrollView>
    );
  }

  const overall = totalPlanned ? Math.min(100, Math.round((totalPaid / totalPlanned) * 100)) : 0;
  const active = debts.filter((d) => !(d.plannedPaise > 0 && d.paidPaise >= d.plannedPaise)).length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={shared.hero}>
        <Text style={shared.heroLabel}>Still to pay (plan)</Text>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(totalPlanned - totalPaid)}</Text>
        <ProgressBar pct={overall} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} />
        <Text style={shared.heroCaption}>{debts.length ? `${overall}% of the plan is paid.` : 'Add a debt to start your payoff plan.'}</Text>
        <View style={shared.statRow}>
          <View style={shared.stat}>
            <View style={shared.statIcon}><Ionicons name="checkmark" size={16} color={colors.income} /></View>
            <View style={styles.flex}>
              <Text style={shared.statLabel}>Paid</Text>
              <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(totalPaid)}</Text>
            </View>
          </View>
          <View style={shared.stat}>
            <View style={shared.statIcon}><Ionicons name="list" size={16} color={colors.accent} /></View>
            <View style={styles.flex}>
              <Text style={shared.statLabel}>Active debts</Text>
              <Text style={shared.statValue}>{active} of {debts.length}</Text>
            </View>
          </View>
        </View>
      </View>

      {debts.map((d) => {
        const pct = d.plannedPaise ? Math.min(100, Math.round((d.paidPaise / d.plannedPaise) * 100)) : 0;
        const cleared = d.plannedPaise > 0 && d.paidPaise >= d.plannedPaise;
        return (
          <Pressable
            key={d.id}
            onPress={() => {
              setPayments(listDebtPayments(d.id));
              go({ t: 'detail', id: d.id });
            }}
          >
            <Panel>
              <View style={styles.row}>
                <LetterBubble name={d.name} />
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>{d.name}</Text>
                  <Text style={shared.rowSub}>{rupees(d.paidPaise)} paid of {rupees(d.plannedPaise)}</Text>
                </View>
                <View style={styles.right}>
                  <Text style={[styles.amt, cleared && { color: colors.income }]}>{rupees(Math.max(0, d.plannedPaise - d.paidPaise))}</Text>
                  <Text style={shared.rowSub}>left</Text>
                </View>
              </View>
              <ProgressBar pct={pct} height={6} color={cleared ? colors.income : colors.accent} />
              <View style={styles.row}>
                {cleared ? (
                  <View style={[styles.pill, { backgroundColor: tint(colors.income, 0.14) }]}>
                    <Ionicons name="checkmark-circle" size={13} color={colors.income} />
                    <Text style={[styles.pillText, { color: colors.income }]}>Cleared</Text>
                  </View>
                ) : (
                  <View style={[styles.pill, { backgroundColor: tint(colors.accent, 0.12) }]}>
                    <Ionicons name="calendar-outline" size={13} color={colors.accent} />
                    <Text style={[styles.pillText, { color: colors.accent }]}>Next: {d.nextMonth ? monthLabel(d.nextMonth) : '-'}</Text>
                  </View>
                )}
                <View style={styles.flex} />
                <Text style={styles.pctText}>{pct}% paid</Text>
              </View>
            </Panel>
          </Pressable>
        );
      })}
      {debts.length === 0 ? (
        <Panel>
          <EmptyState icon="cash-outline" title="No debts" text="Add a debt to plan and track its payments." />
        </Panel>
      ) : null}
      <AddButton label="Add a debt" onPress={() => go({ t: 'debtForm', id: null })} />
    </ScrollView>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; value: string }) {
  return (
    <View style={shared.listRow}>
      <IconBubble name={icon} color={colors.muted} size={30} />
      <Text style={[shared.rowSub, styles.infoLabel]}>{label}</Text>
      <Text style={[shared.rowName, styles.infoValue]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  flex: { flex: 1 },
  dots: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  amt: { fontSize: 16, fontWeight: '700', color: colors.expense },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  pillText: { fontSize: 12, fontWeight: '700' },
  pctText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  infoLabel: { width: 100, fontSize: 13 },
  infoValue: { flex: 1, textAlign: 'right', fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius, backgroundColor: tint(colors.accent, 0.1) },
  actionDanger: { backgroundColor: tint(colors.expense, 0.1) },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  danger: { color: colors.expense, fontWeight: '700', fontSize: 14 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 18 },
});
