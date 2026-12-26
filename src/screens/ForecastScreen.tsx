import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Forecast, FlowItem } from '../forecast';
import { dayLabel, monthShort, rupees } from '../format';
import BackHeader from '../components/BackHeader';
import BalanceChart from '../components/BalanceChart';
import { IconBubble, Panel, SectionHeader, shared } from '../components/Display';
import { colors, radius, tint } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const SOURCE: Record<FlowItem['source'], { icon: IconName; word: string }> = {
  recurring: { icon: 'repeat', word: 'Recurring' },
  bill: { icon: 'receipt-outline', word: 'Bill' },
  debt: { icon: 'trending-down', word: 'EMI / debt' },
  lent: { icon: 'hand-left-outline', word: 'Lent money due back' },
  goal: { icon: 'flag-outline', word: 'Savings goal' },
};
const dm = (iso: string) => `${Number(iso.slice(8, 10))} ${monthShort(iso)}`;

// The short version on Home. Tapping it opens the full forecast.
export function ForecastCard({ f, today, onPress }: { f: Forecast; today: string; onPress: () => void }) {
  const short = f.freePaise < 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Free to spend this month ${rupees(f.freePaise)}. Open the forecast.`}>
      <Panel accent={short ? colors.expense : colors.income}>
        <View style={shared.spread}>
          <View style={styles.flex}>
            <Text style={styles.cardLabel}>{short ? 'Short this month' : 'Free to spend this month'}</Text>
            <Text style={[styles.cardAmt, { color: short ? colors.expense : colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {rupees(short ? -f.freePaise : f.freePaise)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </View>
        <BalanceChart days={f.days} today={today} height={44} compact />
        <Text style={[styles.cardSub, short && styles.warnText]}>
          {short
            ? `Planned payments and budgets are more than your money${f.shortOn ? `; it may run out around ${dm(f.shortOn)}` : ''}.`
            : f.shortOn
              ? `About ${rupees(f.perDayPaise)} a day, but money is tight around ${dm(f.shortOn)}.`
              : `About ${rupees(f.perDayPaise)} a day for the ${f.daysLeft} ${f.daysLeft === 1 ? 'day' : 'days'} left, after bills, EMIs, goals and budgets.`}
        </Text>
      </Panel>
    </Pressable>
  );
}

export default function ForecastScreen({ f, today, onBack, onSetBalances }: { f: Forecast; today: string; onBack: () => void; onSetBalances: () => void }) {
  const short = f.freePaise < 0;
  const rows: { label: string; sub: string; paise: number; sign: 1 | -1; icon: IconName; color: string }[] = [
    { label: 'Money now', sub: f.basis === 'accounts' ? 'All account balances' : "This month's income less spending", paise: f.startPaise, sign: 1, icon: 'wallet-outline', color: colors.accent },
    { label: 'Income still coming', sub: 'Recurring income, and lent money due back', paise: f.incomeLeftPaise, sign: 1, icon: 'arrow-down', color: colors.income },
    { label: 'Bills and subscriptions', sub: 'Due before the month ends', paise: f.billsPaise, sign: -1, icon: 'receipt-outline', color: colors.expense },
    { label: 'EMIs and card bills', sub: 'Unpaid debt payments, overdue included', paise: f.debtsPaise, sign: -1, icon: 'trending-down', color: colors.expense },
    { label: 'Recurring payments', sub: 'Rent and other items still to be added', paise: f.recurringOutPaise, sign: -1, icon: 'repeat', color: colors.expense },
    // shown only when a goal has a monthly plan
    ...(f.goalsPaise > 0 ? [{ label: 'Savings goals', sub: 'Still to put aside this month to stay on plan', paise: f.goalsPaise, sign: -1 as const, icon: 'flag-outline' as IconName, color: colors.expense }] : []),
    { label: 'Budgets still to spend', sub: 'What your budgets allow, less the above', paise: f.budgetLeftPaise, sign: -1, icon: 'speedometer-outline', color: colors.expense },
  ];
  const byDate = new Map<string, FlowItem[]>();
  for (const i of f.items) byDate.set(i.date, [...(byDate.get(i.date) ?? []), i]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title="Cash-flow forecast" onBack={onBack} />

      <View style={[shared.hero, short && { backgroundColor: colors.expense, shadowColor: colors.expense }]}>
        <Text style={shared.heroLabel}>{short ? 'Short by the month end' : 'Free to spend by the month end'}</Text>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(short ? -f.freePaise : f.freePaise)}</Text>
        <Text style={shared.heroCaption}>
          {short
            ? 'What is planned to go out is more than you have and expect. Cut a budget, skip a bill or move a payment.'
            : `About ${rupees(f.perDayPaise)} a day for the ${f.daysLeft} ${f.daysLeft === 1 ? 'day' : 'days'} left in the month.`}
        </Text>
      </View>

      {f.shortOn && !short ? (
        <Panel accent="#f59e0b">
          <View style={shared.listRow}>
            <IconBubble name="warning-outline" color="#d97706" />
            <Text style={[shared.rowName, styles.flex]}>
              Your balance may go below zero around {dayLabel(f.shortOn, today)}, before later income arrives. Keep some money aside for then.
            </Text>
          </View>
        </Panel>
      ) : null}

      <Panel>
        <SectionHeader icon="stats-chart-outline" color={colors.accent} title="Balance through the month" />
        <BalanceChart days={f.days} today={today} />
        <Text style={styles.note}>Each bar is the expected balance at the end of that day. Tap a bar to see it. Budget spending is spread evenly over the days.</Text>
      </Panel>

      <Panel>
        <SectionHeader icon="calculator-outline" color={colors.accent} title="How it adds up" />
        {rows.map((r) => (
          <View key={r.label} style={[shared.listRow, styles.sumRow]}>
            <IconBubble name={r.icon} color={r.color} size={32} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>{r.label}</Text>
              <Text style={shared.rowSub}>{r.sub}</Text>
            </View>
            <Text style={[shared.rowAmt, r.sign < 0 && r.paise > 0 && { color: colors.expense }]}>
              {r.sign < 0 ? (r.paise > 0 ? '−' : '') : r.paise < 0 ? '−' : '+'}
              {rupees(Math.abs(r.paise))}
            </Text>
          </View>
        ))}
        <View style={[shared.spread, styles.total]}>
          <Text style={styles.totalLabel}>Free to spend</Text>
          <Text style={[styles.totalAmt, short && { color: colors.expense }]}>{rupees(f.freePaise)}</Text>
        </View>
      </Panel>

      {f.basis === 'month' ? (
        <Pressable onPress={onSetBalances} accessibilityRole="button">
          <Panel>
            <View style={shared.listRow}>
              <IconBubble name="information-circle-outline" color={colors.accent} />
              <View style={styles.flex}>
                <Text style={shared.rowName}>Set your account balances for a truer figure</Text>
                <Text style={shared.rowSub}>
                  {"No opening balances are set, so 'money now' is this month's income less spending. Tap to enter what each account holds."}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </View>
          </Panel>
        </Pressable>
      ) : null}

      <Panel>
        <SectionHeader icon="calendar-outline" color={colors.accent} title="Still to come this month" right={f.items.length ? `${f.items.length}` : undefined} />
        {f.items.length === 0 ? <Text style={shared.rowSub}>Nothing scheduled. Add recurring items, bills or EMIs to see them here.</Text> : null}
        {[...byDate.entries()].map(([date, list]) => (
          <View key={date} style={styles.dayBlock}>
            <Text style={styles.dayHead}>{dayLabel(date, today)}</Text>
            {list.map((i, k) => (
              <View key={`${i.label}-${k}`} style={shared.listRow}>
                <IconBubble round name={SOURCE[i.source].icon} color={i.dir === 'in' ? colors.income : colors.expense} size={30} />
                <View style={styles.flex}>
                  <Text style={shared.rowName} numberOfLines={1}>{i.label}</Text>
                  <Text style={[shared.rowSub, i.overdue && styles.warnText]}>{i.overdue ? `${SOURCE[i.source].word} · overdue` : SOURCE[i.source].word}</Text>
                </View>
                <Text style={[shared.rowAmt, { color: i.dir === 'in' ? colors.income : colors.text }]}>
                  {i.dir === 'in' ? '+' : '−'}{rupees(i.amountPaise)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </Panel>

      {f.budgetRows.length ? (
        <Panel>
          <SectionHeader icon="speedometer-outline" color={colors.accent} title="Budgets still to spend" />
          {f.budgetRows.map((b) => (
            <View key={b.name} style={shared.spread}>
              <Text style={shared.rowName}>{b.name}</Text>
              <Text style={shared.rowAmt}>{rupees(b.leftPaise)}</Text>
            </View>
          ))}
          <Text style={styles.note}>{"Bills, EMIs and recurring items in a budget's category are already counted above, so they are left out here."}</Text>
        </Panel>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  flex: { flex: 1 },
  cardLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  cardAmt: { fontSize: 26, fontWeight: '800' },
  cardSub: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  warnText: { color: colors.expense, fontWeight: '600' },
  note: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  sumRow: { paddingVertical: 6 },
  total: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10, marginTop: 2 },
  totalLabel: { fontSize: 16, fontWeight: '800', color: colors.text },
  totalAmt: { fontSize: 18, fontWeight: '800', color: colors.text },
  dayBlock: { gap: 2, paddingTop: 6 },
  dayHead: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, backgroundColor: tint(colors.accent, 0.06), borderRadius: radius, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
});
