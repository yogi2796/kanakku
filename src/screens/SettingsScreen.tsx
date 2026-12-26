import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { colors, radius, tint } from '../theme';
import AccountsScreen from './AccountsScreen';
import BackupScreen from './BackupScreen';
import AboutScreen from './AboutScreen';
import AppearanceScreen from './AppearanceScreen';
import ExportScreen from './ExportScreen';
import ImportScreen from './ImportScreen';
import BudgetsScreen from './BudgetsScreen';
import BillsScreen from './BillsScreen';
import CategoriesScreen from './CategoriesScreen';
import GoalsScreen from './GoalsScreen';
import RecurringScreen from './RecurringScreen';
import RemindersScreen from './RemindersScreen';
import SecurityScreen from './SecurityScreen';
import PrivacyScreen from './PrivacyScreen';
import { tr } from '../i18n';
import { canLoadSampleData, hasSampleData, loadSampleData, removeSampleData } from '../sampleData';
import { showToast } from '../toast';

type View_ = 'bills' | 'categories' | 'accounts' | 'recurring' | 'budgets' | 'goals' | 'reminders' | 'backup' | 'export' | 'import' | 'security' | 'privacy' | 'about' | 'appearance';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const GROUPS: { title: string; items: { view: View_; title: string; detail: string; icon: IconName; color: string }[] }[] = [
  {
    title: tr('Money'),
    items: [
      { view: 'bills', title: tr('Bills and subscriptions'), detail: tr('Due dates, reminders and what they cost a year'), icon: 'receipt', color: '#ef4444' },
      { view: 'budgets', title: tr('Budgets'), detail: tr('Monthly limit for each category'), icon: 'speedometer', color: '#14b8a6' },
      { view: 'goals', title: tr('Savings goals'), detail: tr('Save by a month, with a monthly plan'), icon: 'flag', color: '#f59e0b' },
      { view: 'recurring', title: tr('Recurring items'), detail: tr('Rent, salary and EMIs added automatically'), icon: 'repeat', color: '#8b5cf6' },
      { view: 'accounts', title: tr('Account balances'), detail: tr('Balance per account and transfers between them'), icon: 'wallet', color: '#3b6cf6' },
    ],
  },
  {
    title: tr('Set up'),
    items: [{ view: 'categories', title: tr('Categories and accounts'), detail: tr('Add, rename or delete'), icon: 'pricetags', color: '#ec4899' }],
  },
  {
    title: tr('App'),
    items: [
      { view: 'appearance', title: tr('Appearance'), detail: tr('Language (English, தமிழ்), main colour, light or dark'), icon: 'color-palette', color: '#a855f7' },
      { view: 'reminders', title: tr('Reminders'), detail: tr('Daily, bill, debt and backup notifications'), icon: 'notifications', color: '#f97316' },
      { view: 'backup', title: tr('Backup and restore'), detail: tr('Save your data outside the phone'), icon: 'cloud-upload', color: '#0ea5e9' },
      { view: 'import', title: tr('Import bank statement'), detail: tr('Bring in entries from a CSV file from net banking'), icon: 'download', color: '#0d9488' },
      { view: 'export', title: tr('Export to Excel (CSV)'), detail: tr('Entries and debts as a spreadsheet file'), icon: 'document-text', color: '#16a34a' },
      { view: 'security', title: tr('PIN lock'), detail: tr('PIN and fingerprint unlock'), icon: 'lock-closed', color: '#64748b' },
      { view: 'privacy', title: tr('Privacy and your data'), detail: tr('What is stored, and delete all data'), icon: 'shield-checkmark', color: '#6366f1' },
      { view: 'about', title: tr('About and updates'), detail: tr('Version and app updates'), icon: 'information-circle', color: '#3b6cf6' },
    ],
  },
];

