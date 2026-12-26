import { confirmDelete } from '../confirm';
import React, { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import Shell from '../components/Shell';
import { Button } from '../components/ui';
import { PIN_LENGTH, biometricEnabled, checkPin, hasPin, removePin, setBiometric, setPin } from '../pin';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

const clean = (v: string) => v.replace(/\D/g, '').slice(0, PIN_LENGTH);

export default function SecurityScreen({ onBack }: { onBack: () => void }) {
  const [enabled, setEnabled] = useState(hasPin());
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bio, setBio] = useState(biometricEnabled());

  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (alive) setBioAvailable(ok);
    })();
    return () => { alive = false; };
  }, []);

  const flipBio = async (on: boolean) => {
    if (on) {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: Platform.OS === 'ios' ? tr('Confirm with Face ID') : tr('Confirm your fingerprint') });
      if (!res.success) return;
    }
    setBiometric(on);
    setBio(on);
  };

  const reset = () => { setCurrent(''); setNext(''); setAgain(''); };

  const save = () => {
    if (enabled && !checkPin(current)) return Alert.alert(tr('Wrong PIN'), tr('The current PIN is not correct.'));
    if (next.length !== PIN_LENGTH) return Alert.alert(tr('Check the PIN'), tr('Use exactly {PINLENGTH} digits.', { PINLENGTH: PIN_LENGTH }));
    if (next !== again) return Alert.alert(tr('PINs differ'), tr('The two new PINs do not match.'));
    setPin(next);
    setEnabled(true);
    reset();
    showToast(tr('PIN saved. The app will ask for it when you open it.'));
  };

  const remove = () => {
    if (!checkPin(current)) return Alert.alert(tr('Wrong PIN'), tr('Enter the current PIN to remove it.'));
    confirmDelete(tr('Remove the PIN?'), Platform.OS === 'ios' ? tr('The app will open without asking for a PIN or Face ID.') : tr('The app will open without asking for a PIN or fingerprint.'), () => {
      removePin().then(() => { setEnabled(false); setBio(false); reset(); });
    }, undefined, 'Remove');
  };

  const field = (label: string, value: string, set: (v: string) => void) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={(v) => set(clean(v))} keyboardType="number-pad" secureTextEntry maxLength={PIN_LENGTH} />
    </>
  );

  return (
    <Shell title={tr('PIN lock')} onBack={onBack}>
      <Text style={styles.meta}>
        {tr('{v} There is no way to recover a forgotten PIN except reinstalling the app, which erases your data. Save a backup first.', { v: enabled ? tr('A PIN is set.') : tr('No PIN is set.') })}</Text>
      {enabled && bioAvailable ? (
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>{Platform.OS === 'ios' ? tr('Unlock with Face ID') : tr('Unlock with fingerprint')}</Text>
            <Text style={styles.meta}>{Platform.OS === 'ios' ? tr('The PIN still works if Face ID fails.') : tr('The PIN still works if the fingerprint fails.')}</Text>
          </View>
          <Switch value={bio} onValueChange={(v) => void flipBio(v)} />
        </View>
      ) : null}
      <Text style={styles.meta}>{tr('After 5 wrong PINs the app makes you wait, and the wait grows with each further wrong try.')}</Text>
      {enabled ? field('Current PIN', current, setCurrent) : null}
      {field(enabled ? 'New PIN' : 'Choose a PIN', next, setNext)}
      {field('Repeat the new PIN', again, setAgain)}
      <Button title={enabled ? tr('Change PIN') : tr('Set PIN')} onPress={save} />
      {enabled ? (
        <Button title={tr('Remove PIN (enter current PIN above)')} variant="danger" onPress={remove} />
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius, padding: 14 },
  switchTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  label: { marginTop: 6, fontSize: 13, color: colors.muted },
  input: { fontSize: 20, letterSpacing: 8, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  btn: { marginTop: 10, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  alt: { backgroundColor: colors.line },
  btnText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
