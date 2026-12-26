import React, { useState } from 'react';
import { Alert, Appearance, DevSettings, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import Shell from '../components/Shell';
import { Button } from '../components/ui';
import { setSetting } from '../db';
import {
  ACCENTS,
  AccentId,
  THEME_ACCENT_KEY,
  THEME_MODE_KEY,
  ThemeMode,
  accentId as currentAccent,
  colors,
  darkColors,
  lightColors,
  radius,
  themeMode as currentMode,
} from '../theme';
import { LANG_KEY, Lang, currentLang, tr } from '../i18n';

const MODES: { k: ThemeMode; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { k: 'system', label: tr('Follow phone'), icon: 'phone-portrait-outline' },
  { k: 'light', label: tr('Light'), icon: 'sunny-outline' },
  { k: 'dark', label: tr('Dark'), icon: 'moon-outline' },
];

// Every screen builds its styles once when the app starts, so new colours need a quick restart.
// Tell Android about the new light or dark choice before restarting, and wait until it has
// switched. Android applies it a moment later, and keeps a forced choice across the restart, so
// restarting at once would read the old setting (going from Dark back to Follow phone stayed dark).
function switchScheme(mode: ThemeMode): Promise<void> {
  const want = mode === 'system' ? 'auto' : mode;
  if (want !== 'auto' && Appearance.getColorScheme() === want) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      sub.remove();
      resolve();
    };
    const sub = Appearance.addChangeListener(finish);
    // No change comes when the phone already shows the right mode.
    setTimeout(finish, 800);
    try {
      Appearance.setColorScheme(want);
    } catch {
      finish();
    }
  });
}

async function restartApp(mode: ThemeMode): Promise<void> {
  try {
    await switchScheme(mode);
    if (__DEV__) DevSettings.reload();
    else await Updates.reloadAsync();
  } catch {
    Alert.alert(tr('Saved'), tr('Close Kanakku and open it again to see the new colours.'));
  }
}

