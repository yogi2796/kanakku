import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProgressBar from './ProgressBar';
import { monthLabel, rupees } from '../format';
import { colorFor, colors, radius, tint } from '../theme';
import { tr } from '../i18n';

// Display pieces shared by the tab screens, so they look like one app.

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Round arrow buttons around the month name. Tapping the name returns to `home` (usually this month).
export function MonthSwitcher(props: { month: string; home: string; onChange: (m: string) => void; label?: string; hint?: string }) {
  const isHome = props.month === props.home && !props.hint;
  return (
    <View style={styles.monthRow}>
      <Pressable onPress={() => props.onChange(shiftMonth(props.month, -1))} hitSlop={8} style={styles.arrowBtn} accessibilityLabel={tr('Previous month')}>
        <Ionicons name="chevron-back" size={20} color={colors.text} />
      </Pressable>
      <Pressable style={styles.monthCenter} onPress={() => props.onChange(props.home)} accessibilityLabel={tr('Go to this month')}>
        <Text style={styles.monthTitle} numberOfLines={1}>{props.label ?? monthLabel(props.month)}</Text>
        <Text style={[styles.monthHint, !isHome && { color: colors.accent }]}>{props.hint ?? (isHome ? tr('This month') : tr('Tap to go to this month'))}</Text>
      </Pressable>
      <Pressable onPress={() => props.onChange(shiftMonth(props.month, 1))} hitSlop={8} style={styles.arrowBtn} accessibilityLabel={tr('Next month')}>
        <Ionicons name="chevron-forward" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

// A small rounded square (or circle) holding an icon on a light wash of its colour.
export function IconBubble({ name, color, size = 34, round }: { name: IconName; color: string; size?: number; round?: boolean }) {
  return (
    <View style={[styles.bubble, { width: size, height: size, borderRadius: round ? size / 2 : size * 0.3, backgroundColor: tint(color) }]}>
      <Ionicons name={name} size={Math.round(size * 0.5)} color={color} />
    </View>
  );
}

// First letter of a name on its own colour; used for categories and debts.
export function LetterBubble({ name, size = 38 }: { name: string; size?: number }) {
  const color = colorFor(name);
  return (
    <View style={[styles.bubble, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: tint(color, 0.14) }]}>
      <Text style={[styles.letter, { color, fontSize: size * 0.42 }]}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function SectionHeader({ icon, color, title, right }: { icon: IconName; color: string; title: string; right?: string }) {
  return (
    <View style={styles.sectionHead}>
      <IconBubble name={icon} color={color} size={30} />
      <Text style={styles.sectionTitle}>{title}</Text>
      {right ? <Text style={styles.sectionRight}>{right}</Text> : null}
    </View>
  );
}

// Card with the shared look. `accent` adds a coloured left edge for alerts.
export function Panel(props: { children: React.ReactNode; accent?: string; style?: object }) {
  return <View style={[styles.panel, props.accent ? { borderLeftWidth: 4, borderLeftColor: props.accent } : null, props.style]}>{props.children}</View>;
}

// Category rows: letter badge, name, amount, a bar sized against the biggest, and the share of the total.
export function CategoryBreakdown({ items, onPress }: { items: { name: string; paise: number }[]; onPress?: (index: number) => void }) {
  const total = items.reduce((s, c) => s + c.paise, 0);
  const biggest = items.length ? items[0].paise : 1;
  return (
    <>
      {items.map((c, i) => {
        const color = colorFor(c.name);
        const pct = total > 0 ? Math.round((c.paise / total) * 100) : 0;
        return (
          <Pressable key={c.name} style={styles.catRow} onPress={onPress ? () => onPress(i) : undefined} disabled={!onPress}>
            <LetterBubble name={c.name} />
            <View style={styles.catBody}>
              <View style={styles.spread}>
                <Text style={styles.rowName} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.rowAmt}>{rupees(c.paise)}</Text>
              </View>
              <View style={styles.spread}>
                <View style={styles.flex}>
                  <ProgressBar pct={Math.max(4, (c.paise / biggest) * 100)} color={color} height={6} />
                </View>
                <Text style={styles.pct}>{pct}%</Text>
              </View>
            </View>
            {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
          </Pressable>
        );
      })}
    </>
  );
}

// Full-width outlined button with a plus, for "Add a debt" and similar.
export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.addBtn} onPress={onPress} accessibilityRole="button">
      <Ionicons name="add-circle" size={20} color={colors.accent} />
      <Text style={styles.addText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
    </Pressable>
  );
}

export const shared = StyleSheet.create({
  // Big coloured summary card at the top of a tab.
  hero: {
    backgroundColor: colors.accentFill,
    borderRadius: 22,
    padding: 20,
    gap: 10,
    elevation: 4,
    shadowColor: colors.accentFill,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  heroLabel: { fontSize: 14, color: 'rgba(255,255,255,0.85)', fontWeight: '500' },
  heroAmount: { fontSize: 38, fontWeight: '800', color: '#ffffff', letterSpacing: -0.5 },
  heroCaption: { fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  heroTrack: { backgroundColor: 'rgba(255,255,255,0.25)' },
  statRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, padding: 12 },
  statIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  statLabel: { fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  statValue: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
  rowName: { color: colors.text, fontSize: 15, flexShrink: 1 },
  rowSub: { color: colors.muted, fontSize: 12, fontWeight: '400' },
  rowAmt: { color: colors.text, fontSize: 15, fontWeight: '700' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrowBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  monthCenter: { flex: 1, alignItems: 'center' },
  monthTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  monthHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
  bubble: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontWeight: '800' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  sectionTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  sectionRight: { fontSize: 14, fontWeight: '700', color: colors.muted },
  panel: {
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    padding: 16,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  catBody: { flex: 1, gap: 6 },
  spread: shared.spread,
  rowName: shared.rowName,
  rowAmt: shared.rowAmt,
  pct: { width: 38, textAlign: 'right', fontSize: 12, color: colors.muted, fontWeight: '600' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    borderRadius: radius + 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tint(colors.accent, 0.5),
    backgroundColor: tint(colors.accent, 0.06),
  },
  addText: { color: colors.accent, fontWeight: '700', fontSize: 15, flexShrink: 1 },
});
