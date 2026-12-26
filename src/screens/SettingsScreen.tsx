import React, { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../theme';
import AccountsScreen from './AccountsScreen';
import BackupScreen from './BackupScreen';
import AboutScreen from './AboutScreen';
import ExportScreen from './ExportScreen';
import BudgetsScreen from './BudgetsScreen';
import CategoriesScreen from './CategoriesScreen';
import GoalsScreen from './GoalsScreen';
import RecurringScreen from './RecurringScreen';
import RemindersScreen from './RemindersScreen';
import SecurityScreen from './SecurityScreen';
import PrivacyScreen from './PrivacyScreen';

type View_ = 'categories' | 'accounts' | 'recurring' | 'budgets' | 'goals' | 'reminders' | 'backup' | 'export' | 'security' | 'privacy' | 'about';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const GROUPS: { title: string; items: { view: View_; title: string; detail: string; icon: IconName }[] }[] = [
  {
    title: 'Money',
    items: [
      { view: 'budgets', title: 'Budgets', detail: 'Monthly limit for each category', icon: 'speedometer' },
      { view: 'goals', title: 'Savings goals', detail: 'Emergency, school, index and yearly funds', icon: 'flag' },
      { view: 'recurring', title: 'Recurring items', detail: 'Rent, salary and EMIs added automatically', icon: 'repeat' },
      { view: 'accounts', title: 'Account balances', detail: 'Balance per account and transfers between them', icon: 'wallet' },
    ],
  },
  {
    title: 'Set up',
    items: [{ view: 'categories', title: 'Categories and accounts', detail: 'Add, rename or delete', icon: 'pricetags' }],
  },
  {
    title: 'App',
    items: [
      { view: 'reminders', title: 'Reminders', detail: 'Daily, debt and backup notifications', icon: 'notifications' },
      { view: 'backup', title: 'Backup and restore', detail: 'Save your data outside the phone', icon: 'cloud-upload' },
      { view: 'export', title: 'Export to Excel (CSV)', detail: 'Entries and debts as a spreadsheet file', icon: 'document-text' },
      { view: 'security', title: 'PIN lock', detail: 'PIN and fingerprint unlock', icon: 'lock-closed' },
      { view: 'privacy', title: 'Privacy and your data', detail: 'What is stored, and delete all data', icon: 'shield-checkmark' },
      { view: 'about', title: 'About and updates', detail: 'Version and app updates', icon: 'information-circle' },
    ],
  },
];

export default function SettingsScreen() {
  const [view, setView] = useState<View_ | null>(null);

  useEffect(() => {
    if (view === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setView(null); return true; });
    return () => sub.remove();
  }, [view]);

  if (view !== null) {
    const back = () => setView(null);
    switch (view) {
      case 'categories': return <CategoriesScreen onBack={back} />;
      case 'accounts': return <AccountsScreen onBack={back} />;
      case 'recurring': return <RecurringScreen onBack={back} />;
      case 'budgets': return <BudgetsScreen onBack={back} />;
      case 'goals': return <GoalsScreen onBack={back} />;
      case 'reminders': return <RemindersScreen onBack={back} />;
      case 'backup': return <BackupScreen onBack={back} />;
      case 'export': return <ExportScreen onBack={back} />;
      case 'about': return <AboutScreen onBack={back} />;
      case 'security': return <SecurityScreen onBack={back} />;
      case 'privacy': return <PrivacyScreen onBack={back} />;
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {GROUPS.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle}>{g.title}</Text>
          <View style={styles.card}>
            {g.items.map((m) => (
              <Pressable key={m.view} style={styles.menuRow} onPress={() => setView(m.view)} accessibilityRole="button">
                <Ionicons name={m.icon} size={22} color={colors.accent} />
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
  content: { padding: 16, gap: 18, paddingBottom: 40 },
  group: { gap: 6 },
  groupTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, marginLeft: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 4 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8 },
  menuText: { flex: 1, gap: 2 },
  menuTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  detail: { fontSize: 12, color: colors.muted },
});
