import React, { useCallback, useMemo, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  Debt,
  DebtPayment,
  deleteDebt,
  deletePayment,
  getSetting,
  listLent,
  setSetting,
  listDebtPayments,
  listDebts,
  recalcInterest,
  restoreSnapshot,
  setPaymentPaid,
  takeSnapshot,
} from '../db';
import { showToast } from '../toast';
import { confirmDelete } from '../confirm';
import { rupees, todayIso, monthNamesShort } from '../format';
import { refreshRemindersOnStart } from '../reminders';
import BackHeader from '../components/BackHeader';
import EmptyState from '../components/EmptyState';
import { AddButton, IconBubble, Panel, SectionHeader, shared } from '../components/Display';
import ProgressBar from '../components/ProgressBar';
import { success, tick } from '../haptics';
import { colors, radius, tint } from '../theme';
import { DebtForm, PaymentForm, ScheduleForm } from './DebtForms';
import LentScreen from './LentScreen';
import { DEBT_TYPES, debtType, isCard, ordinal } from '../debtTypes';
import { tr } from '../i18n';

const MONTHS = monthNamesShort();
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
// "5 Jan 2027" when the debt has a due day (clamped to the month's length), else "Jan 2027".
function dueLabel(m: string, dueDay: number | null): string {
  if (!dueDay) return monthLabel(m);
  const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
  return `${Math.min(dueDay, last)} ${monthLabel(m)}`;
}

type View_ =
  | { t: 'list' }
  | { t: 'detail'; id: number }
  | { t: 'debtForm'; id: number | null }
  | { t: 'payForm'; debtId: number; payId: number | null }
  | { t: 'schedule'; debtId: number };

