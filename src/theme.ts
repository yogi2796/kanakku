import { Appearance } from 'react-native';

const light = {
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

const dark: typeof light = {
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

// The palette follows the phone's light or dark setting when the app starts.
// A change made while the app is open shows after the app is closed and opened again.
export const isDark = Appearance.getColorScheme() === 'dark';
export const colors = isDark ? dark : light;

export const radius = 14;
