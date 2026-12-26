import { Appearance } from 'react-native';
import { getSetting } from './db';

export const lightColors = {
  bg: '#f6f7fb',
  card: '#ffffff',
  text: '#1a1d29',
  muted: '#6b7280',
  line: '#e5e7eb',
  accent: '#2f5bea',
  accentFill: '#2f5bea', // background for buttons and selected chips (white text on top)
  income: '#15803d',
  expense: '#b91c1c',
};

export const darkColors: typeof lightColors = {
  bg: '#0f1117',
  card: '#1b1e29',
  text: '#f1f3f9',
  muted: '#9aa3b2',
  line: '#2a2e3b',
  accent: '#5b7cff',
  accentFill: '#4258d8',
  income: '#4ade80',
  expense: '#f87171',
};

// Main colours the user can pick (Settings, Appearance). `accent` is for text and icons, `fill` for
// buttons with white text. Every pair keeps at least 4.5:1 contrast on its light or dark background.
// No green: it would look like the income colour.
export const ACCENTS = [
  { id: 'blue', name: 'Blue', light: { accent: '#2f5bea', fill: '#2f5bea' }, dark: { accent: '#5b7cff', fill: '#4258d8' } },
  { id: 'indigo', name: 'Indigo', light: { accent: '#4f46e5', fill: '#4f46e5' }, dark: { accent: '#818cf8', fill: '#4f46e5' } },
  { id: 'purple', name: 'Purple', light: { accent: '#7c3aed', fill: '#7c3aed' }, dark: { accent: '#a78bfa', fill: '#6d28d9' } },
  { id: 'pink', name: 'Pink', light: { accent: '#db2777', fill: '#be185d' }, dark: { accent: '#f472b6', fill: '#be185d' } },
  { id: 'orange', name: 'Orange', light: { accent: '#c2410c', fill: '#c2410c' }, dark: { accent: '#fb923c', fill: '#c2410c' } },
  { id: 'teal', name: 'Teal', light: { accent: '#0f766e', fill: '#0f766e' }, dark: { accent: '#2dd4bf', fill: '#0f766e' } },
  { id: 'slate', name: 'Slate', light: { accent: '#334155', fill: '#334155' }, dark: { accent: '#94a3b8', fill: '#475569' } },
] as const;

export type AccentId = (typeof ACCENTS)[number]['id'];
export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODE_KEY = 'theme_mode';
export const THEME_ACCENT_KEY = 'theme_accent';

// On a brand-new install the settings table may not exist yet when this runs; fall back to the defaults.
function saved(key: string): string | null {
  try {
    return getSetting(key);
  } catch {
    return null;
  }
}

const savedMode = saved(THEME_MODE_KEY);
const savedAccent = saved(THEME_ACCENT_KEY);

export const themeMode: ThemeMode = savedMode === 'light' || savedMode === 'dark' ? savedMode : 'system';
export const accentId: AccentId = ACCENTS.find((a) => a.id === savedAccent)?.id ?? 'blue';

// Make the whole app, including pop-ups drawn by Android (date picker, alerts), use the choice
// in Appearance. 'auto' clears a light or dark choice made earlier: Android keeps it across a
// reload, so without this the app would stay dark after going back to "Follow phone".
// This runs before reading the phone's setting, so isDark sees the real value.
try {
  Appearance.setColorScheme(themeMode === 'system' ? 'auto' : themeMode);
} catch {
  // Older React Native versions without setColorScheme: only the app's own screens change.
}

// Light or dark follows the choice in Appearance, or the phone's setting, when the app starts.
// A change takes effect when the app reloads (Appearance does that for you).
export const isDark = themeMode === 'system' ? Appearance.getColorScheme() === 'dark' : themeMode === 'dark';

const picked = ACCENTS.find((a) => a.id === accentId)!;
export const colors = {
  ...(isDark ? darkColors : lightColors),
  accent: (isDark ? picked.dark : picked.light).accent,
  accentFill: (isDark ? picked.dark : picked.light).fill,
};

export const radius = 14;

// Readable on both light and dark cards. A name always gets the same colour, so a category
// or debt looks the same on every screen.
export const palette = ['#3b6cf6', '#f59e0b', '#14b8a6', '#ec4899', '#8b5cf6', '#ef4444', '#0ea5e9', '#84cc16'];

export function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return palette[Math.abs(h) % palette.length];
}

// A see-through version of a #rrggbb colour, for icon backgrounds.
export function tint(hex: string, alpha = 0.12): string {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}
