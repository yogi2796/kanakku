// In-memory stand-in for expo-secure-store (synchronous parts only).
const store = new Map<string, string>();

export function getItem(key: string): string | null {
  return store.get(key) ?? null;
}
export function setItem(key: string, value: string): void {
  store.set(key, value);
}
export async function deleteItemAsync(key: string): Promise<void> {
  store.delete(key);
}
export function __clear(): void {
  store.clear();
}
