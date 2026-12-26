import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const shim = (name: string) => fileURLToPath(new URL(`./tests/shims/${name}.ts`, import.meta.url));

// The app's database code runs unchanged in tests: expo-sqlite is replaced by real SQLite (sql.js).
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
  resolve: { alias: { 'expo-sqlite': shim('expo-sqlite'), 'expo-secure-store': shim('expo-secure-store') } },
});
