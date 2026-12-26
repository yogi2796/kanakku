import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProgressBar from '../components/ProgressBar';
import Shell from '../components/Shell';
import { expenseByCategory, expenseByTag, monthSummary, monthlyTotals } from '../db';
import { currentMonth, monthLabel, rupees } from '../format';
import { colors, radius } from '../theme';

function shift(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function ReportsScreen({ onBack }: { onBack?: () => void }) {
  const [month, setMonth] = useState(currentMonth());
  const [picked, setPicked] = useState<string | null>(null);
  const sum = useMemo(() => monthSummary(month), [month]);
  const cats = useMemo(() => expenseByCategory(month), [month]);
  const tags = useMemo(() => expenseByTag(month), [month]);
  const trend = useMemo(() => monthlyTotals(month, 6), [month]);

  const left = sum.incomePaise - sum.expensePaise;
  const rate = sum.incomePaise > 0 ? Math.round((left / sum.incomePaise) * 100) : null;
  const top = cats.length ? cats[0].paise : 1;
  const selected = trend.find((t) => t.month === (picked ?? month));
  const trendMax = Math.max(1, ...trend.map((t) => Math.max(t.incomePaise, t.expensePaise)));

  return (
    <Shell title="Reports" onBack={onBack}>
      <View style={styles.nav}>
        <Pressable onPress={() => setMonth(shift(month, -1))}><Text style={styles.navBtn}>‹ Prev</Text></Pressable>
        <Text style={styles.navTitle}>{monthLabel(month)}</Text>
        <Pressable onPress={() => setMonth(shift(month, 1))}><Text style={styles.navBtn}>Next ›</Text></Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.row}><View style={styles.iconLabel}><Ionicons name="arrow-down-circle" size={16} color={colors.income} /><Text style={styles.label}>Income</Text></View><Text style={[styles.val, { color: colors.income }]}>{rupees(sum.incomePaise)}</Text></View>
        <View style={styles.row}><View style={styles.iconLabel}><Ionicons name="arrow-up-circle" size={16} color={colors.expense} /><Text style={styles.label}>Spent</Text></View><Text style={[styles.val, { color: colors.expense }]}>{rupees(sum.expensePaise)}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Left</Text><Text style={[styles.val, { color: left >= 0 ? colors.income : colors.expense }]}>{rupees(left)}</Text></View>
        {rate !== null ? <Text style={styles.meta}>Saved {rate}% of income</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Where the money went</Text>
        {cats.length === 0 ? <Text style={styles.meta}>No expenses in this month.</Text> : null}
        {cats.map((c) => (
          <View key={c.name} style={styles.gap}>
            <View style={styles.row}>
              <Text style={styles.label}>{c.name}</Text>
              <Text style={styles.val}>{rupees(c.paise)} · {sum.expensePaise ? Math.round((c.paise / sum.expensePaise) * 100) : 0}%</Text>
            </View>
            <ProgressBar pct={Math.max(3, (c.paise / top) * 100)} color={colors.accent} />
          </View>
        ))}
      </View>

      {tags.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.h2}>By tag (for whom)</Text>
          {tags.map((t) => (
            <View key={t.name} style={styles.row}>
              <Text style={styles.label}>#{t.name}</Text>
              <Text style={styles.val}>{rupees(t.paise)}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.h2}>Last 6 months</Text>
        <View style={styles.chart}>
          {trend.map((t) => (
            <Pressable key={t.month} style={[styles.col, t.month !== (picked ?? month) && styles.dim]} onPress={() => setPicked(t.month)} accessibilityLabel={`${monthLabel(t.month)}: income ${rupees(t.incomePaise)}, spent ${rupees(t.expensePaise)}`}>
              <View style={styles.bars}>
                <View style={[styles.bar, { height: `${(t.incomePaise / trendMax) * 100}%`, backgroundColor: colors.income }]} />
                <View style={[styles.bar, { height: `${(t.expensePaise / trendMax) * 100}%`, backgroundColor: colors.expense }]} />
              </View>
              <Text style={styles.tick} maxFontSizeMultiplier={1.2}>{monthLabel(t.month).slice(0, 3)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.detail}>
          {selected ? `${monthLabel(selected.month)}: income ${rupees(selected.incomePaise)}, spent ${rupees(selected.expensePaise)}` : ''}
        </Text>
        <Text style={styles.meta}>Tap a bar for its amounts. Green is income, red is spent.</Text>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { color: colors.accent, fontWeight: '600', fontSize: 15 },
  navTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  gap: { gap: 5 },
  iconLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dim: { opacity: 0.5 },
  detail: { fontSize: 14, fontWeight: '600', color: colors.text },
  h2: { fontSize: 16, fontWeight: '700', color: colors.text },
  label: { color: colors.text },
  val: { fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  track: { height: 8, backgroundColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.accentFill },
  chart: { flexDirection: 'row', gap: 8, height: 140, alignItems: 'flex-end' },
  col: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  bars: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, borderRadius: 3, minHeight: 2 },
  tick: { fontSize: 11, color: colors.muted },
});
