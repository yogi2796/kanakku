import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../theme';

// 1234567.5 -> "12,34,567.5" (Indian digit grouping), keeping a trailing dot while typing.
export function groupIndian(raw: string): string {
  const [int, dec] = raw.split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return dec !== undefined ? `${grouped}.${dec}` : grouped;
}

// Keeps digits and one dot, at most 2 decimals, no leading zeros.
export function cleanAmount(text: string): string {
  let t = text.replace(/[^0-9.]/g, '');
  const i = t.indexOf('.');
  if (i >= 0) t = t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '').slice(0, 2);
  return t.replace(/^0+(?=\d)/, '');
}

interface Props {
  value: string; // plain digits, e.g. "1200.5"
  onChangeText: (raw: string) => void;
  placeholder?: string;
  big?: boolean;
  onCard?: boolean; // use the page colour as background when placed on a white card
  inputRef?: React.ComponentProps<typeof TextInput>['ref'];
}

export default function AmountInput({ value, onChangeText, placeholder = '0', big, onCard, inputRef }: Props) {
  return (
    <View style={[styles.box, big && styles.boxBig, onCard && styles.onCard]}>
      <Text style={[styles.symbol, big && styles.symbolBig]}>₹</Text>
      <TextInput
        ref={inputRef}
        style={[styles.input, big && styles.inputBig]}
        value={groupIndian(value)}
        onChangeText={(t) => onChangeText(cleanAmount(t))}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14 },
  boxBig: { paddingHorizontal: 16 },
  onCard: { backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12 },
  symbol: { fontSize: 16, color: colors.muted },
  symbolBig: { fontSize: 30, fontWeight: '700' },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 11 },
  inputBig: { fontSize: 32, fontWeight: '700', paddingVertical: 8 },
});
