import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { getSetting, listBills, setSetting, unpaidDebtMonths } from './db';
import { addDays } from './bills';
import { currentMonth, rupees } from './format';

const CHANNEL = 'reminders';
const MAX_DEBT_MONTHS = 24;
const MAX_BILL_ALERTS = 40;

export type ReminderKey = 'daily' | 'debt' | 'backup' | 'bills';

export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function reminderOn(key: ReminderKey): boolean {
  return getSetting(`reminder_${key}`) === '1';
}

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(v: string): boolean {
  return TIME_RE.test(v.trim());
}

export function getReminderTime(key: ReminderKey): string {
  return getSetting(`reminder_${key}_time`) ?? (key === 'daily' ? '21:00' : key === 'debt' || key === 'bills' ? '09:00' : '10:00');
}

export function getDebtDay(): number {
  return Number(getSetting('reminder_debt_day') ?? 1);
}

function hm(time: string): { hour: number; minute: number } {
  const m = TIME_RE.exec(time.trim());
  return { hour: Number(m?.[1] ?? 9), minute: Number(m?.[2] ?? 0) };
}

// Re-creates every scheduled reminder from the saved settings. The debt reminder is built from the
// payments still unpaid, one notification per month, so it names what is actually due.
export async function syncReminders(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: AndroidImportance.DEFAULT });
    }
    const T = Notifications.SchedulableTriggerInputTypes;

    if (reminderOn('daily')) {
      await Notifications.scheduleNotificationAsync({
        content: { title: "Log today's spending", body: "Add today's expenses to Kanakku." },
        trigger: { type: T.DAILY, ...hm(getReminderTime('daily')), channelId: CHANNEL },
      });
    }

    if (reminderOn('debt')) {
      const { hour, minute } = hm(getReminderTime('debt'));
      const day = getDebtDay();
      const now = Date.now();
      for (const g of unpaidDebtMonths(currentMonth()).slice(0, MAX_DEBT_MONTHS)) {
        const [y, m] = g.month.split('-').map(Number);
        const date = new Date(y, m - 1, Math.min(day, new Date(y, m, 0).getDate()), hour, minute);
        if (date.getTime() <= now) continue;
        const total = g.items.reduce((s, i) => s + i.amountPaise, 0);
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Debt payments due this month',
            body: `${g.items.map((i) => `${i.name} ${rupees(i.amountPaise)}`).join(', ')}. Total ${rupees(total)}.`,
          },
          trigger: { type: T.DATE, date, channelId: CHANNEL },
        });
      }
    }

    if (reminderOn('bills')) {
      // One notification per day that has bills to remind about, `remindDays` before each due date.
      const { hour, minute } = hm(getReminderTime('bills'));
      const byDay = new Map<string, { name: string; amountPaise: number; due: string; variable: boolean }[]>();
      for (const b of listBills()) {
        if (!b.active || b.remindDays < 0) continue;
        const day = addDays(b.nextDue, -b.remindDays);
        const list = byDay.get(day) ?? [];
        list.push({ name: b.name, amountPaise: b.amountPaise, due: b.nextDue, variable: b.variable });
        byDay.set(day, list);
      }
      const now = Date.now();
      const days = [...byDay.keys()].sort().slice(0, MAX_BILL_ALERTS);
      for (const day of days) {
        const [y, m, d] = day.split('-').map(Number);
        const date = new Date(y, m - 1, d, hour, minute);
        if (date.getTime() <= now) continue;
        const items = byDay.get(day)!;
        const when = (due: string) => (due === day ? 'today' : `on ${Number(due.slice(8, 10))}/${Number(due.slice(5, 7))}`);
        await Notifications.scheduleNotificationAsync({
          content: {
            title: items.length === 1 ? `${items[0].name} is due ${when(items[0].due)}` : `${items.length} bills due soon`,
            body: items.map((i) => `${i.name} ${i.variable ? 'about ' : ''}${rupees(i.amountPaise)}, due ${when(i.due)}`).join('. ') + '.',
          },
          trigger: { type: T.DATE, date, channelId: CHANNEL },
        });
      }
    }

    if (reminderOn('backup')) {
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Back up your data', body: 'Open Settings, then Backup and restore, and save a copy outside the phone.' },
        trigger: { type: T.MONTHLY, day: 5, ...hm(getReminderTime('backup')), channelId: CHANNEL },
      });
    }
  } catch {
    // Scheduling can fail when notification permission is missing; the reminders screen explains how to allow it.
  }
}

// Called when the app opens, so debt reminders follow the current unpaid payments.
export async function refreshRemindersOnStart(): Promise<void> {
  if (reminderOn('daily') || reminderOn('debt') || reminderOn('backup') || reminderOn('bills')) await syncReminders();
}

// Turns a reminder on or off. Returns an error message when permission is refused.
export async function setReminder(key: ReminderKey, on: boolean): Promise<string | null> {
  if (on) {
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!status.granted) return 'Notifications are blocked. Allow them for this app in Android settings.';
  }
  setSetting(`reminder_${key}`, on ? '1' : '0');
  await syncReminders();
  return null;
}

export async function saveReminderTime(key: ReminderKey, time: string): Promise<void> {
  const { hour, minute } = hm(time);
  setSetting(`reminder_${key}_time`, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
  await syncReminders();
}

export async function saveDebtDay(day: number): Promise<void> {
  setSetting('reminder_debt_day', String(day));
  await syncReminders();
}
