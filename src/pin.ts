import * as SecureStore from 'expo-secure-store';

const KEY = 'income_tracker_pin';
const KEY_BIO = 'income_tracker_biometric';
const KEY_FAILS = 'income_tracker_pin_fails';
const KEY_UNTIL = 'income_tracker_pin_until';

export const PIN_LENGTH = 4;
const FREE_TRIES = 5;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 60 * 60_000;

export function hasPin(): boolean {
  return SecureStore.getItem(KEY) !== null;
}

export function checkPin(pin: string): boolean {
  return SecureStore.getItem(KEY) === pin;
}

export function setPin(pin: string): void {
  SecureStore.setItem(KEY, pin);
  clearFailures();
}

export async function removePin(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
  await SecureStore.deleteItemAsync(KEY_BIO);
  clearFailures();
}

export function biometricEnabled(): boolean {
  return SecureStore.getItem(KEY_BIO) === '1';
}

export function setBiometric(on: boolean): void {
  SecureStore.setItem(KEY_BIO, on ? '1' : '0');
}

// After 5 wrong PINs the app waits 30 seconds, then 1 minute, 2 minutes and so on (up to 1 hour).
// The count is stored on the phone, so closing the app does not reset it.
export function lockoutRemainingMs(): number {
  const until = Number(SecureStore.getItem(KEY_UNTIL) ?? 0);
  return Math.max(0, until - Date.now());
}

export function recordFailure(): number {
  const fails = Number(SecureStore.getItem(KEY_FAILS) ?? 0) + 1;
  SecureStore.setItem(KEY_FAILS, String(fails));
  if (fails >= FREE_TRIES) {
    const delay = Math.min(BASE_DELAY_MS * 2 ** (fails - FREE_TRIES), MAX_DELAY_MS);
    SecureStore.setItem(KEY_UNTIL, String(Date.now() + delay));
  }
  return lockoutRemainingMs();
}

export function clearFailures(): void {
  SecureStore.setItem(KEY_FAILS, '0');
  SecureStore.setItem(KEY_UNTIL, '0');
}

export function triesLeft(): number {
  return Math.max(0, FREE_TRIES - Number(SecureStore.getItem(KEY_FAILS) ?? 0));
}
