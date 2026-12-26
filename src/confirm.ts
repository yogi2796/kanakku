import { Alert } from 'react-native';

// Every delete in the app asks first. Cancel (or tapping outside the dialog) calls onCancel.
export function confirmDelete(title: string, message: string, onConfirm: () => void, onCancel?: () => void, action = 'Delete'): void {
  Alert.alert(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      { text: action, style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true, onDismiss: onCancel },
  );
}
