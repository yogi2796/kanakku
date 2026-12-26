import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import EmptyState from '../components/EmptyState';
import Fab from '../components/Fab';
import { autoBackupStatus } from '../autobackup';
import { LastCrash, clearLastCrash, getLastCrash } from '../crash';
import ProgressBar from '../components/ProgressBar';
import { CategoryBreakdown, IconBubble, MonthSwitcher, Panel, SectionHeader, shared } from '../components/Display';
import {
  BudgetRow,
  Bill,
  DueDebtMonth,
  billsDueBy,
  PendingRecurring,
  applyDueRecurring,
  budgetRows,
  expenseByCategory,
  forecastInput,
  Goal,
  listGoals,
  getSetting,
  hasEntriesIn,
  hasEntriesInYear,
  setSetting,
  hasAnyTransaction,
  monthSummary,
  pendingRecurring,
  unpaidDebtMonths,
} from '../db';
import { currentMonth, monthLabel, rupees, todayIso } from '../format';
import { addDays, billLook, dueText } from '../bills';
import { Forecast, computeForecast } from '../forecast';
import ForecastScreen, { ForecastCard } from './ForecastScreen';
import SummaryScreen from './SummaryScreen';
import { previousMonth } from '../summary';
import { goalLook, goalPlan } from '../goals';
import { planLine } from './GoalsScreen';
import { colors } from '../theme';
import { tr } from '../i18n';

