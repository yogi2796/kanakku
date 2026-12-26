import React, { useEffect, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, radius, tint } from '../theme';
import AccountsScreen from './AccountsScreen';
import BackupScreen from './BackupScreen';
import AboutScreen from './AboutScreen';
import AppearanceScreen from './AppearanceScreen';
import ExportScreen from './ExportScreen';
import BudgetsScreen from './BudgetsScreen';
import BillsScreen from './BillsScreen';
import CategoriesScreen from './CategoriesScreen';
import GoalsScreen from './GoalsScreen';
import RecurringScreen from './RecurringScreen';
import RemindersScreen from './RemindersScreen';
import SecurityScreen from './SecurityScreen';
import PrivacyScreen from './PrivacyScreen';

type View_ = 'bills' | 'categories' | 'accounts' | 'recurring' | 'budgets' | 'goals' | 'reminders' | 'backup' | 'export' | 'security' | 'privacy' | 'about' | 'appearance';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const GROUPS: { title: string; items: { view: View_; title: string; detail: string; icon: IconName; color: string }[] }[] = [
  {
    title: 'Money',
    items: [
      { view: 'bills', title: 'Bills and subscriptions', detail: 'Due dates, reminders and what they cost a year', icon: 'receipt', color: '#ef4444' },
      { view: 'budgets', title: 'Budgets', detail: 'Monthly limit for each category', icon: 'speedometer', color: '#14b8a6' },
      { view: 'goals', title: 'Savings goals', detail: 'Emergency, school, index and yearly funds', icon: 'flag', color: '#f59e0b' },
      { view: 'recurring', title: 'Recurring items', detail: 'Rent, salary and EMIs added automatically', icon: 'repeat', color: '#8b5cf6' },
      { view: 'accounts', title: 'Account balances', detail: 'Balance per account and transfers between them', icon: 'wallet', color: '#3b6cf6' },
    ],
  },
  {
    title: 'Set up',
    items: [{ view: 'categories', title: 'Categories and accounts', detail: 'Add, rename or delete', icon: 'pricetags', color: '#ec4899' }],
  },
  {
    title: 'App',
    items: [
      { view: 'appearance', title: 'Appearance', detail: 'Main colour, light or dark', icon: 'color-palette', color: '#a855f7' },
      { view: 'reminders', title: 'Reminders', detail: 'Daily, bill, debt and backup notifications', icon: 'notifications', color: '#f97316' },
      { view: 'backup', title: 'Backup and restore', detail: 'Save your data outside the phone', icon: 'cloud-upload', color: '#0ea5e9' },
      { view: 'export', title: 'Export to Excel (CSV)', detail: 'Entries and debts as a spreadsheet file', icon: 'document-text', color: '#16a34a' },
      { view: 'security', title: 'PIN lock', detail: 'PIN and fingerprint unlock', icon: 'lock-closed', color: '#64748b' },
      { view: 'privacy', title: 'Privacy and your data', detail: 'What is stored, and delete all data', icon: 'shield-checkmark', color: '#6366f1' },
      { view: 'about', title: 'About and updates', detail: 'Version and app updates', icon: 'information-circle', color: '#3b6cf6' },
    ],
  },
];

export default function SettingsScreen() {
  const [view, setView] = useState<View_ | null>(null);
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
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setView(null); return true; });
    return () => sub.remove();
  }, [view]);

  if (view !== null) {
    const back = () => setView(null);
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
      case 'about': return <AboutScreen onBack={back} />;
      case 'appearance': return <AppearanceScreen onBack={back} />;
      case 'security': return <SecurityScreen onBack={back} />;
      case 'privacy': return <PrivacyScreen onBack={back} />;
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.appCard}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.appIcon} accessibilityLabel="Kanakku logo" />
        <View style={styles.menuText}>
          <Text style={styles.appName}>Kanakku</Text>
          <Text style={styles.appSub}>Your money, kept on this phone</Text>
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
