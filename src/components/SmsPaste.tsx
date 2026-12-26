import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SmsEntry, parseBankSms } from '../sms';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';
import { shareSupported } from '../../modules/kanakku-share';

// A box to paste a bank SMS into. The message is read only to fill the form below; it is not saved.
export default function SmsPaste({ initialText, onFill, onClose }: { initialText?: string; onFill: (e: SmsEntry, text: string) => string; onClose: () => void }) {
  const [text, setText] = useState(initialText ?? '');
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const read = (t: string) => {
    const e = parseBankSms(t);
    if (!e) {
      setResult({ ok: false, msg: tr('Could not find an amount that was paid or received in that message. Check it is the bank’s SMS, or fill the form yourself.') });
      return;
    }
    setResult({ ok: true, msg: onFill(e, t) });
  };

  // Text shared from the Messages app is read once, as soon as the box opens (the parent gives it a new key per share).
  useEffect(() => {
    if (!initialText) return;
    const t = setTimeout(() => read(initialText), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (t: string) => {
    setText(t);
    // A paste arrives as one big change: read it straight away.
    if (t.length - text.length > 25) read(t);
  };

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="chatbox-ellipses" size={18} color={colors.accent} />
        <Text style={[styles.title, styles.flex]}>{tr('Fill from a bank SMS')}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Close')}>
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={styles.sub}>{shareSupported
        ? tr('In your SMS app, long-press the message, tap Share and pick Kanakku. Or copy it, then long-press the box below and tap Paste. The message is only read, never stored.')
        : tr('In Messages, long-press the message and tap Copy, then long-press the box below and tap Paste. The message is only read, never stored.')}</Text>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={change}
        placeholder={tr('Paste the SMS here')}
        placeholderTextColor={colors.muted}
        multiline
        textAlignVertical="top"
        accessibilityLabel={tr('Bank SMS')}
      />
      {text.trim() && !result?.ok ? (
        <Pressable style={styles.btn} onPress={() => read(text)} accessibilityRole="button">
          <Text style={styles.btnText}>{tr('Fill in the form')}</Text>
        </Pressable>
      ) : null}
      {result ? (
        <View style={[styles.result, !result.ok && styles.resultBad]}>
          <Ionicons name={result.ok ? 'checkmark-circle' : 'alert-circle'} size={18} color={result.ok ? colors.income : colors.expense} />
          <Text style={[styles.resultText, styles.flex]}>{result.msg}</Text>
        </View>
      ) : null}
      {result?.ok ? (
        <Pressable onPress={() => { setText(''); setResult(null); }} accessibilityRole="button">
          <Text style={styles.link}>{tr('Paste a different SMS')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { backgroundColor: tint(colors.accent, 0.06), borderRadius: radius + 4, padding: 12, gap: 8, borderWidth: 1, borderColor: tint(colors.accent, 0.2) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  input: { minHeight: 90, fontSize: 14, color: colors.text, backgroundColor: colors.card, borderRadius: radius, padding: 12, lineHeight: 20 },
  btn: { backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 11, alignItems: 'center' },
  btnText: { color: '#ffffff', fontWeight: '700' },
  result: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: tint(colors.income, 0.12), borderRadius: radius, padding: 10 },
  resultBad: { backgroundColor: tint(colors.expense, 0.1) },
  resultText: { color: colors.text, lineHeight: 19, fontSize: 13 },
  link: { color: colors.accent, fontWeight: '700', paddingVertical: 4 },
});
