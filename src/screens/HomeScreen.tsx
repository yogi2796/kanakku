import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import EmptyState from '../components/EmptyState';
import Fab from '../components/Fab';
import { autoBackupStatus } from '../autobackup';
import { LastCrash, clearLastCrash, getLastCrash } from '../crash';
import ProgressBar from '../components/ProgressBar';
import {
  BudgetRow,
  DueDebtMonth,
  PendingRecurring,
  applyDueRecurring,
  budgetRows,
  expenseByCategory,
  getSetting,
  hasAnyTransaction,
  monthSummary,
  pendingRecurring,
  unpaidDebtMonths,
} from '../db';
import { currentMonth, monthLabel, rupees, todayIso } from '../format';
import { colors, radius } from '../theme';

function shift(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function HomeScreen() {
  const navigation = useNavigation();
  const nowMonth = currentMonth();
  const [month, setMonth] = useState(nowMonth);
  const [sum, setSum] = useState({ incomePaise: 0, expensePaise: 0 });
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [cats, setCats] = useState<{ name: string; paise: number }[]>([]);
  const [upcoming, setUpcoming] = useState<PendingRecurring[]>([]);
  const [debtMonths, setDebtMonths] = useState<DueDebtMonth[]>([]);
  const [backupDue, setBackupDue] = useState(false);
  const [crash, setCrash] = useState<LastCrash | null>(() => getLastCrash());

  useFocusEffect(
    useCallback(() => {
      applyDueRecurring(todayIso());
      setSum(monthSummary(month));
      setCats(expenseByCategory(month));
      setBudgets(budgetRows(month).filter((b) => b.limitPaise !== null));
      setUpcoming(month === currentMonth() ? pendingRecurring(month) : []);
      setDebtMonths(unpaidDebtMonths(currentMonth()));
      const last = getSetting('last_backup');
      const ageDays = last ? (Date.now() - Date.parse(last)) / 86_400_000 : Infinity;
      // Without an automatic backup folder the data has no copy at all, so remind after a week instead of a month.
      setBackupDue(hasAnyTransaction() && ageDays > (autoBackupStatus().folder ? 30 : 7));
    }, [month]),
  );

  const isNow = month === nowMonth;
  const left = sum.incomePaise - sum.expensePaise;
  const biggest = cats.length ? cats[0].paise : 1;
  const alerts = budgets.filter((b) => b.limitPaise !== null && b.spentPaise >= b.limitPaise * 0.8);
  const thisMonthDebts = debtMonths.find((g) => g.month === nowMonth);
  const nextDebts = debtMonths.find((g) => g.month > nowMonth);
  const goTo = (screen: string) => navigation.navigate(screen as never);

  return (
    <View style={styles.flex}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.monthRow}>
          <Pressable onPress={() => setMonth(shift(month, -1))} hitSlop={12} style={styles.arrowBtn} accessibilityLabel="Previous month">
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </Pressable>
          <Pressable style={styles.flex} onPress={() => setMonth(nowMonth)} accessibilityLabel="Go to this month">
            <Text style={styles.title}>{monthLabel(month)}</Text>
          </Pressable>
          <Pressable onPress={() => setMonth(shift(month, 1))} hitSlop={12} style={styles.arrowBtn} accessibilityLabel="Next month">
            <Ionicons name="chevron-forward" size={24} color={colors.accent} />
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Left this month</Text>
          <Text style={[styles.big, { color: left >= 0 ? colors.income : colors.expense }]}>{rupees(left)}</Text>
          <View style={styles.row}>
            <View style={styles.half}>
              <View style={styles.iconLabel}>
                <Ionicons name="arrow-down-circle" size={16} color={colors.income} />
                <Text style={styles.label}>Income</Text>
              </View>
              <Text style={[styles.value, { color: colors.income }]}>{rupees(sum.incomePaise)}</Text>
            </View>
            <View style={styles.half}>
              <View style={styles.iconLabel}>
                <Ionicons name="arrow-up-circle" size={16} color={colors.expense} />
                <Text style={styles.label}>Spent</Text>
              </View>
              <Text style={[styles.value, { color: colors.expense }]}>{rupees(sum.expensePaise)}</Text>
            </View>
          </View>
        </View>

        {alerts.length > 0 ? (
          <View style={[styles.card, styles.alertCard]}>
            <Text style={styles.section}>Budget alerts</Text>
            {alerts.map((b) => {
              const over = b.spentPaise > (b.limitPaise ?? 0);
              return (
                <View key={b.categoryId} style={styles.catHead}>
                  <Text style={styles.catName}>{over ? '⚠ ' : ''}{b.name}</Text>
                  <Text style={[styles.catAmt, over && { color: colors.expense }]}>
                    {rupees(b.spentPaise)} of {rupees(b.limitPaise ?? 0)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {isNow && (upcoming.length > 0 || thisMonthDebts || nextDebts) ? (
          <View style={styles.card}>
            <Text style={styles.section}>Coming up</Text>
            {upcoming.map((r) => (
              <View key={r.id} style={styles.catHead}>
                <Text style={styles.catName}>Day {r.day} · {r.note || r.categoryName}</Text>
                <Text style={[styles.catAmt, { color: r.kind === 'income' ? colors.income : colors.expense }]}>
                  {r.kind === 'income' ? '+' : '-'}{rupees(r.amountPaise)}
                </Text>
              </View>
            ))}
            {thisMonthDebts ? (
              <Pressable onPress={() => goTo('Debts')}>
                {thisMonthDebts.items.map((i) => (
                  <View key={i.name} style={styles.catHead}>
                    <Text style={styles.catName}>Debt · {i.name}</Text>
                    <Text style={[styles.catAmt, { color: colors.expense }]}>{rupees(i.amountPaise)}</Text>
                  </View>
                ))}
              </Pressable>
            ) : nextDebts ? (
              <Pressable style={styles.catHead} onPress={() => goTo('Debts')}>
                <Text style={styles.catName}>Next debt · {monthLabel(nextDebts.month)}</Text>
                <Text style={[styles.catAmt, { color: colors.expense }]}>
                  {rupees(nextDebts.items.reduce((s, i) => s + i.amountPaise, 0))}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {crash && crash.at ? (
          <View style={[styles.card, styles.alertCard]}>
            <Text style={styles.section}>The app stopped unexpectedly</Text>
            <Text style={styles.catName}>It closed on {crash.at.slice(0, 10)}. Your entries are safe, but please save a backup now.</Text>
            <Text style={styles.nudgeText} selectable>{crash.message}</Text>
            <View style={styles.row}>
              <Pressable style={styles.half} onPress={() => goTo('Settings')} hitSlop={10}><Text style={styles.linkText}>Open Settings</Text></Pressable>
              <Pressable style={styles.half} onPress={() => { clearLastCrash(); setCrash(null); }} hitSlop={10}><Text style={styles.linkText}>Dismiss</Text></Pressable>
            </View>
          </View>
        ) : null}

        {backupDue ? (
          <Pressable style={styles.nudge} onPress={() => goTo('Settings')}>
            <Text style={styles.nudgeTitle}>Back up your data</Text>
            <Text style={styles.nudgeText}>
              Your data is only on this phone, and there is no recent backup. Open Settings, then Backup and restore, and turn on the automatic backup.
            </Text>
          </Pressable>
        ) : null}

        {budgets.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.section}>Budgets</Text>
            {budgets.map((b) => {
              const limit = b.limitPaise ?? 1;
              const over = b.spentPaise > limit;
              return (
                <View key={b.categoryId} style={styles.catRow}>
                  <View style={styles.catHead}>
                    <Text style={styles.catName}>{b.name}</Text>
                    <Text style={[styles.catAmt, over && { color: colors.expense }]}>
                      {rupees(b.spentPaise)} of {rupees(limit)}
                    </Text>
                  </View>
                  <ProgressBar pct={(b.spentPaise / limit) * 100} color={over ? colors.expense : colors.income} />
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.section}>Spending by category</Text>
          {cats.length === 0 ? (
            <EmptyState icon="wallet-outline" title={`No expenses in ${monthLabel(month)}`} text="Spending you add will be grouped by category here." buttonLabel="Add an expense" onPress={() => goTo('Add')} />
          ) : (
            cats.map((c) => (
              <View key={c.name} style={styles.catRow}>
                <View style={styles.catHead}>
                  <Text style={styles.catName}>{c.name}</Text>
                  <Text style={styles.catAmt}>{rupees(c.paise)}</Text>
                </View>
                <ProgressBar pct={Math.max(4, (c.paise / biggest) * 100)} color={colors.accent} />
              </View>
            ))
          )}
        </View>
      </ScrollView>
      <Fab />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, paddingBottom: 96 },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
  arrowBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 16, gap: 8 },
  alertCard: { borderLeftWidth: 4, borderLeftColor: colors.expense },
  label: { fontSize: 13, color: colors.muted },
  big: { fontSize: 32, fontWeight: '700' },
  row: { flexDirection: 'row', marginTop: 8 },
  half: { flex: 1, gap: 2 },
  iconLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  value: { fontSize: 18, fontWeight: '600' },
  section: { fontSize: 16, fontWeight: '600', color: colors.text, marginBottom: 4 },
  empty: { color: colors.muted },
  catRow: { gap: 6, marginTop: 6 },
  catHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  catName: { color: colors.text, flexShrink: 1 },
  catAmt: { color: colors.text, fontWeight: '600' },
  track: { height: 8, backgroundColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.accentFill, borderRadius: 4 },
  nudge: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 4, borderLeftWidth: 4, borderLeftColor: colors.accent },
  nudgeTitle: { fontWeight: '700', color: colors.text },
  linkText: { color: colors.accent, fontWeight: '700', paddingVertical: 8 },
  nudgeText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