export default function HomeScreen() {
  const navigation = useNavigation();
  const nowMonth = currentMonth();
  const [month, setMonth] = useState(nowMonth);
  const [sum, setSum] = useState({ incomePaise: 0, expensePaise: 0 });
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [cats, setCats] = useState<{ name: string; paise: number }[]>([]);
  const [upcoming, setUpcoming] = useState<PendingRecurring[]>([]);
  const [debtMonths, setDebtMonths] = useState<DueDebtMonth[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [showForecast, setShowForecast] = useState(false);
  const [summaryMonth, setSummaryMonth] = useState<string | null>(null);
  const [recapNudge, setRecapNudge] = useState(false);
  const [summaryYear, setSummaryYear] = useState<string | null>(null);
  const [yearNudge, setYearNudge] = useState(false);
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
      setBills(billsDueBy(addDays(todayIso(), 7)));
      setForecast(computeForecast(forecastInput(todayIso())));
      setGoals(listGoals(todayIso()).filter((g) => !g.closedAt));
      // In the first week of a month, offer last month's summary once (until opened or dismissed).
      const lastMonth = previousMonth(currentMonth());
      setRecapNudge(Number(todayIso().slice(8, 10)) <= 7 && getSetting('summary_seen') !== lastMonth && hasEntriesIn(lastMonth));
      // In the first two weeks of January, offer the year in review for last year instead.
      const lastYear = String(Number(todayIso().slice(0, 4)) - 1);
      setYearNudge(todayIso().slice(5, 7) === '01' && Number(todayIso().slice(8, 10)) <= 14 && getSetting('year_seen') !== lastYear && hasEntriesInYear(lastYear));
      const last = getSetting('last_backup');
      const ageDays = last ? (Date.now() - Date.parse(last)) / 86_400_000 : Infinity;
      // Without an automatic backup folder the data has no copy at all, so remind after a week instead of a month.
      setBackupDue(hasAnyTransaction() && ageDays > (autoBackupStatus().folder ? 30 : 7));
    }, [month]),
  );

  // The Android back button closes the forecast first.
  useEffect(() => {
    if (!showForecast && summaryMonth === null && summaryYear === null) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setShowForecast(false); setSummaryMonth(null); setSummaryYear(null); return true; });
    return () => h.remove();
  }, [showForecast, summaryMonth, summaryYear]);

  const openSummary = (m: string) => {
    setSetting('summary_seen', previousMonth(currentMonth()));
    setRecapNudge(false);
    setSummaryMonth(m);
  };

  const isNow = month === nowMonth;
  const left = sum.incomePaise - sum.expensePaise;
  const alerts = budgets.filter((b) => b.limitPaise !== null && b.spentPaise >= b.limitPaise * 0.8);
  const thisMonthDebts = debtMonths.find((g) => g.month === nowMonth);
  const nextDebts = debtMonths.find((g) => g.month > nowMonth);
  const goTo = (screen: string) => navigation.navigate(screen as never);

  const totalSpent = cats.reduce((s, c) => s + c.paise, 0);
  const spentPct = sum.incomePaise > 0 ? Math.round((sum.expensePaise / sum.incomePaise) * 100) : null;
  const overspent = left < 0;


  if (summaryYear !== null) {
    return <SummaryScreen initialMode="year" initialYear={summaryYear} initialMonth={`${summaryYear}-12`} home={nowMonth} onBack={() => setSummaryYear(null)} />;
  }
  if (summaryMonth !== null) {
    return <SummaryScreen initialMonth={summaryMonth} home={nowMonth} onBack={() => setSummaryMonth(null)} />;
  }

  if (showForecast && forecast) {
    return (
      <ForecastScreen
        f={forecast}
        today={todayIso()}
        onBack={() => setShowForecast(false)}
        onSetBalances={() => {
          setShowForecast(false);
          navigation.navigate(...(['Settings', { open: 'accounts' }] as never as [never]));
        }}
      />
    );
  }

  return (
    <View style={styles.flex}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <MonthSwitcher month={month} home={nowMonth} onChange={setMonth} />

        <View style={shared.hero}>
          <View style={shared.spread}>
            <Text style={shared.heroLabel}>{tr('Left this month')}</Text>
            {overspent ? (
              <View style={styles.heroChip}>
                <Ionicons name="alert-circle" size={13} color="#ffffff" />
                <Text style={styles.heroChipText}>{tr('Overspent')}</Text>
              </View>
            ) : null}
          </View>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(left)}</Text>
          <ProgressBar pct={spentPct ?? 0} height={6} color={overspent ? '#fecaca' : '#ffffff'} trackColor={shared.heroTrack.backgroundColor} />
          <Text style={shared.heroCaption}>
            {spentPct === null ? tr('Add your income to see how much of it you have spent.') : tr('You have spent {spentPct}% of your income.', { spentPct: spentPct })}
          </Text>
          <View style={shared.statRow}>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="arrow-down" size={16} color={colors.income} /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>{tr('Income')}</Text>
                <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(sum.incomePaise)}</Text>
              </View>
            </View>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="arrow-up" size={16} color={colors.expense} /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>{tr('Spent')}</Text>
                <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(sum.expensePaise)}</Text>
              </View>
            </View>
          </View>
        </View>

        {isNow && yearNudge ? (
          <Pressable onPress={() => { const y = String(Number(nowMonth.slice(0, 4)) - 1); setSetting('year_seen', y); setYearNudge(false); setSummaryYear(y); }} accessibilityRole="button">
            <Panel accent="#4a2a9c">
              <View style={shared.listRow}>
                <IconBubble name="trophy-outline" color="#4a2a9c" />
                <View style={styles.flex}>
                  <Text style={shared.rowName}>{tr('Your {v} in review is ready', { v: Number(nowMonth.slice(0, 4)) - 1 })}</Text>
                  <Text style={shared.rowSub}>{tr('The whole year on one card: what you kept, your best month, where it went.')}</Text>
                </View>
                <Pressable hitSlop={10} onPress={() => { setSetting('year_seen', String(Number(nowMonth.slice(0, 4)) - 1)); setYearNudge(false); }} accessibilityLabel={tr('Dismiss')}>
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            </Panel>
          </Pressable>
        ) : null}

        {isNow && recapNudge && !yearNudge ? (
          <Pressable onPress={() => openSummary(previousMonth(nowMonth))} accessibilityRole="button">
            <Panel accent={colors.accent}>
              <View style={shared.listRow}>
                <IconBubble name="sparkles-outline" color={colors.accent} />
                <View style={styles.flex}>
                  <Text style={shared.rowName}>{tr('Your {v} summary is ready', { v: monthLabel(previousMonth(nowMonth)).split(' ')[0] })}</Text>
                  <Text style={shared.rowSub}>{tr('See how the month went, and share it as a picture.')}</Text>
                </View>
                <Pressable
                  hitSlop={10}
                  onPress={() => { setSetting('summary_seen', previousMonth(nowMonth)); setRecapNudge(false); }}
                  accessibilityLabel={tr('Dismiss')}
                >
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            </Panel>
          </Pressable>
        ) : null}

        {isNow && forecast ? <ForecastCard f={forecast} today={todayIso()} onPress={() => setShowForecast(true)} /> : null}

        {isNow && goals.length > 0 ? <GoalsCard goals={goals} onPress={() => navigation.navigate(...(['Settings', { open: 'goals' }] as never as [never]))} /> : null}

        {alerts.length > 0 ? (
          <Panel accent={colors.expense}>
            <SectionHeader icon="warning-outline" color={colors.expense} title={tr('Budget alerts')} />
            {alerts.map((b) => {
              const over = b.spentPaise > (b.limitPaise ?? 0);
              return (
                <View key={b.categoryId} style={shared.spread}>
                  <Text style={shared.rowName}>{b.name}</Text>
                  <Text style={[shared.rowAmt, over && { color: colors.expense }]}>
                    {tr('{spentPaise} of {rupees}', { spentPaise: rupees(b.spentPaise), rupees: rupees(b.limitPaise ?? 0) })}
                  </Text>
                </View>
              );
            })}
          </Panel>
        ) : null}

        {isNow && (upcoming.length > 0 || bills.length > 0 || thisMonthDebts || nextDebts) ? (
          <Panel>
            <SectionHeader icon="calendar-outline" color={colors.accent} title={tr('Coming up')} />
            {bills.map((b) => {
              const look = billLook(b.name, b.kind);
              const overdue = b.nextDue < todayIso();
              return (
                <Pressable key={`b${b.id}`} style={shared.listRow} onPress={() => navigation.navigate(...(['Settings', { open: 'bills' }] as never as [never]))}>
                  <IconBubble round name={look.icon} color={look.color} />
                  <View style={styles.flex}>
                    <Text style={shared.rowName} numberOfLines={1}>{b.name}</Text>
                    <Text style={[shared.rowSub, overdue && { color: colors.expense, fontWeight: '700' }]}>{dueText(b.nextDue, todayIso())}</Text>
                  </View>
                  <Text style={[shared.rowAmt, { color: colors.expense }]}>{b.variable ? '~' : ''}{rupees(b.amountPaise)}</Text>
                </Pressable>
              );
            })}
            {upcoming.map((r) => {
              const c = r.kind === 'income' ? colors.income : colors.expense;
              return (
                <View key={r.id} style={shared.listRow}>
                  <IconBubble round name="repeat" color={c} />
                  <View style={styles.flex}>
                    <Text style={shared.rowName} numberOfLines={1}>{r.note || r.categoryName}</Text>
                    <Text style={shared.rowSub}>{tr('Day {day}', { day: r.day })}</Text>
                  </View>
                  <Text style={[shared.rowAmt, { color: c }]}>{r.kind === 'income' ? '+' : '-'}{rupees(r.amountPaise)}</Text>
                </View>
              );
            })}
            {thisMonthDebts ? (
              <Pressable onPress={() => goTo('Debts')}>
                {thisMonthDebts.items.map((i) => (
                  <View key={i.name} style={shared.listRow}>
                    <IconBubble round name="trending-down" color={colors.expense} />
                    <View style={styles.flex}>
                      <Text style={shared.rowName} numberOfLines={1}>{i.name}</Text>
                      <Text style={shared.rowSub}>{tr('Debt payment')}</Text>
                    </View>
                    <Text style={[shared.rowAmt, { color: colors.expense }]}>{rupees(i.amountPaise)}</Text>
                  </View>
                ))}
              </Pressable>
            ) : nextDebts ? (
              <Pressable style={shared.listRow} onPress={() => goTo('Debts')}>
                <IconBubble round name="trending-down" color={colors.expense} />
                <View style={styles.flex}>
                  <Text style={shared.rowName}>{tr('Next debt payment')}</Text>
                  <Text style={shared.rowSub}>{monthLabel(nextDebts.month)}</Text>
                </View>
                <Text style={[shared.rowAmt, { color: colors.expense }]}>
                  {rupees(nextDebts.items.reduce((s, i) => s + i.amountPaise, 0))}
                </Text>
              </Pressable>
            ) : null}
          </Panel>
        ) : null}

        {crash && crash.at ? (
          <Panel accent={colors.expense}>
            <SectionHeader icon="bug-outline" color={colors.expense} title={tr('The app stopped unexpectedly')} />
            <Text style={shared.rowName}>{tr('It closed on {slice}. Your entries are safe, but please save a backup now.', { slice: crash.at.slice(0, 10) })}</Text>
            <Text style={styles.nudgeText} selectable>{crash.message}</Text>
            <View style={styles.linkRow}>
              <Pressable style={styles.flex} onPress={() => goTo('Settings')} hitSlop={10}><Text style={styles.linkText}>{tr('Open Settings')}</Text></Pressable>
              <Pressable style={styles.flex} onPress={() => { clearLastCrash(); setCrash(null); }} hitSlop={10}><Text style={styles.linkText}>{tr('Dismiss')}</Text></Pressable>
            </View>
          </Panel>
        ) : null}

        {backupDue ? (
          <Pressable onPress={() => goTo('Settings')}>
            <Panel accent={colors.accent} style={styles.nudge}>
              <IconBubble round name="cloud-upload-outline" color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.nudgeTitle}>{tr('Back up your data')}</Text>
                <Text style={styles.nudgeText}>
                  {tr('Your data is only on this phone, and there is no recent backup. Open Settings, then Backup and restore, and turn on the automatic backup.')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Panel>
          </Pressable>
        ) : null}

        {budgets.length > 0 ? (
          <Panel>
            <SectionHeader icon="speedometer-outline" color={colors.income} title={tr('Budgets')} />
            {budgets.map((b) => {
              const limit = b.limitPaise ?? 1;
              const over = b.spentPaise > limit;
              return (
                <View key={b.categoryId} style={styles.barRow}>
                  <View style={shared.spread}>
                    <Text style={shared.rowName}>{b.name}</Text>
                    <Text style={[shared.rowAmt, over && { color: colors.expense }]}>
                      {rupees(b.spentPaise)} <Text style={shared.rowSub}>{tr('of {limit}', { limit: rupees(limit) })}</Text>
                    </Text>
                  </View>
                  <ProgressBar pct={(b.spentPaise / limit) * 100} color={over ? colors.expense : colors.income} height={6} />
                </View>
              );
            })}
          </Panel>
        ) : null}

        <Panel>
          <SectionHeader icon="pie-chart-outline" color={colors.accent} title={tr('Spending by category')} right={cats.length > 0 ? rupees(totalSpent) : undefined} />
          {cats.length === 0 ? (
            <EmptyState icon="wallet-outline" title={tr('No expenses in {month}', { month: monthLabel(month) })} text={tr('Spending you add will be grouped by category here.')} buttonLabel={tr('Add an expense')} onPress={() => goTo('Add')} />
          ) : (
            <CategoryBreakdown items={cats} />
          )}
        </Panel>
      </ScrollView>
      <Fab />
    </View>
  );
}

