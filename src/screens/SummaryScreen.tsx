import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, NativeModules, PixelRatio, Pressable, ScrollView, Share, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { monthFacts, yearFacts } from '../db';
import { Recap, YearRecap, buildRecap, buildYearRecap, changeText, headline, previousMonth, recapText, yearChangeText, yearText } from '../summary';
import { rupees, todayIso } from '../format';
import { shareFile } from '../safety';
import BackHeader from '../components/BackHeader';
import { MonthSwitcher } from '../components/Display';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

// Fixed colours so the shared picture looks the same whatever theme the app is in.
const YEAR = { bg: '#4a2a9c', deep: '#331b78' };
const CARD = { bg: '#2f45d8', deep: '#2333b0', ink: '#ffffff', soft: 'rgba(255,255,255,0.78)', faint: 'rgba(255,255,255,0.16)', gold: '#ffc457', good: '#7ff0b8', bad: '#ffb4b4' };
const SHARE_PX = 1080;

// True only when the installed app was built with the picture module. Checked before the
// library is loaded, so an older build never touches it and shares text instead.
function canCapture(): boolean {
  return !!(TurboModuleRegistry.get('RNViewShot') ?? NativeModules.RNViewShot);
}

export default function SummaryScreen(props: { initialMonth: string; home: string; onBack: () => void; initialMode?: 'month' | 'year'; initialYear?: string }) {
  const { initialMonth, home, onBack } = props;
  const [mode, setMode] = useState<'month' | 'year'>(props.initialMode ?? 'month');
  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(props.initialYear ?? initialMonth.slice(0, 4));
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<React.ComponentRef<typeof View>>(null);
  const monthRecap = useMemo(() => buildRecap(monthFacts(month), monthFacts(previousMonth(month)), todayIso()), [month]);
  const yearRecap = useMemo(() => buildYearRecap(yearFacts(year), yearFacts(String(Number(year) - 1)), todayIso()), [year]);
  const recap = mode === 'month' ? monthRecap : yearRecap;
  const text = () => (mode === 'month' ? recapText(monthRecap) : yearText(yearRecap));
  const lastYear = todayIso().slice(0, 4);

  const shareImage = async () => {
    setBusy(true);
    try {
      if (!canCapture()) {
        await Share.share({ message: text() });
        return;
      }
      const size = SHARE_PX / PixelRatio.get();
      // Loaded only here: an app build made before this module was added has no native side for it.
      const { captureRef } = await import('react-native-view-shot');
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: size });
      if (!(await shareFile(uri, 'image/png', `${recap.title} summary`))) await Share.share({ message: text() });
    } catch {
      // Older builds without the picture module, or a capture failure: share the words instead.
      await Share.share({ message: text() });
    } finally {
      setBusy(false);
    }
  };

  const shareText = () => void Share.share({ message: text() });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title={mode === 'month' ? tr('Monthly summary') : tr('Year in review')} onBack={onBack} />
      <View style={styles.modes}>
        {(['month', 'year'] as const).map((m) => (
          <Pressable key={m} style={[styles.modeBtn, mode === m && styles.modeOn]} onPress={() => setMode(m)} accessibilityRole="button" accessibilityState={{ selected: mode === m }}>
            <Text style={[styles.modeText, mode === m && styles.modeTextOn]}>{m === 'month' ? tr('Month') : tr('Year')}</Text>
          </Pressable>
        ))}
      </View>
      {mode === 'month' ? (
        /* `home` is the newest month that can be picked: the last complete month or the current one */
        <MonthSwitcher month={month} home={home} onChange={(m) => (m <= home ? setMonth(m) : null)} />
      ) : (
        <View style={styles.yearRow}>
          <Pressable onPress={() => setYear(String(Number(year) - 1))} hitSlop={8} style={styles.arrowBtn} accessibilityLabel={tr('Previous year')}>
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.yearTitle}>{year}</Text>
          <Pressable onPress={() => (year < lastYear ? setYear(String(Number(year) + 1)) : null)} hitSlop={8} style={[styles.arrowBtn, year >= lastYear && styles.arrowOff]} disabled={year >= lastYear} accessibilityLabel={tr('Next year')}>
            <Ionicons name="chevron-forward" size={20} color={colors.text} />
          </Pressable>
        </View>
      )}

      <View ref={cardRef} collapsable={false} style={[styles.card, mode === 'year' && { backgroundColor: YEAR.bg }]}>
        {mode === 'month' ? <SummaryCard r={monthRecap} /> : <YearCard r={yearRecap} />}
      </View>

      <View style={styles.actions}>
        <Pressable style={[styles.btn, styles.btnMain]} onPress={() => void shareImage()} disabled={busy || recap.empty} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#ffffff" /> : <Ionicons name="image-outline" size={18} color="#ffffff" />}
          <Text style={styles.btnMainText}>{tr('Share picture')}</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnGhost]} onPress={shareText} disabled={recap.empty} accessibilityRole="button">
          <Ionicons name="text-outline" size={18} color={colors.accent} />
          <Text style={styles.btnGhostText}>{tr('Share as text')}</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>{tr('Only what is on the card is shared: totals, top categories and a few numbers. No entries, notes or account names.')}</Text>
    </ScrollView>
  );
}

