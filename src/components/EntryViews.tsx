import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txn } from '../db';
import { compactRupees, dayLabel, monthShort, rupees, weekdayShort } from '../format';
import { colors, radius, tint } from '../theme';
import { LetterBubble } from './Display';
import SwipeRow from './SwipeRow';

export interface DayGroup { date: string; items: Txn[]; incomePaise: number; spentPaise: number }

// Entries grouped by day, in the order the entries come in.
export function groupByDay(items: Txn[]): DayGroup[] {
  const out: DayGroup[] = [];
  const at = new Map<string, DayGroup>();
  for (const t of items) {
    let g = at.get(t.date);
    if (!g) {
      g = { date: t.date, items: [], incomePaise: 0, spentPaise: 0 };
      at.set(t.date, g);
      out.push(g);
    }
    g.items.push(t);
    if (t.kind === 'income') g.incomePaise += t.amountPaise;
    else g.spentPaise += t.amountPaise;
  }
  return out;
}

// One entry: tap to edit, long-press for more, swipe left to delete (when onDelete is given).
export function EntryRow(props: { t: Txn; onPress: () => void; onLongPress: () => void; onDelete?: () => void; compact?: boolean }) {
  const { t, compact } = props;
  const meta = [t.accountName, t.note, t.tag ? `#${t.tag}` : ''].filter(Boolean).join(' · ');
  const row = (
    <Pressable
      style={({ pressed }) => [compact ? styles.rowCompact : styles.row, pressed && styles.pressed]}
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${t.categoryName}, ${t.kind === 'income' ? 'income' : 'expense'} ${rupees(t.amountPaise)}. Tap to edit.`}
    >
      <LetterBubble name={t.categoryName} size={compact ? 32 : 38} />
      <View style={styles.left}>
        <Text style={[styles.cat, compact && styles.catCompact]} numberOfLines={1}>{t.categoryName}</Text>
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      <Text style={[styles.amt, compact && styles.amtCompact, { color: t.kind === 'income' ? colors.income : colors.text }]}>
        {t.kind === 'income' ? '+' : '-'}
        {rupees(t.amountPaise)}
      </Text>
    </Pressable>
  );
  return props.onDelete ? <SwipeRow onDelete={props.onDelete}>{row}</SwipeRow> : row;
}

function Totals({ income, spent }: { income: number; spent: number }) {
  return (
    <View style={styles.totals}>
      {income > 0 ? (
        <View style={[styles.pill, { backgroundColor: tint(colors.income, 0.12) }]}>
          <Ionicons name="arrow-down" size={12} color={colors.income} />
          <Text style={[styles.pillText, { color: colors.income }]}>{rupees(income)}</Text>
        </View>
      ) : null}
      {spent > 0 ? (
        <View style={[styles.pill, { backgroundColor: tint(colors.expense, 0.1) }]}>
          <Ionicons name="arrow-up" size={12} color={colors.expense} />
          <Text style={[styles.pillText, { color: colors.expense }]}>{rupees(spent)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ---------- Timeline: days side by side on a line, oldest on the left, opening on the newest ----------
export function Timeline(props: { days: DayGroup[]; today: string; onEdit: (t: Txn) => void; onMore: (t: Txn) => void }) {
  const { width } = useWindowDimensions();
  const colW = Math.min(340, Math.round(width * 0.8));
  const step = colW + 12;
  const days = useMemo(() => [...props.days].reverse(), [props.days]);

  return (
    <View style={styles.timeline}>
      <Text style={styles.swipeHint}>
        <Ionicons name="swap-horizontal" size={13} color={colors.muted} /> Swipe sideways to move through the days
      </Text>
      <FlatList
        horizontal
        data={days}
        keyExtractor={(d) => d.date}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={styles.timelineContent}
        getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
        initialScrollIndex={Math.max(0, days.length - 1)}
        renderItem={({ item: d, index }) => {
          const isToday = d.date === props.today;
          return (
            <View style={{ width: colW, marginRight: 12 }}>
              <View style={styles.axis}>
                <View style={[styles.axisLine, index === 0 && styles.axisHidden]} />
                <View style={[styles.axisDot, isToday && styles.axisDotToday]} />
                <View style={[styles.axisLine, index === days.length - 1 && styles.axisHidden]} />
              </View>
              <View style={[styles.dayCard, isToday && styles.dayCardToday]}>
                <View style={styles.dayCardHead}>
                  <View style={[styles.dateBadge, isToday && { backgroundColor: colors.accentFill }]}>
                    <Text style={[styles.dateWeek, isToday && styles.onAccent]}>{weekdayShort(d.date).toUpperCase()}</Text>
                    <Text style={[styles.dateNum, isToday && styles.onAccent]}>{Number(d.date.slice(8, 10))}</Text>
                    <Text style={[styles.dateMonth, isToday && styles.onAccent]}>{monthShort(d.date)}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.dayTitle}>{dayLabel(d.date, props.today)}</Text>
                    <Text style={styles.meta}>{d.items.length} {d.items.length === 1 ? 'entry' : 'entries'}</Text>
                    <Totals income={d.incomePaise} spent={d.spentPaise} />
                  </View>
                </View>
                <View style={styles.dayItems}>
                  {d.items.map((t) => (
                    <EntryRow key={t.id} t={t} compact onPress={() => props.onEdit(t)} onLongPress={() => props.onMore(t)} />
                  ))}
                </View>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

// ---------- Calendar: a month grid; pick a day to see its entries ----------
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function CalendarView(props: {
  month: string; // YYYY-MM
  items: Txn[]; // entries of that month (already filtered)
  selected: string; // YYYY-MM-DD
  today: string;
  onSelect: (date: string) => void;
  onEdit: (t: Txn) => void;
  onMore: (t: Txn) => void;
  onDelete: (t: Txn) => void;
}) {
  const { month, selected, today } = props;
  const days = useMemo(() => groupByDay(props.items), [props.items]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const maxSpent = Math.max(1, ...days.map((d) => d.spentPaise));

  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const count = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null)];
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const day = byDate.get(selected);

  return (
    <View style={styles.calWrap}>
      <View style={styles.calCard}>
        <View style={styles.weekRow}>
          {WEEK.map((w, i) => (
            <Text key={i} style={[styles.weekDay, (i === 0 || i === 6) && { color: colors.expense }]}>{w}</Text>
          ))}
        </View>
        {weeks.map((wk, wi) => (
          <View key={wi} style={styles.weekRow}>
            {wk.map((date, di) => {
              if (!date) return <View key={di} style={styles.cell} />;
              const g = byDate.get(date);
              const on = date === selected;
              const isToday = date === today;
              const future = date > today;
              const heat = g && g.spentPaise > 0 ? 0.06 + 0.28 * (g.spentPaise / maxSpent) : 0;
              return (
                <Pressable
                  key={di}
                  onPress={() => props.onSelect(date)}
                  style={[
                    styles.cell,
                    styles.cellBox,
                    heat ? { backgroundColor: tint(colors.expense, heat) } : null,
                    isToday && styles.cellToday,
                    on && styles.cellOn,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${dayLabel(date, today)}${g ? `, ${g.items.length} entries` : ', no entries'}`}
                >
                  <Text style={[styles.cellNum, g && styles.cellNumBold, future && { color: colors.muted }, on && styles.onAccent]}>
                    {Number(date.slice(8, 10))}
                  </Text>
                  {g && g.spentPaise > 0 ? (
                    <Text style={[styles.cellAmt, on && styles.onAccent]} numberOfLines={1} adjustsFontSizeToFit>
                      {compactRupees(g.spentPaise)}
                    </Text>
                  ) : null}
                  {g && g.incomePaise > 0 ? <View style={[styles.incomeDot, on && { backgroundColor: '#ffffff' }]} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.legend}>
          <View style={[styles.legendSwatch, { backgroundColor: tint(colors.expense, 0.3) }]} />
          <Text style={styles.legendText}>Darker = more spent</Text>
          <View style={[styles.incomeDot, styles.legendDot]} />
          <Text style={styles.legendText}>Income that day</Text>
        </View>
      </View>

      <View style={styles.dayPanel}>
        <View style={styles.dayPanelHead}>
          <View style={styles.flex}>
            <Text style={styles.dayTitle}>{dayLabel(selected, today)}</Text>
            <Text style={styles.meta}>
              {day ? `${day.items.length} ${day.items.length === 1 ? 'entry' : 'entries'}` : 'No entries on this day'}
            </Text>
          </View>
          {day ? <Totals income={day.incomePaise} spent={day.spentPaise} /> : null}
        </View>
        {day ? (
          <View style={styles.dayList}>
            {day.items.map((t) => (
              <EntryRow key={t.id} t={t} onPress={() => props.onEdit(t)} onLongPress={() => props.onMore(t)} onDelete={() => props.onDelete(t)} />
            ))}
          </View>
        ) : (
          <View style={styles.emptyDay}>
            <Ionicons name="calendar-clear-outline" size={28} color={colors.muted} />
            <Text style={styles.meta}>Pick another day, or tap + to add an entry.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  onAccent: { color: '#ffffff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  rowCompact: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  left: { flex: 1, gap: 3 },
  cat: { fontSize: 15, fontWeight: '600', color: colors.text },
  catCompact: { fontSize: 14 },
  meta: { fontSize: 12, color: colors.muted },
  amt: { fontSize: 15, fontWeight: '700' },
  amtCompact: { fontSize: 14 },
  totals: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  pillText: { fontSize: 12, fontWeight: '700' },

  timeline: { gap: 4, marginHorizontal: -16 },
  swipeHint: { fontSize: 12, color: colors.muted, paddingHorizontal: 20 },
  timelineContent: { paddingHorizontal: 16, alignItems: 'flex-start' },
  axis: { flexDirection: 'row', alignItems: 'center', height: 24, marginHorizontal: -6 }, // reaches into the gaps so the line is unbroken
  axisLine: { flex: 1, height: 2, backgroundColor: tint(colors.accent, 0.3) },
  axisHidden: { backgroundColor: 'transparent' },
  axisDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accentFill, borderWidth: 2, borderColor: colors.bg },
  axisDotToday: { width: 18, height: 18, borderRadius: 9, borderWidth: 4, borderColor: tint(colors.accent, 0.3) },
  dayCard: { backgroundColor: colors.card, borderRadius: radius + 6, padding: 14, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  dayCardToday: { borderColor: colors.accent, borderWidth: 1.5 },
  dayCardHead: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  dateBadge: { width: 60, paddingVertical: 6, borderRadius: 14, alignItems: 'center', backgroundColor: tint(colors.accent, 0.1) },
  dateWeek: { fontSize: 11, fontWeight: '700', color: colors.accent, letterSpacing: 0.5 },
  dateNum: { fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 28 },
  dateMonth: { fontSize: 11, fontWeight: '600', color: colors.muted },
  dayTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  dayItems: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 4, gap: 2 },

  calWrap: { gap: 12 },
  calCard: { backgroundColor: colors.card, borderRadius: radius + 6, padding: 10, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  weekRow: { flexDirection: 'row', gap: 4 },
  weekDay: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.muted, paddingVertical: 4 },
  cell: { flex: 1, height: 56 },
  cellBox: { borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 2 },
  cellToday: { borderWidth: 2, borderColor: colors.accent },
  cellOn: { backgroundColor: colors.accentFill, borderWidth: 0 },
  cellNum: { fontSize: 15, color: colors.text },
  cellNumBold: { fontWeight: '800' },
  cellAmt: { fontSize: 10, fontWeight: '700', color: colors.expense },
  incomeDot: { position: 'absolute', top: 5, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.income },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6, paddingHorizontal: 4 },
  legendSwatch: { width: 14, height: 14, borderRadius: 4 },
  legendDot: { position: 'relative', top: 0, right: 0, marginLeft: 10 },
  legendText: { fontSize: 11, color: colors.muted },
  dayPanel: { gap: 8 },
  dayList: { gap: 8 },
  dayPanelHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  emptyDay: { alignItems: 'center', gap: 6, paddingVertical: 24, backgroundColor: colors.card, borderRadius: radius + 4 },
});