// Up to three goals still being saved for, the most urgent first.
function GoalsCard({ goals, onPress }: { goals: Goal[]; onPress: () => void }) {
  const today = todayIso();
  const rows = goals
    .map((g) => ({ g, p: goalPlan(g, today) }))
    .filter((r) => r.p.status !== 'reached')
    .sort((a, b) => b.p.thisMonthLeftPaise - a.p.thisMonthLeftPaise || b.p.pct - a.p.pct);
  const toSave = rows.reduce((s, r) => s + r.p.thisMonthLeftPaise, 0);
  const reached = goals.length - rows.length;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tr('Savings goals. Opens your goals.')}>
      <Panel>
        <SectionHeader icon="flag-outline" color="#d97706" title={tr('Savings goals')} right={toSave > 0 ? tr('{toSave} this month', { toSave: rupees(toSave) }) : undefined} />
        {rows.slice(0, 3).map(({ g, p }) => {
          const look = goalLook(g);
          return (
            <View key={g.id} style={styles.goalRow}>
              <View style={shared.listRow}>
                <IconBubble name={look.icon as React.ComponentProps<typeof Ionicons>['name']} color={look.color} size={32} />
                <View style={styles.flex}>
                  <View style={shared.spread}>
                    <Text style={[shared.rowName, styles.flex]} numberOfLines={1}>{g.name}</Text>
                    <Text style={shared.rowAmt}>{rupees(g.savedPaise)}{g.targetPaise ? <Text style={shared.rowSub}> / {rupees(g.targetPaise)}</Text> : null}</Text>
                  </View>
                  <Text style={[shared.rowSub, p.status === 'overdue' && { color: colors.expense }]} numberOfLines={1}>{planLine(g, p)}</Text>
                </View>
              </View>
              {g.targetPaise ? <ProgressBar pct={p.pct} height={6} color={look.color} /> : null}
            </View>
          );
        })}
        {rows.length > 3 || reached > 0 ? (
          <Text style={shared.rowSub}>
            {[rows.length > 3 ? `${rows.length - 3} more` : '', reached > 0 ? `${reached} reached` : ''].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {rows.length === 0 ? <Text style={shared.rowSub}>{tr('Every goal has reached its target.')}</Text> : null}
      </Panel>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  goalRow: { gap: 6, paddingVertical: 4 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, paddingBottom: 100 },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(239,68,68,0.9)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  heroChipText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  barRow: { gap: 8, paddingVertical: 2 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nudgeTitle: { fontWeight: '700', color: colors.text, fontSize: 15 },
  nudgeText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  linkRow: { flexDirection: 'row' },
  linkText: { color: colors.accent, fontWeight: '700', paddingVertical: 8 },
});
