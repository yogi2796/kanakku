import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ForecastDay } from '../forecast';
import { rupees, weekdayShort, monthShort } from '../format';
import { colors, tint } from '../theme';
import { tr } from '../i18n';

// Expected balance at the end of each day: one thin bar per day from a zero line, red below zero.
// Tap a bar to read its day and amount. `compact` drops the labels and taps for the Home card.
export default function BalanceChart({ days, today, height = 140, compact }: { days: ForecastDay[]; today: string; height?: number; compact?: boolean }) {
  const lowestIdx = days.reduce((lo, d, i) => (d.balancePaise < days[lo].balancePaise ? i : lo), 0);
  const [picked, setPicked] = useState<number | null>(null);
  if (days.length === 0) return null;

  const maxPos = Math.max(0, ...days.map((d) => d.balancePaise));
  const maxNeg = Math.max(0, ...days.map((d) => -d.balancePaise));
  const span = maxPos + maxNeg || 1;
  const posH = (height * maxPos) / span;
  const negH = height - posH;
  const sel = picked ?? lowestIdx;
  const label = (iso: string) => `${weekdayShort(iso)}, ${Number(iso.slice(8, 10))} ${monthShort(iso)}`;

  return (
    <View style={styles.wrap}>
      {!compact ? (
        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Text style={styles.readDate}>{picked === null ? tr('Lowest point') : label(days[sel].date)}</Text>
          <Text style={[styles.readAmt, days[sel].balancePaise < 0 && { color: colors.expense }]}>
            {rupees(days[sel].balancePaise)}
            {picked === null ? <Text style={styles.readDate}>{tr('  on {label}', { label: label(days[sel].date) })}</Text> : null}
          </Text>
        </View>
      ) : null}
      <View style={[styles.plot, { height }]}>
        {days.map((d, i) => {
          const neg = d.balancePaise < 0;
          const h = Math.max(2, (Math.abs(d.balancePaise) / span) * height);
          const isSel = !compact && i === sel;
          const color = neg ? colors.expense : d.date === today ? colors.accentFill : tint(colors.accent, compact ? 0.45 : 0.55);
          return (
            <Pressable
              key={d.date}
              style={styles.col}
              disabled={compact}
              onPress={() => setPicked(i === picked ? null : i)}
              accessibilityRole="button"
              accessibilityLabel={`${label(d.date)}: ${rupees(d.balancePaise)}`}
            >
              <View style={{ height: posH, justifyContent: 'flex-end' }}>
                {!neg ? <View style={[styles.bar, styles.barUp, { height: Math.min(h, posH), backgroundColor: color }, isSel && styles.barSel]} /> : null}
              </View>
              <View style={{ height: negH }}>
                {neg ? <View style={[styles.bar, styles.barDown, { height: Math.min(h, negH), backgroundColor: color }, isSel && styles.barSel]} /> : null}
              </View>
            </Pressable>
          );
        })}
        {/* zero line */}
        <View pointerEvents="none" style={[styles.zero, { top: posH }]} />
      </View>
      {!compact ? (
        <View style={styles.axis}>
          <Text style={styles.axisText}>{tr('Today')}</Text>
          {days.length > 6 ? <Text style={styles.axisText}>{label(days[Math.floor(days.length / 2)].date)}</Text> : null}
          <Text style={styles.axisText}>{label(days[days.length - 1].date)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  readout: { minHeight: 40 },
  readDate: { fontSize: 12, color: colors.muted, fontWeight: '500' },
  readAmt: { fontSize: 18, fontWeight: '800', color: colors.text },
  plot: { flexDirection: 'row', position: 'relative' },
  col: { flex: 1, marginHorizontal: 1 },
  bar: { width: '100%' },
  barUp: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barDown: { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  barSel: { backgroundColor: colors.text },
  zero: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.muted, opacity: 0.5 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontSize: 11, color: colors.muted },
});
