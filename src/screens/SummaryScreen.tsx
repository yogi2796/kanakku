import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, NativeModules, PixelRatio, Pressable, ScrollView, Share, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { monthFacts } from '../db';
import { Recap, buildRecap, changeText, headline, previousMonth, recapText } from '../summary';
import { rupees, todayIso } from '../format';
import { shareFile } from '../safety';
import BackHeader from '../components/BackHeader';
import { MonthSwitcher } from '../components/Display';
import { colors, radius } from '../theme';

// Fixed colours so the shared picture looks the same whatever theme the app is in.
const CARD = { bg: '#2f45d8', deep: '#2333b0', ink: '#ffffff', soft: 'rgba(255,255,255,0.78)', faint: 'rgba(255,255,255,0.16)', gold: '#ffc457', good: '#7ff0b8', bad: '#ffb4b4' };
const SHARE_PX = 1080;

// True only when the installed app was built with the picture module. Checked before the
// library is loaded, so an older build never touches it and shares text instead.
function canCapture(): boolean {
  return !!(TurboModuleRegistry.get('RNViewShot') ?? NativeModules.RNViewShot);
}

export default function SummaryScreen({ initialMonth, home, onBack }: { initialMonth: string; home: string; onBack: () => void }) {
  const [month, setMonth] = useState(initialMonth);
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<React.ComponentRef<typeof View>>(null);
  const recap = useMemo(() => buildRecap(monthFacts(month), monthFacts(previousMonth(month)), todayIso()), [month]);

  const shareImage = async () => {
    setBusy(true);
    try {
      if (!canCapture()) {
        await Share.share({ message: recapText(recap) });
        return;
      }
      const size = SHARE_PX / PixelRatio.get();
      // Loaded only here: an app build made before this module was added has no native side for it.
      const { captureRef } = await import('react-native-view-shot');
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: size });
      if (!(await shareFile(uri, 'image/png', `${recap.title} summary`))) await Share.share({ message: recapText(recap) });
    } catch {
      // Older builds without the picture module, or a capture failure: share the words instead.
      await Share.share({ message: recapText(recap) });
    } finally {
      setBusy(false);
    }
  };

  const shareText = () => void Share.share({ message: recapText(recap) });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title="Monthly summary" onBack={onBack} />
      {/* `home` is the newest month that can be picked: the last complete month or the current one */}
      <MonthSwitcher month={month} home={home} onChange={(m) => (m <= home ? setMonth(m) : null)} />

      <View ref={cardRef} collapsable={false} style={styles.card}>
        <SummaryCard r={recap} />
      </View>

      <View style={styles.actions}>
        <Pressable style={[styles.btn, styles.btnMain]} onPress={() => void shareImage()} disabled={busy || recap.empty} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#ffffff" /> : <Ionicons name="image-outline" size={18} color="#ffffff" />}
          <Text style={styles.btnMainText}>Share picture</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnGhost]} onPress={shareText} disabled={recap.empty} accessibilityRole="button">
          <Ionicons name="text-outline" size={18} color={colors.accent} />
          <Text style={styles.btnGhostText}>Share as text</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>Only what is on the card is shared: totals, top categories and a few numbers. No entries, notes or account names.</Text>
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
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} accessibilityLabel="Kanakku logo" />
        <View style={styles.flex}>
          <Text style={styles.brand}>Kanakku</Text>
          <Text style={styles.cardMonth}>{r.title}{r.partial ? ' · so far' : ''}</Text>
        </View>
      </View>

      {r.empty ? (
        <Text style={styles.emptyText}>No entries in {r.title}.</Text>
      ) : (
        <>
          <Text style={styles.headline} numberOfLines={2} adjustsFontSizeToFit>{headline(r)}</Text>
          {r.ratePct !== null ? (
            <View style={styles.rateRow}>
              <View style={styles.rateTrack}>
                <View style={[styles.rateFill, { width: `${Math.max(0, Math.min(100, r.ratePct))}%`, backgroundColor: good ? CARD.good : CARD.bad }]} />
              </View>
              <Text style={styles.rateText}>{good ? `${r.ratePct}% of income kept` : 'Overspent'}</Text>
            </View>
          ) : null}

          <View style={styles.pair}>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>Income</Text>
              <Text style={styles.pairValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(r.incomePaise)}</Text>
            </View>
            <View style={styles.pairBox}>
              <Text style={styles.pairLabel}>Spent</Text>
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
              <Text style={styles.sectionTitle}>Top spending</Text>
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
            <Fact icon="sunny-outline" value={String(r.noSpendDays)} label="no-spend days" />
            <Fact icon="calendar-outline" value={rupees(r.avgDailyPaise)} label="a day on average" />
            {r.emiPaidPaise > 0 ? <Fact icon="trending-down-outline" value={rupees(r.emiPaidPaise)} label="paid to debts" /> : <Fact icon="list-outline" value={String(r.entryCount)} label="entries" />}
          </View>
        </>
      )}
      <Text style={styles.footer}>Made with Kanakku</Text>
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
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: radius + 4 },
  btnMain: { backgroundColor: colors.accentFill },
  btnMainText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  btnGhost: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  btnGhostText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, lineHeight: 18 },
});
