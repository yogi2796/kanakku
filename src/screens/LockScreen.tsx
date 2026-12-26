import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { PIN_LENGTH, biometricEnabled, checkPin, clearFailures, lockoutRemainingMs, recordFailure, triesLeft } from '../pin';
import { colors } from '../theme';
import { tr } from '../i18n';

export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  const [remaining, setRemaining] = useState(lockoutRemainingMs);
  const [bio] = useState(biometricEnabled);
  const waiting = remaining > 0;

  const tryFingerprint = useCallback(async () => {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Kanakku',
      cancelLabel: 'Use PIN',
    });
    if (res.success) {
      clearFailures();
      onUnlock();
    }
  }, [onUnlock]);

  useEffect(() => {
    if (bio && lockoutRemainingMs() === 0) void tryFingerprint();
  }, [bio, tryFingerprint]);

  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => setRemaining(lockoutRemainingMs()), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  const change = (v: string) => {
    if (waiting) return;
    const digits = v.replace(/\D/g, '').slice(0, PIN_LENGTH);
    setValue(digits);
    if (digits.length < PIN_LENGTH) {
      setWrong(false);
      return;
    }
    if (checkPin(digits)) {
      clearFailures();
      onUnlock();
    } else {
      setRemaining(recordFailure());
      setWrong(true);
      setValue('');
    }
  };

  const seconds = Math.ceil(remaining / 1000);
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>{tr('Kanakku')}</Text>
      <Text style={styles.sub}>{tr('Enter your PIN')}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={change}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
        autoFocus
        editable={!waiting}
        textAlign="center"
      />
      {waiting ? (
        <Text style={styles.wrong}>{tr('Too many wrong tries. Wait {v}.', { v: seconds >= 60 ? tr('{ceil} min', { ceil: Math.ceil(seconds / 60) }) : `${seconds} s` })}</Text>
      ) : wrong ? (
        <Text style={styles.wrong}>
          {tr('Wrong PIN.{v}', { v: triesLeft() > 0 ? tr(' {triesLeft} {v} left before a wait.', { triesLeft: triesLeft(), v: triesLeft() === 1 ? 'try' : 'tries' }) : '' })}
        </Text>
      ) : null}
      {bio && !waiting ? (
        <Pressable onPress={() => void tryFingerprint()}>
          <Text style={styles.link}>{Platform.OS === 'ios' ? tr('Use Face ID') : tr('Use fingerprint')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  sub: { color: colors.muted, fontSize: 15 },
  input: { width: 180, fontSize: 32, letterSpacing: 12, color: colors.text, backgroundColor: colors.card, borderRadius: 14, paddingVertical: 12 },
  wrong: { color: colors.expense, fontWeight: '600', textAlign: 'center' },
  link: { color: colors.accent, fontWeight: '700', fontSize: 16, marginTop: 8 },
});
