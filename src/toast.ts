export interface ToastAction { label: string; onPress: () => void }
type Listener = (message: string, action?: ToastAction) => void;
let listener: Listener | null = null;

// Shows a short message at the bottom of the screen, with an optional button such as Undo.
// ToastHost (mounted once in App) displays it.
export function showToast(message: string, action?: ToastAction): void {
  listener?.(message, action);
}

export function onToast(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}