export default function SettingsScreen() {
  const [view, setView] = useState<View_ | null>(null);
  const [sample, setSample] = useState<'load' | 'remove' | null>(null);
  const refreshSample = useCallback(() => setSample(hasSampleData() ? 'remove' : canLoadSampleData() ? 'load' : null), []);
  useFocusEffect(refreshSample);

  const loadSample = () =>
    Alert.alert(tr('Add sample data?'), tr('Fills the app with made-up entries, budgets, bills, debts, goals and money lent so you can see every screen. You can remove it here later.'), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Add sample data'),
        onPress: () => {
          try {
            const err = loadSampleData();
            showToast(err ?? tr('Sample data added'));
          } catch {
            showToast(tr('Something went wrong. Please try again.'));
          }
          refreshSample();
        },
      },
    ]);
  const removeSample = () =>
    Alert.alert(tr('Remove sample data?'), tr('Removes every entry, budget, bill, debt, goal and loan, including anything you added after the sample. Your PIN, theme, language and reminders stay.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Remove'), style: 'destructive', onPress: () => { removeSampleData(); showToast(tr('Sample data removed')); refreshSample(); } },
    ]);
  const route = useRoute();
  const navigation = useNavigation();

  // Other tabs can open a section directly: navigate('Settings', { open: 'bills' }).
  const open = (route.params as { open?: View_ } | undefined)?.open;
  const [seenOpen, setSeenOpen] = useState<View_ | undefined>(undefined);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) setView(open);
  }
  useEffect(() => {
    if (open) navigation.setParams({ open: undefined } as never);
  }, [open, navigation]);

  useEffect(() => {
    if (view === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setView(null); refreshSample(); return true; });
    return () => sub.remove();
  }, [view, refreshSample]);

  if (view !== null) {
    const back = () => { setView(null); refreshSample(); };
    switch (view) {
      case 'bills': return <BillsScreen onBack={back} />;
      case 'categories': return <CategoriesScreen onBack={back} />;
      case 'accounts': return <AccountsScreen onBack={back} />;
      case 'recurring': return <RecurringScreen onBack={back} />;
      case 'budgets': return <BudgetsScreen onBack={back} />;
      case 'goals': return <GoalsScreen onBack={back} />;
      case 'reminders': return <RemindersScreen onBack={back} />;
      case 'backup': return <BackupScreen onBack={back} />;
      case 'export': return <ExportScreen onBack={back} />;
      case 'import': return <ImportScreen onBack={back} />;
      case 'about': return <AboutScreen onBack={back} />;
      case 'appearance': return <AppearanceScreen onBack={back} />;
      case 'security': return <SecurityScreen onBack={back} />;
      case 'privacy': return <PrivacyScreen onBack={back} />;
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.appCard}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.appIcon} accessibilityLabel={tr('Kanakku logo')} />
        <View style={styles.menuText}>
          <Text style={styles.appName}>{tr('Kanakku')}</Text>
          <Text style={styles.appSub}>{tr('Your money, kept on this phone')}</Text>
        </View>
      </View>

      {GROUPS.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle}>{g.title}</Text>
          <View style={styles.card}>
            {g.items.map((m, i) => (
              <Pressable
                key={m.view}
                style={({ pressed }) => [styles.menuRow, i > 0 && styles.divider, pressed && styles.pressed]}
                onPress={() => setView(m.view)}
                accessibilityRole="button"
              >
                <View style={[styles.iconBox, { backgroundColor: tint(m.color, 0.14) }]}>
                  <Ionicons name={m.icon} size={19} color={m.color} />
                </View>
                <View style={styles.menuText}>
                  <Text style={styles.menuTitle}>{m.title}</Text>
                  <Text style={styles.detail}>{m.detail}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      {sample ? (
        <View style={styles.card}>
          <Pressable style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]} onPress={sample === 'load' ? loadSample : removeSample} accessibilityRole="button">
            <View style={[styles.iconBox, { backgroundColor: tint(sample === 'load' ? '#0891b2' : '#dc2626', 0.14) }]}>
              <Ionicons name={sample === 'load' ? 'sparkles' : 'trash'} size={19} color={sample === 'load' ? '#0891b2' : '#dc2626'} />
            </View>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>{sample === 'load' ? tr('Try with sample data') : tr('Remove sample data')}</Text>
              <Text style={styles.detail}>{sample === 'load' ? tr('See every screen filled in. Shown only while the app is empty.') : tr('Clear the made-up data and start using the app for real')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 20, paddingBottom: 40 },
  appCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  appIcon: { width: 54, height: 54 },
  appName: { fontSize: 18, fontWeight: '800', color: colors.text },
  appSub: { fontSize: 12, color: colors.muted },
  group: { gap: 8 },
  groupTitle: { fontSize: 12, fontWeight: '700', color: colors.muted, marginLeft: 6, textTransform: 'uppercase', letterSpacing: 0.8 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  pressed: { backgroundColor: colors.bg },
  iconBox: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, gap: 2 },
  menuTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  detail: { fontSize: 12, color: colors.muted },
});
