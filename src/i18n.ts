import * as SQLite from 'expo-sqlite';
import { TA } from './i18n/ta';

// The app's language. Text is written in English in the code and looked up in the Tamil list when
// Tamil is chosen; anything not in the list stays English. Changing the language restarts the app,
// so the choice is read once, the first time any text is needed.

export type Lang = 'en' | 'ta';
export const LANG_KEY = 'lang';

let lang: Lang | null = null;

function readLang(): Lang {
  try {
    // Its own read-only look at the settings table, so this file does not depend on db.ts.
    const db = SQLite.openDatabaseSync('incometracker.db');
    const row = db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', LANG_KEY);
    return row?.value === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en'; // first start: no settings yet
  }
}

export function currentLang(): Lang {
  if (lang === null) lang = readLang();
  return lang;
}

/** For tests and the language switch: use this language from now on. */
export function setLangForNow(l: Lang): void {
  lang = l;
}

/**
 * The text in the chosen language. {name} marks are filled from vars:
 * tr('Paid {amount} to {party}', { amount, party }).
 */
export function tr(text: string, vars?: Record<string, string | number | null | undefined>): string {
  const s = currentLang() === 'ta' ? (TA[text] ?? text) : text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}