export default function AppearanceScreen({ onBack }: { onBack: () => void }) {
  const [accent, setAccent] = useState<AccentId>(currentAccent);
  const [mode, setMode] = useState<ThemeMode>(currentMode);
  const [lang, setLang] = useState<Lang>(currentLang);

  const previewDark = mode === 'system' ? Appearance.getColorScheme() === 'dark' : mode === 'dark';
  const base = previewDark ? darkColors : lightColors;
  const pick = ACCENTS.find((a) => a.id === accent)!;
  const pv = { ...base, accent: (previewDark ? pick.dark : pick.light).accent, fill: (previewDark ? pick.dark : pick.light).fill };
  const changed = accent !== currentAccent || mode !== currentMode || lang !== currentLang();

  const apply = () => {
    setSetting(THEME_ACCENT_KEY, accent);
    setSetting(THEME_MODE_KEY, mode);
    setSetting(LANG_KEY, lang);
    void restartApp(mode);
  };

  const reset = () => {
    setAccent('blue');
    setMode('system');
  };

  return (
    <Shell title={tr('Appearance')} onBack={onBack}>
      <Text style={styles.label}>{tr('Language')} · மொழி</Text>
      <View style={styles.segment}>
        {(['en', 'ta'] as Lang[]).map((l) => {
          const on = lang === l;
          return (
            <Pressable key={l} style={[styles.segBtn, on && styles.segOn]} onPress={() => setLang(l)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Text style={[styles.segText, on && { color: colors.text }]}>{l === 'en' ? 'English' : 'தமிழ்'}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>{tr('Preview')}</Text>
      <View style={[styles.preview, { backgroundColor: base.bg, borderColor: base.line }]}>
        <View style={[styles.pvHero, { backgroundColor: pv.fill }]}>
          <Text style={styles.pvHeroLabel}>{tr('Left this month')}</Text>
          <Text style={styles.pvHeroAmount}>₹24,350</Text>
          <View style={styles.pvTrack}><View style={styles.pvFill} /></View>
        </View>
        <View style={[styles.pvCard, { backgroundColor: base.card, borderColor: base.line }]}>
          <View style={[styles.pvIcon, { backgroundColor: pv.accent + '22' }]}>
            <Ionicons name="pie-chart-outline" size={16} color={pv.accent} />
          </View>
          <Text style={[styles.pvTitle, { color: base.text }]}>{tr('Spending by category')}</Text>
          <Text style={[styles.pvLink, { color: pv.accent }]}>{tr('See all')}</Text>
        </View>
        <View style={styles.pvRow}>
          <View style={[styles.pvChip, { backgroundColor: pv.fill }]}><Text style={styles.pvChipText}>{tr('This month')}</Text></View>
          <View style={[styles.pvChip, { backgroundColor: base.card, borderColor: base.line, borderWidth: 1 }]}><Text style={[styles.pvChipText, { color: base.text }]}>{tr('Last month')}</Text></View>
          <View style={styles.flex} />
          <View style={[styles.pvFab, { backgroundColor: pv.fill }]}><Ionicons name="add" size={22} color="#ffffff" /></View>
        </View>
      </View>

      <Text style={styles.label}>{tr('Main colour')}</Text>
      <View style={styles.swatches}>
        {ACCENTS.map((a) => {
          const on = a.id === accent;
          const c = (previewDark ? a.dark : a.light).fill;
          return (
            <Pressable
              key={a.id}
              style={styles.swatchCell}
              onPress={() => setAccent(a.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tr(a.name)}
            >
              <View style={[styles.swatchRing, on && { borderColor: c }]}>
                <View style={[styles.swatch, { backgroundColor: c }]}>
                  {on ? <Ionicons name="checkmark" size={22} color="#ffffff" /> : null}
                </View>
              </View>
              <Text style={[styles.swatchName, on && { color: colors.text, fontWeight: '700' }]}>{tr(a.name)}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>{tr('Light or dark')}</Text>
      <View style={styles.segment}>
        {MODES.map(({ k, label, icon }) => {
          const on = mode === k;
          return (
            <Pressable key={k} style={[styles.segBtn, on && styles.segOn]} onPress={() => setMode(k)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Ionicons name={icon} size={18} color={on ? colors.accent : colors.muted} />
              <Text style={[styles.segText, on && { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Button title={changed ? tr('Apply and restart') : tr('No changes yet')} onPress={apply} disabled={!changed} />
      <Button title={tr('Back to default (Blue, follow phone)')} variant="secondary" onPress={reset} disabled={accent === 'blue' && mode === 'system'} />
      <Text style={styles.meta}>{tr('The app restarts for a moment to use the new language or colours. Your entries and settings are not touched. Income stays green and spending stays red so amounts are easy to read.')}</Text>
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  label: { marginTop: 10, fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  preview: { borderRadius: radius + 6, padding: 14, gap: 10, borderWidth: 1 },
  pvHero: { borderRadius: 16, padding: 16, gap: 6 },
  pvHeroLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 12 },
  pvHeroAmount: { color: '#ffffff', fontSize: 26, fontWeight: '800' },
  pvTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  pvFill: { width: '62%', height: 5, backgroundColor: '#ffffff' },
  pvCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, borderWidth: StyleSheet.hairlineWidth },
  pvIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  pvTitle: { flex: 1, fontSize: 14, fontWeight: '700' },
  pvLink: { fontSize: 13, fontWeight: '700' },
  pvRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pvChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  pvChipText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  pvFab: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  swatchCell: { width: '25%', alignItems: 'center', gap: 6 },
  swatchRing: { padding: 3, borderRadius: 32, borderWidth: 2.5, borderColor: 'transparent' },
  swatch: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  swatchName: { fontSize: 12, color: colors.muted },
  segment: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: 14, padding: 3 },
  segBtn: { flex: 1, minHeight: 56, borderRadius: 11, alignItems: 'center', justifyContent: 'center', gap: 3 },
  segOn: { backgroundColor: colors.card, elevation: 1 },
  segText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 4 },
});
