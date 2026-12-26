import * as Haptics from 'expo-haptics';

// Small vibrations for confirmations. Failures (for example no vibration motor) are ignored.
export function tick(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function success(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