function SummaryCard({ r }: { r: Recap }) {
  const change = changeText(r);
  const good = r.savedPaise >= 0;
  const maxCat = Math.max(1, ...r.top.map((c) => c.paise));
  return (
    <View style={styles.cardInner}>
      <View style={styles.cardHead}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} accessibilityLabel={tr('Kanakku logo')} />
        <View style={styles.flex}>
          <Text style={styles.brand}>{tr('Kanakku')}</Text>
          <Text style={styles.cardMonth}>{r.title}{r.partial ? tr(' · so far') : ''}</Text>
        </View>
      </View>

      {r.empty ? (
        <Text style={styles.emptyText}>{tr('No entries in {title}.', { title: r.title })}</Text>
      ) : (
        <>
          <Text style={styles.headline} numberOfLines={2} adjustsFontSizeToFit>{headline(r)}</Text>
          {r.ratePct !== null ? (
            <View style={styles.rateRow}>
              <View style={styles.rateTrack}>
                <View style={[styles.rateFill, { width: `${Math.max(0, Math.min(100, r.ratePct))}%`, backgroundColor: good ? CARD.good : CARD.bad }]} />
              </View>
              <Text style={styles.rateText}>{good ? tr('{ratePct}% of income kept', { ratePct: r.ratePct }) : tr('Overspent')}</Text>
            </View>
          ) : null}

          <View style={styles.pair}>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>{tr('Income')}</Text>
              <Text style={styles.pairValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.incomePaise)}</Text>
            </View>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>{tr('Spent')}</Text>
              <Text style={styles.pairValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.expensePaise)}</Text>
            </View>
          </View>

          {change ? (
            <View style={styles.changePill}>
              <Ionicons name={r.vsPrevPct !== null && r.vsPrevPct <= 0 ? 'trending-down' : 'trending-up'} size={14} color={CARD.ink} />
              <Text style={styles.changeText}>{change}</Text>
            </View>
          ) : null}

          {r.top.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{tr('Top spending')}</Text>
              {r.top.map((c, i) => (
                <View key={c.name} style={styles.catRow}>
                  <Text style={styles.catRank}>{i + 1}</Text>
                  <View style={styles.flex}>
                    <View style={styles.catTop}>
                      <Text style={styles.catName} numberOfLines={1}>{c.name}</Text>
                      <Text style={styles.catAmt}>{rupees(c.paise)} · {c.pct}%</Text>
                    </View>
                    <View style={styles.catTrack}>
                      <View style={[styles.catFill, { width: `${Math.round((c.paise / maxCat) * 100)}%` }]} />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.facts}>
            <Fact icon="sunny-outline" value={String(r.noSpendDays)} label={tr('no-spend days')} />
            <Fact icon="calendar-outline" value={rupees(r.avgDailyPaise)} label={tr('a day on average')} />
            {r.emiPaidPaise > 0 ? <Fact icon="trending-down-outline" value={rupees(r.emiPaidPaise)} label={tr('paid to debts')} /> : <Fact icon="list-outline" value={String(r.entryCount)} label="entries" />}
          </View>
        </>
      )}
      <Text style={styles.footer}>{tr('Made with Kanakku')}</Text>
    </View>
  );
}

