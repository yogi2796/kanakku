import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import ProgressBar from '../components/ProgressBar';
import EmptyState from '../components/EmptyState';
import DateField from '../components/DateField';
import Shell from '../components/Shell';
import { CategoryBreakdown, IconBubble, LetterBubble, Panel, SectionHeader, shared } from '../components/Display';
import {
  byCategoryRange,
  bySubCategoryRange,
  SUB_SEPARATOR,
  debtReport,
  expenseByTagRange,
  getCategories,
  monthTotalsBetween,
  rangeSummary,
  savingsReport,
  transactionsBetween,
} from '../db';
import { dayLabel, monthLabel, rupees, todayIso } from '../format';
import { PeriodKind, chartMonths, monthEnd, periodFor } from '../period';
import { ReportView, buildReport, resolveCategoryId } from '../reportExport';
import { shareReportCsv, shareReportPdf } from '../reportShare';
import { colorFor, colors, radius, tint } from '../theme';
import SummaryScreen from './SummaryScreen';
import { previousMonth } from '../summary';
import { tr } from '../i18n';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const PERIODS: { k: PeriodKind; label: string }[] = [
  { k: 'this', label: tr('This month') },
  { k: 'last', label: tr('Last month') },
  { k: 'last3', label: tr('Last 3 months') },
  { k: 'year', label: tr('This year') },
  { k: 'custom', label: tr('From – To') },
];

const VIEWS: { k: ReportView; label: string; icon: IconName }[] = [
  { k: 'overview', label: tr('Overview'), icon: 'grid-outline' },
  { k: 'category', label: tr('Category'), icon: 'pricetags-outline' },
  { k: 'debts', label: tr('Debts'), icon: 'trending-down-outline' },
  { k: 'savings', label: tr('Savings'), icon: 'leaf-outline' },
];

const SAVINGS_AMBER = '#f59e0b';
const ENTRY_LIMIT = 30;

