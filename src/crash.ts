import * as SecureStore from 'expo-secure-store';

const KEY = 'income_tracker_last_crash';

export interface LastCrash { at: string; message: string }

// Remembers the most recent error, so the next launch can tell you the app stopped and offer a backup.
export function recordCrash(error: unknown): void {
  try {
    const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 400);
    SecureStore.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), message }));
  } catch {
    // logging must never cause another failure
  }
}

export function getLastCrash(): LastCrash | null {
  try {
    const raw = SecureStore.getItem(KEY);
    return raw ? (JSON.parse(raw) as LastCrash) : null;
  } catch {
    return null;
  }
}

export function clearLastCrash(): void {
  try {
    SecureStore.setItem(KEY, '');
  } catch {
    // ignore
  }
}

type ErrorUtilsLike = { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };

// Runs the normal handler afterwards, so behaviour (red screen in development, close in release) is unchanged.
export function installCrashLogger(): void {
  const utils = (globalThis as unknown as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    recordCrash(error);
    previous(error, fatal);
  });
}