function YearCard({ r }: { r: YearRecap }) {
  const change = yearChangeText(r);
  const good = r.savedPaise >= 0;
  const maxCat = Math.max(1, ...r.top.map((c) => c.paise));
  const maxMonth = Math.max(1, ...r.months.map((m) => m.expensePaise));
  return (
    <View style={[styles.cardInner, { backgroundColor: YEAR.bg }]}>
      <View style={styles.cardHead}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} accessibilityLabel={tr('Kanakku logo')} />
        <View style={styles.flex}>
          <Text style={styles.brand}>{tr('Kanakku · year in review')}</Text>
          <Text style={styles.cardMonth}>{r.title}{r.sinceMonth ? tr(' · since {sinceMonth}', { sinceMonth: r.sinceMonth }) : ''}{r.partial ? tr(' · so far') : ''}</Text>
        </View>
      </View>

      {r.empty ? (
        <Text style={styles.emptyText}>{tr('No entries in {title}.', { title: r.title })}</Text>
      ) : (
        <>
          <Text style={styles.headline} numberOfLines={2} adjustsFontSizeToFit>{headline(r)}</Text>
          {r.ratePct !== null ? (
            <View style={styles.rateRow}>
              <View style={styles.rateTrack}>
                <View style={[styles.rateFill, { width: `${Math.max(0, Math.min(100, r.ratePct))}%`, backgroundColor: good ? CARD.good : CARD.bad }]} />
              </View>
              <Text style={styles.rateText}>{good ? tr('{ratePct}% of income kept', { ratePct: r.ratePct }) : tr('Overspent')}</Text>
            </View>
          ) : null}

          <View style={styles.pair}>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>{tr('Income')}</Text>
              <Text style={styles.pairValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.incomePaise)}</Text>
            </View>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>{tr('Spent')}</Text>
              <Text style={styles.pairValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.expensePaise)}</Text>
            </View>
          </View>

          {change ? (
            <View style={[styles.changePill, { backgroundColor: YEAR.deep }]}>
              <Ionicons name={r.vsPrevPct !== null && r.vsPrevPct <= 0 ? 'trending-down' : 'trending-up'} size={14} color={CARD.ink} />
              <Text style={styles.changeText}>{change}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{tr('Spending month by month')}</Text>
            <View style={styles.bars}>
              {r.months.map((m) => {
                const top = r.costliestMonth?.label === m.label;
                return (
                  <View key={m.month} style={styles.barCol}>
                    <View style={styles.barSlot}>
                      <View style={[styles.bar, { height: `${Math.max(3, Math.round((m.expensePaise / maxMonth) * 100))}%`, backgroundColor: top ? CARD.gold : CARD.ink }]} />
                    </View>
                    <Text style={styles.barLabel}>{m.label.slice(0, 1)}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {r.top.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{tr('Top spending')}</Text>
              {r.top.map((c, i) => (
                <View key={c.name} style={styles.catRow}>
                  <Text style={[styles.catRank, { color: YEAR.deep }]}>{i + 1}</Text>
                  <View style={styles.flex}>
                    <View style={styles.catTop}>
                      <Text style={styles.catName} numberOfLines={1}>{c.name}</Text>
                      <Text style={styles.catAmt}>{rupees(c.paise)} · {c.pct}%</Text>
                    </View>
                    <View style={styles.catTrack}>
                      <View style={[styles.catFill, { width: `${Math.round((c.paise / maxCat) * 100)}%` }]} />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.facts}>
            {r.bestMonth ? <Fact icon="trophy-outline" value={r.bestMonth.label} label={tr('best month, kept {savedPaise}', { savedPaise: rupees(r.bestMonth.savedPaise) })} /> : null}
            <Fact icon="calendar-outline" value={rupees(r.avgMonthlyPaise)} label={tr('spent a month')} />
            <Fact icon="sunny-outline" value={String(r.noSpendDays)} label={tr('no-spend days')} />
          </View>
          {r.emiPaidPaise > 0 || r.goalSavedPaise > 0 ? (
            <View style={styles.facts}>
              {r.emiPaidPaise > 0 ? <Fact icon="trending-down-outline" value={rupees(r.emiPaidPaise)} label={tr('paid to debts')} /> : null}
              {r.goalSavedPaise > 0 ? <Fact icon="flag-outline" value={rupees(r.goalSavedPaise)} label={tr('into savings goals')} /> : null}
            </View>
          ) : null}
        </>
      )}
      <Text style={styles.footer}>{tr('Made with Kanakku')}</Text>
    </View>
  );
}

function Fact({ icon, value, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; value: string; label: string }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={16} color={CARD.gold} />
      <Text style={styles.factValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.factLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  flex: { flex: 1 },
  card: { borderRadius: 26, overflow: 'hidden', backgroundColor: CARD.bg },
  cardInner: { padding: 22, gap: 14, backgroundColor: CARD.bg },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 12 },
  brand: { color: CARD.soft, fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  cardMonth: { color: CARD.ink, fontSize: 20, fontWeight: '800' },
  headline: { color: CARD.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.5, lineHeight: 36 },
  emptyText: { color: CARD.soft, fontSize: 16, paddingVertical: 30, textAlign: 'center' },
  rateRow: { gap: 6 },
  rateTrack: { height: 8, borderRadius: 4, backgroundColor: CARD.faint, overflow: 'hidden' },
  rateFill: { height: 8, borderRadius: 4 },
  rateText: { color: CARD.soft, fontSize: 13, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: 10 },
  pairBox: { flex: 1, backgroundColor: CARD.faint, borderRadius: 16, padding: 12, gap: 2 },
  pairLabel: { color: CARD.soft, fontSize: 12 },
  pairValue: { color: CARD.ink, fontSize: 18, fontWeight: '800' },
  changePill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: CARD.deep, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  changeText: { color: CARD.ink, fontSize: 13, fontWeight: '700' },
  section: { gap: 10 },
  sectionTitle: { color: CARD.soft, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  catRank: { width: 22, height: 22, borderRadius: 11, backgroundColor: CARD.gold, color: CARD.deep, fontWeight: '800', fontSize: 12, textAlign: 'center', lineHeight: 22 },
  catTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  catName: { color: CARD.ink, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  catAmt: { color: CARD.soft, fontSize: 13, fontWeight: '600' },
  catTrack: { height: 6, borderRadius: 3, backgroundColor: CARD.faint, marginTop: 5, overflow: 'hidden' },
  catFill: { height: 6, borderRadius: 3, backgroundColor: CARD.ink },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, backgroundColor: CARD.faint, borderRadius: 14, padding: 10, gap: 3 },
  factValue: { color: CARD.ink, fontSize: 16, fontWeight: '800' },
  factLabel: { color: CARD.soft, fontSize: 11 },
  footer: { color: CARD.soft, fontSize: 11, textAlign: 'center', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10 },
  modes: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius, padding: 4 },
  modeBtn: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: radius - 4 },
  modeOn: { backgroundColor: colors.card },
  modeText: { color: colors.muted, fontWeight: '600' },
  modeTextOn: { color: colors.text },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yearTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  arrowBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  arrowOff: { opacity: 0.35 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 92 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barSlot: { height: 72, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { color: CARD.soft, fontSize: 10, fontWeight: '600' },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: radius + 4 },
  btnMain: { backgroundColor: colors.accentFill },
  btnMainText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  btnGhost: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  btnGhostText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, lineHeight: 18 },
});