export default function ReportsScreen({ onBack }: { onBack?: () => void }) {
  const today = todayIso();
  const [periodKind, setPeriodKind] = useState<PeriodKind>('this');
  const [custom, setCustom] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const [view, setView] = useState<ReportView>('overview');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  // Bumped whenever the tab comes into view, so entries added elsewhere show up.
  const [version, setVersion] = useState(0);
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));

  const period = useMemo(() => periodFor(periodKind, today, custom), [periodKind, today, custom]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState(false);
  useEffect(() => {
    if (!summary) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setSummary(false); return true; });
    return () => h.remove();
  }, [summary]);

  // The file holds exactly what is on screen: this period, this report, this category.
  const download = () => {
    const run = async (kind: 'pdf' | 'csv') => {
      setBusy(true);
      try {
        const doc = buildReport(view, period, categoryId, today);
        const ok = kind === 'pdf' ? await shareReportPdf(view, doc, colors.accentFill) : await shareReportCsv(view, doc);
        if (!ok) Alert.alert(tr('Cannot share'), tr('Sharing is not available on this device.'));
      } catch {
        Alert.alert(tr('Download failed'), tr('The report file could not be made. Please try again.'));
      } finally {
        setBusy(false);
      }
    };
    const viewName = VIEWS.find((v) => v.k === view)?.label ?? 'Report';
    Alert.alert(tr('Download report'), `${viewName} · ${period.label}`, [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Excel (CSV)'), onPress: () => void run('csv') },
      { text: tr('PDF'), onPress: () => void run('pdf') },
    ]);
  };

  if (summary) {
    // Early in a month the newest full month is the last one; later on, this month so far is shown first.
    const first = Number(today.slice(8, 10)) <= 7 ? previousMonth(today.slice(0, 7)) : today.slice(0, 7);
    // In early January the year just finished comes first.
    const newYear = today.slice(5, 7) === '01' && Number(today.slice(8, 10)) <= 14;
    return (
      <SummaryScreen initialMonth={first} home={today.slice(0, 7)} onBack={() => setSummary(false)}
        initialMode={newYear ? 'year' : 'month'} initialYear={newYear ? String(Number(today.slice(0, 4)) - 1) : today.slice(0, 4)} />
    );
  }

  const body = (
    <>
      <Pressable style={styles.summaryBtn} onPress={() => setSummary(true)} accessibilityRole="button">
        <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
        <Text style={styles.summaryBtnText}>{tr('Summary cards: month and year')}</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {PERIODS.map(({ k, label }) => {
          const on = periodKind === k;
          return (
            <Pressable
              key={k}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => setPeriodKind(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              {k === 'custom' ? <Ionicons name="calendar-outline" size={15} color={on ? '#ffffff' : colors.text} /> : null}
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {periodKind === 'custom' ? (
        <View style={styles.rangeRow}>
          <View style={styles.flex}>
            <Text style={styles.rangeLabel}>{tr('From')}</Text>
            <DateField value={custom.from} onChange={(from) => setCustom((c) => ({ ...c, from }))} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.rangeLabel}>{tr('To')}</Text>
            <DateField value={custom.to} onChange={(to) => setCustom((c) => ({ ...c, to }))} />
          </View>
        </View>
      ) : null}

      <View style={styles.periodLine}>
        <Ionicons name="calendar" size={16} color={colors.accent} />
        <Text style={styles.periodText}>{period.label}</Text>
        {period.months > 1 ? <Text style={styles.periodSub}>{tr('{months} months', { months: period.months })}</Text> : null}
        <View style={styles.flex} />
        <Pressable style={styles.download} onPress={download} disabled={busy} accessibilityRole="button" accessibilityLabel={tr('Download this report as PDF or Excel')}>
          {busy ? <ActivityIndicator size="small" color="#ffffff" /> : <Ionicons name="download-outline" size={17} color="#ffffff" />}
          <Text style={styles.downloadText}>{busy ? tr('Making…') : tr('Download')}</Text>
        </Pressable>
      </View>

      <View style={styles.segment}>
        {VIEWS.map(({ k, label, icon }) => {
          const on = view === k;
          return (
            <Pressable
              key={k}
              style={[styles.segBtn, on && styles.segOn]}
              onPress={() => setView(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Ionicons name={icon} size={16} color={on ? colors.accent : colors.muted} />
              <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {view === 'overview' ? (
        <Overview from={period.from} to={period.to} chart={chartMonths(period)} version={version} onCategory={(id) => { setCategoryId(id); setView('category'); }} />
      ) : view === 'category' ? (
        <CategoryReport from={period.from} to={period.to} months={period.months} chart={chartMonths(period)} version={version} categoryId={categoryId} onPick={setCategoryId} />
      ) : view === 'debts' ? (
        <DebtsReport from={period.from} to={period.to} version={version} />
      ) : (
        <SavingsReportView from={period.from} to={period.to} chart={chartMonths(period)} version={version} />
      )}
    </>
  );

  // Opened as a tab, the header already shows the title; opened from elsewhere it gets a back arrow.
  if (onBack) return <Shell title={tr('Reports')} onBack={onBack}>{body}</Shell>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {body}
    </ScrollView>
  );
}

// ---------- Overview ----------

function Overview(props: { from: string; to: string; chart: { fromMonth: string; toMonth: string }; version: number; onCategory: (id: number) => void }) {
  const { from, to, chart, version } = props;
  const data = useMemo(() => {
    void version;
    return {
      sum: rangeSummary(from, to),
      cats: byCategoryRange('expense', from, to),
      income: byCategoryRange('income', from, to),
      tags: expenseByTagRange(from, to),
      trend: monthTotalsBetween(chart.fromMonth, chart.toMonth),
    };
  }, [from, to, chart.fromMonth, chart.toMonth, version]);
  const { sum, cats, income, tags, trend } = data;
  const left = sum.incomePaise - sum.expensePaise;
  const rate = sum.incomePaise > 0 ? Math.round((left / sum.incomePaise) * 100) : null;

  return (
    <>
      <View style={styles.tiles}>
        <Tile icon="arrow-down" color={colors.income} label={tr('Income')} value={rupees(sum.incomePaise)} />
        <Tile icon="arrow-up" color={colors.expense} label={tr('Spent')} value={rupees(sum.expensePaise)} />
        <Tile icon="wallet-outline" color={left >= 0 ? colors.accent : colors.expense} label={tr('Left')} value={rupees(left)} />
      </View>

      <Panel>
        <SectionHeader icon="leaf-outline" color={colors.income} title={tr('Savings rate')} right={rate !== null ? `${rate}%` : undefined} />
        {rate !== null ? (
          <>
            <ProgressBar pct={Math.max(0, rate)} height={10} color={rateColor(rate)} />
            <Text style={styles.meta}>{rateText(rate)}</Text>
          </>
        ) : (
          <Text style={styles.meta}>{tr('Add your income for this period to see how much you saved.')}</Text>
        )}
      </Panel>

      <Panel>
        <SectionHeader icon="pie-chart-outline" color={colors.accent} title={tr('Where the money went')} right={cats.length ? rupees(sum.expensePaise) : undefined} />
        {cats.length === 0 ? (
          <EmptyState icon="wallet-outline" title={tr('No expenses in this period')} />
        ) : (
          <>
            <CategoryBreakdown items={cats} onPress={(i) => props.onCategory(cats[i].categoryId)} />
            <Text style={styles.meta}>{tr('Tap a category for its own report.')}</Text>
          </>
        )}
      </Panel>

      {income.length > 0 ? (
        <Panel>
          <SectionHeader icon="cash-outline" color={colors.income} title={tr('Where the money came from')} right={rupees(sum.incomePaise)} />
          {income.map((c) => (
            <Pressable key={c.categoryId} style={shared.listRow} onPress={() => props.onCategory(c.categoryId)}>
              <LetterBubble name={c.name} size={34} />
              <View style={styles.flex}>
                <Text style={shared.rowName}>{c.name}</Text>
                <Text style={shared.rowSub}>{c.count} {c.count === 1 ? 'entry' : 'entries'}</Text>
              </View>
              <Text style={[shared.rowAmt, { color: colors.income }]}>{rupees(c.paise)}</Text>
            </Pressable>
          ))}
        </Panel>
      ) : null}

      {tags.length > 0 ? (
        <Panel>
          <SectionHeader icon="pricetag-outline" color="#8b5cf6" title={tr('By tag (for whom)')} />
          {tags.map((t) => (
            <View key={t.name} style={shared.listRow}>
              <IconBubble name="pricetag" color="#8b5cf6" size={30} round />
              <Text style={[shared.rowName, styles.flex]}>#{t.name}</Text>
              <Text style={shared.rowAmt}>{rupees(t.paise)}</Text>
            </View>
          ))}
        </Panel>
      ) : null}

      <Panel>
        <SectionHeader icon="bar-chart-outline" color={colors.accent} title={tr('Month by month ({length})', { length: trend.length })} />
        <Legend items={[{ color: colors.income, label: tr('Income') }, { color: colors.expense, label: tr('Spent') }]} />
        <TrendChart
          months={trend.map((t) => t.month)}
          bars={trend.map((t) => [{ v: t.incomePaise, color: colors.income }, { v: t.expensePaise, color: colors.expense }])}
          detail={(i) => `+${rupees(trend[i].incomePaise)}   -${rupees(trend[i].expensePaise)}   = ${rupees(trend[i].incomePaise - trend[i].expensePaise)}`}
        />
      </Panel>
    </>
  );
}

// ---------- One category ----------

function CategoryReport(props: {
  from: string;
  to: string;
  months: number;
  chart: { fromMonth: string; toMonth: string };
  version: number;
  categoryId: number | null;
  onPick: (id: number) => void;
}) {
  const { from, to, chart, version } = props;
  const all = useMemo(() => {
    void version;
    // Reports pick a main category; its sub-categories are counted in it and broken down below.
    return [...getCategories('expense'), ...getCategories('income')];
  }, [version]);
  const mains = useMemo(() => all.filter((c) => c.parentId === null), [all]);
  const spending = useMemo(() => {
    void version;
    return byCategoryRange('expense', from, to);
  }, [from, to, version]);

  // With nothing picked yet, start with the category that took the most money in this period.
  const id = useMemo(() => {
    void version;
    return resolveCategoryId(from, to, props.categoryId);
  }, [from, to, props.categoryId, version]);
  const cat = all.find((c) => c.id === id) ?? null;

  const data = useMemo(() => {
    void version;
    if (id === null) return null;
    return {
      entries: transactionsBetween(from, to, id),
      subs: bySubCategoryRange(id, from, to),
      trend: monthTotalsBetween(chart.fromMonth, chart.toMonth, id),
      allSpent: rangeSummary(from, to).expensePaise,
    };
  }, [id, from, to, chart.fromMonth, chart.toMonth, version]);

  if (!cat || !data) return <Panel><EmptyState icon="pricetags-outline" title={tr('No categories yet')} /></Panel>;

  const isIncome = cat.kind === 'income';
  const total = data.entries.reduce((s, t) => s + t.amountPaise, 0);
  const share = !isIncome && data.allSpent > 0 ? Math.round((total / data.allSpent) * 100) : null;
  const color = colorFor(cat.name);
  const seriesColor = isIncome ? colors.income : color;
  const hasSubs = all.some((c) => c.parentId === cat.id);
  const subName = (full: string) => full.split(SUB_SEPARATOR)[1];

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {mains.map((c) => {
          const on = c.id === id;
          const used = spending.some((s) => s.categoryId === c.id);
          return (
            <Pressable key={c.id} style={[styles.catChip, on && { backgroundColor: colorFor(c.name), borderColor: colorFor(c.name) }]} onPress={() => props.onPick(c.id)}>
              {c.kind === 'income' ? <Ionicons name="arrow-down" size={13} color={on ? '#ffffff' : colors.income} /> : null}
              <Text style={[styles.chipText, on && styles.chipTextOn, !on && !used && c.kind === 'expense' && { color: colors.muted }]}>{c.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[shared.hero, { backgroundColor: color, shadowColor: color }]}>
        <View style={shared.spread}>
          <Text style={shared.heroLabel}>{tr('{v} on {name}', { v: isIncome ? tr('Received') : tr('Spent'), name: cat.name })}</Text>
          <Text style={shared.heroLabel}>{isIncome ? tr('Income') : tr('Expense')}</Text>
        </View>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(total)}</Text>
        <View style={shared.statRow}>
          <HeroStat label={tr('Entries')} value={String(data.entries.length)} />
          <HeroStat label={tr('A month')} value={rupees(Math.round(total / Math.max(1, props.months)))} />
          {share !== null ? <HeroStat label={tr('Of spending')} value={`${share}%`} /> : null}
        </View>
      </View>

      {hasSubs && data.subs.length > 0 ? (
        <Panel>
          <SectionHeader icon="git-branch-outline" color={seriesColor} title={tr('By sub-category')} right={rupees(total)} />
          <CategoryBreakdown items={data.subs.map((r) => ({ name: r.general ? `${cat.name} (general)` : r.name, paise: r.paise }))} />
        </Panel>
      ) : null}

      <Panel>
        <SectionHeader icon="bar-chart-outline" color={seriesColor} title={tr('Month by month ({length})', { length: data.trend.length })} />
        <TrendChart
          months={data.trend.map((t) => t.month)}
          bars={data.trend.map((t) => [{ v: isIncome ? t.incomePaise : t.expensePaise, color: seriesColor }])}
          detail={(i) => rupees(isIncome ? data.trend[i].incomePaise : data.trend[i].expensePaise)}
        />
      </Panel>

      <Panel>
        <SectionHeader icon="list-outline" color={colors.accent} title={tr('Entries')} right={data.entries.length ? String(data.entries.length) : undefined} />
        {data.entries.length === 0 ? <Text style={styles.meta}>{tr('Nothing in {name} in this period.', { name: cat.name })}</Text> : null}
        {data.entries.slice(0, ENTRY_LIMIT).map((t) => (
          <View key={t.id} style={styles.entryRow}>
            <View style={styles.flex}>
              <Text style={shared.rowName} numberOfLines={1}>{t.note || t.categoryName}</Text>
              <Text style={shared.rowSub} numberOfLines={1}>
                {dayLabel(t.date)}{t.note && subName(t.categoryName) ? ` · ${subName(t.categoryName)}` : ''} · {t.accountName}{t.tag ? ` · #${t.tag}` : ''}
              </Text>
            </View>
            <Text style={[shared.rowAmt, isIncome && { color: colors.income }]}>{isIncome ? '+' : '-'}{rupees(t.amountPaise)}</Text>
          </View>
        ))}
        {data.entries.length > ENTRY_LIMIT ? (
          <Text style={styles.meta}>{tr('And {v} more. The Entries tab lists them all.', { v: data.entries.length - ENTRY_LIMIT })}</Text>
        ) : null}
      </Panel>
    </>
  );
}

// ---------- Debts ----------

function DebtsReport({ from, to, version }: { from: string; to: string; version: number }) {
  const r = useMemo(() => {
    void version;
    return debtReport(from, to);
  }, [from, to, version]);
  const planPct = r.plannedPaise > 0 ? Math.round((r.plannedPaidPaise / r.plannedPaise) * 100) : null;

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroLabel}>{tr('Paid on debts in this period')}</Text>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.paidPaise)}</Text>
        <View style={shared.statRow}>
          <HeroStat label={tr('Still to pay (all)')} value={rupees(r.stillToPayPaise)} />
          <HeroStat label={tr('Planned this period')} value={rupees(r.plannedPaise)} />
        </View>
      </View>

      <Panel>
        <SectionHeader icon="people-outline" color={colors.expense} title={tr('Paid by debt')} />
        {r.byDebt.length === 0 && r.otherPaise === 0 ? <Text style={styles.meta}>{tr('No debt payments in this period.')}</Text> : null}
        {r.byDebt.map((d) => (
          <View key={d.name} style={shared.listRow}>
            <LetterBubble name={d.name} size={34} />
            <View style={styles.flex}>
              <Text style={shared.rowName} numberOfLines={1}>{d.name}</Text>
              <Text style={shared.rowSub}>{d.count} {d.count === 1 ? 'payment' : 'payments'}</Text>
            </View>
            <Text style={shared.rowAmt}>{rupees(d.paise)}</Text>
          </View>
        ))}
        {r.otherPaise > 0 ? (
          <View style={shared.listRow}>
            <IconBubble name="create-outline" color={colors.muted} size={34} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>{tr('Other EMI / Debt entries')}</Text>
              <Text style={shared.rowSub}>{tr('Typed in Entries, not linked to a debt')}</Text>
            </View>
            <Text style={shared.rowAmt}>{rupees(r.otherPaise)}</Text>
          </View>
        ) : null}
      </Panel>

      <Panel>
        <SectionHeader icon="calendar-outline" color={colors.accent} title={tr('Plan for this period')} right={planPct !== null ? tr('{planPct}% paid', { planPct: planPct }) : undefined} />
        {planPct === null ? (
          <Text style={styles.meta}>{tr('No debt payments were planned for these months.')}</Text>
        ) : (
          <>
            <ProgressBar pct={planPct} height={10} color={planPct >= 100 ? colors.income : colors.accent} />
            <Text style={styles.meta}>{tr('Paid {plannedPaidPaise} of {plannedPaise} planned.', { plannedPaidPaise: rupees(r.plannedPaidPaise), plannedPaise: rupees(r.plannedPaise) })}</Text>
            {r.unpaid.length > 0 ? <Text style={styles.subHead}>{tr('Not paid yet')}</Text> : null}
            {r.unpaid.map((u) => (
              <View key={`${u.name}-${u.month}`} style={shared.listRow}>
                <Ionicons name="ellipse-outline" size={22} color={colors.expense} />
                <View style={styles.flex}>
                  <Text style={shared.rowName} numberOfLines={1}>{u.name}</Text>
                  <Text style={shared.rowSub}>{monthLabel(u.month)}</Text>
                </View>
                <Text style={[shared.rowAmt, { color: colors.expense }]}>{rupees(u.amountPaise)}</Text>
              </View>
            ))}
          </>
        )}
      </Panel>
    </>
  );
}

// ---------- Savings ----------

function SavingsReportView({ from, to, chart, version }: { from: string; to: string; chart: { fromMonth: string; toMonth: string }; version: number }) {
  const data = useMemo(() => {
    void version;
    const months = monthTotalsBetween(chart.fromMonth, chart.toMonth).map((m) => m.month);
    return {
      s: savingsReport(from, to),
      trend: months.map((m) => ({ month: m, kept: savingsReport(`${m}-01`, monthEnd(m)).keptPaise })),
    };
  }, [from, to, chart.fromMonth, chart.toMonth, version]);
  const { s, trend } = data;
  const rate = s.earnedPaise > 0 ? Math.round((s.keptPaise / s.earnedPaise) * 100) : null;

  return (
    <>
      <View style={shared.hero}>
        <View style={shared.spread}>
          <Text style={shared.heroLabel}>{tr('Kept (earned minus spent)')}</Text>
          {rate !== null ? <Text style={shared.heroLabel}>{tr('{rate}% of income', { rate: rate })}</Text> : null}
        </View>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(s.keptPaise)}</Text>
        {rate !== null ? <ProgressBar pct={Math.max(0, rate)} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} /> : null}
        <View style={shared.statRow}>
          <HeroStat label={tr('Earned')} value={rupees(s.earnedPaise)} />
          <HeroStat label={tr('Spent')} value={rupees(s.spentPaise)} />
        </View>
      </View>
      <Text style={styles.note}>{tr('Money moved into or out of savings goals, and Savings entries, are not counted as earning or spending here.')}</Text>

      <Panel>
        <SectionHeader icon="arrow-down-circle-outline" color={colors.income} title={tr('Put into savings')} right={rupees(s.putAsidePaise)} />
        <View style={shared.listRow}>
          <IconBubble name="add" color={colors.income} size={30} round />
          <Text style={[shared.rowName, styles.flex]}>{tr('Moved into goals')}</Text>
          <Text style={[shared.rowAmt, { color: colors.income }]}>+{rupees(s.goalInPaise)}</Text>
        </View>
        <View style={shared.listRow}>
          <IconBubble name="remove" color={colors.expense} size={30} round />
          <Text style={[shared.rowName, styles.flex]}>{tr('Taken out of goals')}</Text>
          <Text style={[shared.rowAmt, { color: colors.expense }]}>-{rupees(s.goalOutPaise)}</Text>
        </View>
        {s.putAsidePaise - (s.goalInPaise - s.goalOutPaise) > 0 ? (
          <View style={shared.listRow}>
            <IconBubble name="create-outline" color={colors.muted} size={30} round />
            <Text style={[shared.rowName, styles.flex]}>{tr('Other Savings entries')}</Text>
            <Text style={shared.rowAmt}>+{rupees(s.putAsidePaise - (s.goalInPaise - s.goalOutPaise))}</Text>
          </View>
        ) : null}
      </Panel>

      <Panel>
        <SectionHeader icon="flag-outline" color={SAVINGS_AMBER} title={tr('Savings goals')} />
        {s.byGoal.length === 0 ? <Text style={styles.meta}>{tr('No savings goals yet. Add one in Settings, Savings goals.')}</Text> : null}
        {s.byGoal.map((g) => {
          const pct = g.targetPaise > 0 ? Math.round((g.savedPaise / g.targetPaise) * 100) : null;
          const moved = g.inPaise - g.outPaise;
          return (
            <View key={g.name} style={styles.goalRow}>
              <View style={shared.spread}>
                <Text style={[shared.rowName, styles.bold]} numberOfLines={1}>{g.name}</Text>
                <Text style={[shared.rowAmt, moved > 0 ? { color: colors.income } : moved < 0 ? { color: colors.expense } : { color: colors.muted }]}>
                  {moved > 0 ? '+' : moved < 0 ? '-' : ''}{rupees(Math.abs(moved))}
                </Text>
              </View>
              <ProgressBar pct={pct ?? 0} height={6} color={pct !== null && pct >= 100 ? colors.income : SAVINGS_AMBER} />
              <Text style={shared.rowSub}>
                {tr('{savedPaise} saved{v} · this period {v2} {rupees}', { savedPaise: rupees(g.savedPaise), v: g.targetPaise > 0 ? tr(' of {targetPaise} ({pct}%)', { targetPaise: rupees(g.targetPaise), pct: pct }) : '', v2: moved >= 0 ? tr('added') : tr('took out'), rupees: rupees(Math.abs(moved)) })}
              </Text>
            </View>
          );
        })}
      </Panel>

      <Panel>
        <SectionHeader icon="bar-chart-outline" color={colors.income} title={tr('Kept each month ({length})', { length: trend.length })} />
        <Legend items={[{ color: colors.income, label: tr('Kept') }, { color: colors.expense, label: tr('Spent more than earned') }]} />
        <TrendChart
          months={trend.map((t) => t.month)}
          bars={trend.map((t) => [{ v: Math.abs(t.kept), color: t.kept >= 0 ? colors.income : colors.expense }])}
          detail={(i) => `${trend[i].kept < 0 ? 'Short by ' : 'Kept '}${rupees(Math.abs(trend[i].kept))}`}
        />
      </Panel>
    </>
  );
}

// ---------- Small pieces ----------

function rateColor(rate: number): string {
  return rate >= 20 ? colors.income : rate >= 0 ? SAVINGS_AMBER : colors.expense;
}

function rateText(rate: number): string {
  if (rate >= 20) return tr('Great: you kept a fifth or more of your income.');
  if (rate >= 0) return tr('You kept some of your income. Aim for 20% or more.');
  return tr('You spent more than you earned in this period.');
}

function Tile({ icon, color, label, value }: { icon: IconName; color: string; label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <IconBubble name={icon} color={color} size={30} round />
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={[shared.stat, styles.heroStat]}>
      <Text style={shared.statLabel} numberOfLines={1}>{label}</Text>
      <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <View style={styles.legend}>
      {items.map((i) => (
        <View key={i.label} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: i.color }]} />
          <Text style={styles.meta}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

// Bars per month; tap a month to see its amounts. With many months the labels thin out.
function TrendChart({ months, bars, detail }: { months: string[]; bars: { v: number; color: string }[][]; detail: (i: number) => string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked !== null && picked < months.length ? picked : months.length - 1;
  const max = Math.max(1, ...bars.flat().map((b) => b.v));
  const every = months.length > 8 ? 2 : 1;
  if (months.length === 0) return null;
  return (
    <>
      <View style={styles.chart}>
        {months.map((m, i) => {
          const on = i === sel;
          return (
            <Pressable key={m} style={[styles.col, on && styles.colOn]} onPress={() => setPicked(i)} accessibilityLabel={`${monthLabel(m)}: ${detail(i)}`}>
              <View style={[styles.bars, !on && styles.dim]}>
                {bars[i].map((b, j) => (
                  <View key={j} style={[styles.bar, { height: `${(b.v / max) * 100}%`, backgroundColor: b.color }]} />
                ))}
              </View>
              <Text style={[styles.tick, on && styles.tickOn]} maxFontSizeMultiplier={1.2}>
                {i % every === 0 || on ? monthLabel(m).slice(0, 3) : ' '}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.detailBox}>
        <Text style={styles.detailTitle}>{monthLabel(months[sel])}</Text>
        <Text style={styles.detailVal}>{detail(sel)}</Text>
      </View>
      <Text style={styles.meta}>{tr('Tap a month to see its amounts.')}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  chips: { gap: 8, paddingRight: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextOn: { color: '#ffffff' },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  rangeRow: { flexDirection: 'row', gap: 10 },
  rangeLabel: { fontSize: 12, color: colors.muted, marginBottom: 4, marginLeft: 4 },
  periodLine: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  periodText: { flexShrink: 1, fontSize: 18, fontWeight: '800', color: colors.text },
  periodSub: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  download: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: colors.accentFill },
  downloadText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  segment: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: 14, padding: 3 },
  segBtn: { flex: 1, minHeight: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', gap: 2 },
  segOn: { backgroundColor: colors.card, elevation: 1 },
  segText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.accent },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, gap: 6, backgroundColor: colors.card, borderRadius: radius + 4, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  tileLabel: { fontSize: 12, color: colors.muted },
  tileValue: { fontSize: 16, fontWeight: '800' },
  heroStat: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  note: { fontSize: 12, color: colors.muted, lineHeight: 17, paddingHorizontal: 4, marginTop: -4 },
  subHead: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 6 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  goalRow: { gap: 6, paddingVertical: 6 },
  legend: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chart: { flexDirection: 'row', gap: 4, height: 150, alignItems: 'flex-end', marginTop: 4 },
  col: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 6, borderRadius: 10, paddingTop: 6, paddingHorizontal: 2 },
  colOn: { backgroundColor: tint(colors.accent, 0.08) },
  bars: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 2 },
  dim: { opacity: 0.45 },
  tick: { fontSize: 11, color: colors.muted, paddingBottom: 4 },
  tickOn: { color: colors.accent, fontWeight: '700' },
  detailBox: { backgroundColor: colors.bg, borderRadius: radius, padding: 12, gap: 4 },
  detailTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
  detailVal: { fontSize: 15, fontWeight: '700', color: colors.text },
  summaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: tint(colors.accent, 0.08), borderRadius: radius + 4, paddingHorizontal: 14, paddingVertical: 12 },
  summaryBtnText: { flex: 1, color: colors.accent, fontWeight: '700', fontSize: 15 },
});
