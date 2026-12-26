import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ErrorBoundary from './src/components/ErrorBoundary';
import ToastHost from './src/components/ToastHost';
import { installCrashLogger, recordCrash } from './src/crash';
import { applyDueRecurring, initDb, needsWelcome, receiptsInUse } from './src/db';
import { cleanupReceipts } from './src/receipts';
import { writeAutoBackup } from './src/autobackup';
import { backupToDrive } from './src/drive';
import { refreshWidget } from './src/widget/refresh';
import WelcomeScreen from './src/screens/WelcomeScreen';
import { registerSafetyCopies } from './src/safety';
import FatalScreen from './src/screens/FatalScreen';
import { todayIso } from './src/format';
import HomeScreen from './src/screens/HomeScreen';
import AddScreen from './src/screens/AddScreen';
import ListScreen from './src/screens/ListScreen';
import DebtsScreen from './src/screens/DebtsScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import LockScreen from './src/screens/LockScreen';
import { hasPin } from './src/pin';
import { configureNotifications, refreshRemindersOnStart } from './src/reminders';
import { colors, isDark } from './src/theme';
import { onShare, takeSharedText } from './modules/kanakku-share';
import { tr } from './src/i18n';

const base = isDark ? DarkTheme : DefaultTheme;
const navTheme = {
  ...base,
  colors: { ...base.colors, background: colors.bg, card: colors.card, text: colors.text, border: colors.line, primary: colors.accent },
};

configureNotifications();
installCrashLogger();
const RELOCK_AFTER_MS = 30_000;

const Tab = createBottomTabNavigator();
const navRef = createNavigationContainerRef();

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon = (name: IconName) => ({ color, size }: { color: string; size: number }) => (
  <Ionicons name={name} size={size} color={color} />
);

export default function App() {
  // Opens the database once, before the first screen. An upgrade first saves a safety copy and either completes or changes nothing.
  const [start] = useState<{ error: Error | null; locked: boolean; welcome: boolean }>(() => {
    try {
      registerSafetyCopies();
      initDb();
      applyDueRecurring(todayIso());
      void refreshRemindersOnStart();
      if (Platform.OS === 'android') { // folder and Google Drive backups are Android-only for now
        writeAutoBackup();
        void backupToDrive(); // does nothing until Google Drive backup is connected
      }
      refreshWidget();
      try {
        cleanupReceipts(receiptsInUse()); // photos of entries deleted earlier (after any undo was possible)
      } catch {
        // never stop the app over old photos
      }
      return { error: null, locked: hasPin(), welcome: needsWelcome() };
    } catch (e) {
      recordCrash(e);
      return { error: e instanceof Error ? e : new Error(String(e)), locked: false, welcome: false };
    }
  });
  const [locked, setLocked] = useState(start.locked);
  const [welcome, setWelcome] = useState(start.welcome);
  const leftAt = useRef<number | null>(null);
  // Text shared to the app from another app's Share menu (a bank SMS from Messages). It waits here until the app is unlocked.
  // The tabs exist only after unlocking, so delivery is tried on a share and again each time the navigator becomes ready.
  const shared = useRef<string | null>(null);
  const lockedNow = useRef(start.locked);
  const deliverShared = useCallback(() => {
    shared.current = takeSharedText() ?? shared.current;
    // A share can arrive just before the app locks again: keep it until after unlocking.
    const aboutToLock = leftAt.current !== null && Date.now() - leftAt.current > RELOCK_AFTER_MS && hasPin();
    if (!shared.current || lockedNow.current || aboutToLock || !navRef.isReady()) return;
    navRef.navigate(...(['Add', { smsText: shared.current, smsAt: Date.now() }] as never as [never]));
    shared.current = null;
  }, []);
  useEffect(() => onShare(deliverShared), [deliverShared]);

  // Lock again when the app has been in the background for a while.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        leftAt.current = Date.now();
        refreshWidget(); // so the home screen widget shows what was just entered
      }
      else if (state === 'active' && leftAt.current !== null) {
        if (Platform.OS === 'android') {
          writeAutoBackup(); // the first open of a new day makes the day's backup
          void backupToDrive();
        }
        if (Date.now() - leftAt.current > RELOCK_AFTER_MS && hasPin()) {
          lockedNow.current = true;
          setLocked(true);
        }
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  if (start.error) {
    return (
      <FatalScreen
        title={tr('The app could not open your data')}
        reassurance={tr('Nothing was changed or deleted. Share a copy of your data first, then close the app and open it again. If it keeps failing, send the details below to whoever helps you.')}
        error={start.error}
      />
    );
  }
  if (welcome) return <WelcomeScreen onDone={() => setWelcome(false)} />;
  if (locked) return <LockScreen onUnlock={() => { lockedNow.current = false; setLocked(false); }} />;

  return (
    <ErrorBoundary>
    <SafeAreaProvider>
      <NavigationContainer ref={navRef} theme={navTheme} onReady={deliverShared}>
        <Tab.Navigator
          backBehavior="history"
          screenOptions={{
            tabBarActiveTintColor: colors.accent,
            tabBarInactiveTintColor: colors.muted,
            tabBarAllowFontScaling: false,
            headerTitleStyle: { fontWeight: '700' },
          }}
        >
          <Tab.Screen name="Home" component={HomeScreen} options={{ title: tr('Home'), tabBarIcon: icon('home') }} />
          <Tab.Screen name="Entries" component={ListScreen} options={{ title: tr('Entries'), tabBarIcon: icon('list') }} />
          <Tab.Screen name="Debts" component={DebtsScreen} options={{ title: tr('Debts'), tabBarIcon: icon('trending-down') }} />
          <Tab.Screen name="Reports" component={ReportsScreen} options={{ title: tr('Reports'), tabBarIcon: icon('bar-chart') }} />
          <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: tr('Settings'), tabBarIcon: icon('settings') }} />
          <Tab.Screen
            name="Add"
            component={AddScreen}
            options={({ navigation }) => ({
              title: tr('Add entry'),
              tabBarButton: () => null,
              tabBarItemStyle: { display: 'none' },
              headerLeft: () => (
                <Pressable onPress={() => navigation.goBack()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Back')}>
                  <Ionicons name="arrow-back" size={24} color={colors.text} />
                </Pressable>
              ),
            })}
          />
        </Tab.Navigator>
        <ToastHost />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </NavigationContainer>
    </SafeAreaProvider>
    </ErrorBoundary>
  );
}
