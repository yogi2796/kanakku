import { requireOptionalNativeModule } from 'expo';

type ShareModule = {
  takeSharedText(): string | null;
  addListener(event: 'onShare', listener: () => void): { remove(): void };
};

// Missing in Expo Go, on iPhone and in builds made before this module: then sharing is simply off.
const native = requireOptionalNativeModule<ShareModule>('KanakkuShare');

export const shareSupported = native != null;

/** The text shared to the app since the last call, or null. */
export function takeSharedText(): string | null {
  try {
    return native?.takeSharedText() ?? null;
  } catch {
    return null;
  }
}

/** Calls back when text is shared while the app is already running. */
export function onShare(listener: () => void): () => void {
  const sub = native?.addListener('onShare', listener);
  return () => sub?.remove();
}