export default function DebtsScreen() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [view, setView] = useState<View_>({ t: 'list' });
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [tab, setTabState] = useState<'owe' | 'lent'>(() => (getSetting('debts_tab') === 'lent' ? 'lent' : 'owe'));
  const setTab = (t: 'owe' | 'lent') => {
    setTabState(t);
    setSetting('debts_tab', t);
  };

  const detailId = view.t === 'detail' ? view.id : view.t === 'payForm' || view.t === 'schedule' ? view.debtId : null;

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
        if (view.t === 'payForm' || view.t === 'schedule') setView({ t: 'detail', id: view.debtId });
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
  // Types that have at least one debt, in the order of DEBT_TYPES.
  const groups = useMemo(
    () => DEBT_TYPES.map((t) => ({ t, items: debts.filter((d) => debtType(d.type).key === t.key) })).filter((g) => g.items.length > 0),
    [debts],
  );
  const thisMonth = todayIso().slice(0, 7);
  const dueThisMonth = debts.reduce((s, d) => s + (d.nextMonth && d.nextMonth <= thisMonth ? (d.nextPaise ?? 0) : 0), 0);

  const done = (next: View_) => () => {
    void refreshRemindersOnStart();
    setDebts(listDebts());
    if (next.t === 'detail') setPayments(listDebtPayments(next.id));
    setView(next);
  };

  if (view.t === 'debtForm') {
    const d = view.id === null ? null : (debts.find((x) => x.id === view.id) ?? null);
    const editId = view.id;
    return (
      <DebtForm
        key={view.id ?? 'new'}
        debt={d}
        onDone={(newId) => done(editId !== null ? { t: 'detail', id: editId } : newId !== undefined ? { t: 'detail', id: newId } : { t: 'list' })()}
      />
    );
  }
  if (view.t === 'schedule') {
    const d = debts.find((x) => x.id === view.debtId);
    if (!d) return null;
    return <ScheduleForm debt={d} onDone={done({ t: 'detail', id: view.debtId })} />;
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
    const removeDebt = () =>
      confirmDelete(
        tr('Delete {name}?', { name: d.name }),
        d.logExpense && d.paidPaise > 0
          ? tr('Its payment plan and the expense entries its paid payments added are deleted too. You can undo right after.')
          : tr('Its payment plan is deleted too. You can undo right after.'),
        () => removeDebtNow(),
      );
    const removeDebtNow = () => {
      const snap = takeSnapshot('debt', d.id);
      deleteDebt(d.id);
      done({ t: 'list' })();
      showToast(tr('Deleted {name}', { name: d.name }), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
    };
    const removePay = (p: DebtPayment) => {
      const snap = takeSnapshot('payment', p.id);
      deletePayment(p.id);
      reload();
      showToast(tr('Payment deleted'), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
    };
    const payMenu = (p: DebtPayment) =>
      Alert.alert(dueLabel(p.month, d.dueDay), rupees(p.amountPaise), [
        { text: tr('Edit'), onPress: () => go({ t: 'payForm', debtId: d.id, payId: p.id }) },
        {
          text: tr('Delete'),
          style: 'destructive',
          onPress: () =>
            confirmDelete(
              tr('Delete the {dueLabel} {what}?', { dueLabel: dueLabel(p.month, d.dueDay), what: what }),
              p.paid && d.logExpense ? tr('Its expense entry is deleted too. You can undo right after.') : tr('You can undo right after.'),
              () => removePay(p),
            ),
        },
        { text: tr('Cancel'), style: 'cancel' },
      ]);
    const pct = d.plannedPaise ? Math.min(100, Math.round((d.paidPaise / d.plannedPaise) * 100)) : 0;
    const paidCount = payments.filter((p) => p.paid).length;
    const dt = debtType(d.type);
    const card = isCard(d.type);
    const what = card ? tr('bill') : tr('payment');
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <BackHeader title={d.name} onBack={() => go({ t: 'list' })} />

        <View style={shared.hero}>
          <Text style={shared.heroLabel}>{card ? tr('Bills to pay') : tr('Still to pay')}</Text>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(Math.max(0, d.plannedPaise - d.paidPaise))}</Text>
          <ProgressBar pct={pct} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} />
          <Text style={shared.heroCaption}>{tr('Paid {paidPaise} of {plannedPaise} planned · {pct}%', { paidPaise: rupees(d.paidPaise), plannedPaise: rupees(d.plannedPaise), pct: pct })}</Text>
        </View>

        <Panel>
          <InfoRow icon={dt.icon} label={tr('Type')} value={dt.label} />
          <InfoRow icon="cash-outline" label={card ? tr('Credit limit') : tr('Borrowed')} value={rupees(d.principalPaise)} />
          {d.dueDay ? <InfoRow icon="alarm-outline" label={tr('Due day')} value={`${ordinal(d.dueDay)} of each month`} /> : null}
          {d.ratePct > 0 ? <InfoRow icon="trending-up-outline" label={tr('Interest')} value={`${d.ratePct}% a year, from ${d.interestStart}`} /> : null}
          <InfoRow icon="checkmark-done-outline" label={card ? tr('Bills paid') : tr('Payments made')} value={`${paidCount} of ${payments.length}`} />
          {!d.logExpense ? <InfoRow icon="eye-off-outline" label={tr('Expenses')} value="Paying adds no entry" /> : null}
          {d.note ? <InfoRow icon="document-text-outline" label={tr('Note')} value={d.note} /> : null}
          <View style={styles.actions}>
            <Pressable style={styles.actionBtn} onPress={() => go({ t: 'debtForm', id: d.id })} accessibilityRole="button">
              <Ionicons name="create-outline" size={16} color={colors.accent} />
              <Text style={styles.link}>{tr('Edit')}</Text>
            </Pressable>
            {canRecalc ? (
              <Pressable style={styles.actionBtn} onPress={() => { recalcInterest(d.id); reload(); }} accessibilityRole="button">
                <Ionicons name="calculator-outline" size={16} color={colors.accent} />
                <Text style={styles.link}>{tr('Recalculate from rate')}</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.actionBtn, styles.actionDanger]} onPress={removeDebt} accessibilityRole="button">
              <Ionicons name="trash-outline" size={16} color={colors.expense} />
              <Text style={styles.danger}>{tr('Delete')}</Text>
            </Pressable>
          </View>
        </Panel>

        <Panel>
          <SectionHeader icon="calendar-outline" color={colors.accent} title={card ? tr('Bills') : tr('Payment plan')} />
          {payments.map((p) => (
            <Pressable key={p.id} style={styles.payRow} onPress={() => toggle(p)} accessibilityRole="checkbox" accessibilityState={{ checked: p.paid }}>
              <Ionicons name={p.paid ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={p.paid ? colors.income : colors.muted} />
              <View style={styles.flex}>
                <Text style={[shared.rowName, p.paid && styles.done]}>{dueLabel(p.month, d.dueDay)}</Text>
                <Text style={[shared.rowSub, !p.paid && p.month < thisMonth && styles.overdue]}>
                  {p.paid ? tr('Paid') : p.month < thisMonth ? tr('Overdue') : p.month === thisMonth ? tr('Due this month') : tr('Not paid yet')}
                </Text>
              </View>
              <Text style={[styles.amt, p.paid && styles.done]}>{rupees(p.amountPaise)}</Text>
              <Pressable onPress={() => payMenu(p)} style={styles.dots} accessibilityLabel={tr('More actions')}>
                <Ionicons name="ellipsis-vertical" size={18} color={colors.muted} />
              </Pressable>
            </Pressable>
          ))}
          {payments.length === 0 ? <Text style={shared.rowSub}>{tr('No {what}s planned yet.', { what: what })}</Text> : null}
        </Panel>

        <View style={styles.addRow}>
          <Pressable style={styles.addBtn} onPress={() => go({ t: 'schedule', debtId: d.id })} accessibilityRole="button">
            <Ionicons name="repeat-outline" size={18} color={colors.accent} />
            <Text style={styles.link}>{card ? tr('Monthly payments') : tr('Monthly EMIs')}</Text>
          </Pressable>
          <Pressable style={styles.addBtn} onPress={() => go({ t: 'payForm', debtId: d.id, payId: null })} accessibilityRole="button">
            <Ionicons name="add" size={18} color={colors.accent} />
            <Text style={styles.link}>{card ? tr('Add a bill') : tr('One payment')}</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>
          {d.logExpense
            ? tr('Tap a row to mark it paid or unpaid. Marking paid adds an expense for today to Entries; unmarking removes it.')
            : tr('Tap a row to mark it paid or unpaid. This debt adds no expense entry when paid.')}
        </Text>
      </ScrollView>
    );
  }

  const renderDebt = (d: Debt) => {
    const pct = d.plannedPaise ? Math.min(100, Math.round((d.paidPaise / d.plannedPaise) * 100)) : 0;
    const cleared = d.plannedPaise > 0 && d.paidPaise >= d.plannedPaise;
    const dt = debtType(d.type);
    const card = isCard(d.type);
    const overdue = !!d.nextMonth && d.nextMonth < thisMonth;
    const sub = card
      ? `Limit ${rupees(d.principalPaise)}${d.dueDay ? ` · due on the ${ordinal(d.dueDay)}` : ''}`
      : `${rupees(d.paidPaise)} paid of ${rupees(d.plannedPaise)}${d.dueDay ? ` · ${ordinal(d.dueDay)}` : ''}`;
    const pillColor = cleared ? colors.income : overdue ? colors.expense : colors.accent;
    return (
      <Pressable
        key={d.id}
        onPress={() => {
          setPayments(listDebtPayments(d.id));
          go({ t: 'detail', id: d.id });
        }}
        accessibilityRole="button"
        accessibilityLabel={tr('{name}, {label}, {rupees} left', { name: d.name, label: dt.label, rupees: rupees(Math.max(0, d.plannedPaise - d.paidPaise)) })}
      >
        <Panel>
          <View style={styles.row}>
            <IconBubble name={dt.icon} color={dt.color} size={40} />
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>{d.name}</Text>
              <Text style={shared.rowSub} numberOfLines={1}>{sub}</Text>
            </View>
            <View style={styles.right}>
              <Text style={[styles.amt, cleared && { color: colors.income }]}>{rupees(Math.max(0, d.plannedPaise - d.paidPaise))}</Text>
              <Text style={shared.rowSub}>{card ? tr('to pay') : 'left'}</Text>
            </View>
          </View>
          <ProgressBar pct={pct} height={6} color={cleared ? colors.income : dt.color} />
          <View style={styles.row}>
            <View style={[styles.pill, { backgroundColor: tint(pillColor, 0.12) }]}>
              <Ionicons name={cleared ? 'checkmark-circle' : overdue ? 'alert-circle' : 'calendar-outline'} size={13} color={pillColor} />
              <Text style={[styles.pillText, { color: pillColor }]}>
                {cleared
                  ? tr('Cleared')
                  : d.nextMonth
                    ? `${overdue ? 'Overdue' : 'Next'}: ${dueLabel(d.nextMonth, d.dueDay)}${d.nextPaise ? ` · ${rupees(d.nextPaise)}` : ''}`
                    : card ? tr('No bills due') : tr('No payments planned')}
              </Text>
            </View>
            <View style={styles.flex} />
            {!card ? <Text style={styles.pctText}>{tr('{pct}% paid', { pct: pct })}</Text> : null}
          </View>
        </Panel>
      </Pressable>
    );
  };

  const owedToMe = tab === 'lent' ? 0 : listLent().reduce((s2, l) => s2 + l.outstandingPaise, 0);
  const switcher = (
    <View style={styles.tabs}>
      {(['owe', 'lent'] as const).map((t) => (
        <Pressable key={t} style={[styles.tabBtn, tab === t && styles.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
          <Ionicons name={t === 'owe' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'} size={17} color={tab === t ? colors.text : colors.muted} />
          <Text style={[styles.tabText, tab === t && styles.tabTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t === 'owe' ? tr('I owe') : tr('Owed to me')}</Text>
          {t === 'lent' && owedToMe > 0 ? <View style={styles.tabDot} /> : null}
        </Pressable>
      ))}
    </View>
  );
  if (tab === 'lent') return <LentScreen switcher={switcher} />;

  const overall = totalPlanned ? Math.min(100, Math.round((totalPaid / totalPlanned) * 100)) : 0;
  const active = debts.filter((d) => !(d.plannedPaise > 0 && d.paidPaise >= d.plannedPaise)).length;
  const shownGroups = filter === 'all' ? groups : groups.filter((g) => g.t.key === filter);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {switcher}
      <View style={shared.hero}>
        <Text style={shared.heroLabel}>{tr('Still to pay (plan)')}</Text>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(totalPlanned - totalPaid)}</Text>
        <ProgressBar pct={overall} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} />
        <Text style={shared.heroCaption}>{debts.length ? tr('{overall}% of the plan is paid.', { overall: overall }) : tr('Add a debt to start your payoff plan.')}</Text>
        <View style={shared.statRow}>
          <View style={shared.stat}>
            <View style={shared.statIcon}><Ionicons name="checkmark" size={16} color={colors.income} /></View>
            <View style={styles.flex}>
              <Text style={shared.statLabel}>{tr('Paid')}</Text>
              <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(totalPaid)}</Text>
            </View>
          </View>
          <View style={shared.stat}>
            <View style={shared.statIcon}><Ionicons name="alarm-outline" size={16} color={colors.expense} /></View>
            <View style={styles.flex}>
              <Text style={shared.statLabel}>{tr('Due now')}</Text>
              <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(dueThisMonth)}</Text>
            </View>
          </View>
        </View>
        <Text style={shared.heroCaption}>{tr('{active} of {length} debts active', { active: active, length: debts.length })}</Text>
      </View>

      {groups.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {[{ key: 'all', label: tr('All'), icon: 'apps-outline' as const, color: colors.accent, n: debts.length }, ...groups.map((g) => ({ ...g.t, n: g.items.length }))].map(
            (f) => {
              const on = filter === f.key;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setFilter(f.key)}
                  style={[styles.filterChip, on && { backgroundColor: f.color, borderColor: f.color }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Ionicons name={f.icon} size={14} color={on ? '#ffffff' : f.color} />
                  <Text style={[styles.filterText, on && styles.onColor]}>{f.label}</Text>
                  <Text style={[styles.filterCount, on && styles.onColor]}>{f.n}</Text>
                </Pressable>
              );
            },
          )}
        </ScrollView>
      ) : null}

      {shownGroups.map((g) => {
        const left = g.items.reduce((s, d) => s + Math.max(0, d.plannedPaise - d.paidPaise), 0);
        return (
          <View key={g.t.key} style={styles.group}>
            <SectionHeader icon={g.t.icon} color={g.t.color} title={g.t.key === 'other' ? tr('Other debts') : `${g.t.label}${g.items.length > 1 ? 's' : ''}`} right={tr('{left} left', { left: rupees(left) })} />
            {g.items.map((d) => renderDebt(d))}
          </View>
        );
      })}

      {debts.length === 0 ? (
        <Panel>
          <EmptyState icon="cash-outline" title={tr('No debts')} text={tr('Add a debt to plan and track its payments.')} />
        </Panel>
      ) : null}
      <AddButton label={tr('Add a debt')} onPress={() => go({ t: 'debtForm', id: null })} />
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
  overdue: { color: colors.expense, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: 10 },
  addBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48,
    borderRadius: radius + 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: tint(colors.accent, 0.5), backgroundColor: tint(colors.accent, 0.06),
  },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line,
  },
  filterText: { fontSize: 13, fontWeight: '600', color: colors.text },
  filterCount: { fontSize: 12, fontWeight: '700', color: colors.muted },
  onColor: { color: '#ffffff' },
  group: { gap: 10 },
  tabs: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius + 4, padding: 4 },
  tabBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: radius },
  tabOn: { backgroundColor: colors.card, elevation: 1 },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.muted, flexShrink: 1 },
  tabTextOn: { color: colors.text },
  tabDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.income },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 18 },
});
