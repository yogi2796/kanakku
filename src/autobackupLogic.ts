export const AUTO_PREFIX = 'IncomeTracker-auto-';
export const AUTO_KEEP = 7; // newest automatic backups kept in the folder

export const autoFileName = (todayIso: string): string => `${AUTO_PREFIX}${todayIso}.json`;

// A backup is due once per day, on the first time the app is opened that day.
export function autoBackupDue(todayIso: string, lastDone: string | null): boolean {
  return lastDone !== todayIso;
}

// The newest automatic backup name in a list of file names, or null.
export function newestName(names: string[]): string | null {
  const own = names.filter((n) => n.startsWith(AUTO_PREFIX) && n.endsWith('.json')).sort();
  return own.length ? own[own.length - 1] : null;
}

// Names (of this app's own automatic backups only) that are older than the newest `keep`.
export function namesToDelete(names: string[], keep = AUTO_KEEP): string[] {
  return names
    .filter((n) => n.startsWith(AUTO_PREFIX) && n.endsWith('.json'))
    .sort()
    .reverse()
    .slice(keep);
}
