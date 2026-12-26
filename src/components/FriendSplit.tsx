import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cleanAmount, groupIndian } from './AmountInput';
import { IconBubble, LetterBubble } from './Display';
import { Chip } from './ui';
import { SplitShares, customSplit, equalSplit, namesText } from '../split';
import { parseToPaise, rupees } from '../format';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

export interface Friend { person: string; phone: string; amount: string }
export interface FriendSplitState { friends: Friend[]; includeMe: boolean; equal: boolean }

// The shares for what is on screen, or a message saying what is missing.
export function computeShares(totalPaise: number | null, s: FriendSplitState): SplitShares | string {
  if (totalPaise === null) return tr('Enter the total bill above.');
  if (s.friends.length === 0) return tr('Add who you shared it with.');
  if (s.equal) return equalSplit(totalPaise, s.friends.length, s.includeMe);
  const typed = s.friends.map((f) => parseToPaise(f.amount) ?? 0);
  const r = customSplit(totalPaise, typed);
  if (typeof r === 'string') return r;
  if (!s.includeMe && r.mePaise > 0) return tr('{amount} of the bill is not given to anyone yet.', { amount: rupees(r.mePaise) });
  return r;
}

export default function FriendSplit(props: {
  totalPaise: number | null;
  state: FriendSplitState;
  onChange: (s: FriendSplitState) => void;
  people: { person: string; phone: string }[];
  categoryName: string;
}) {
  const { state: s, onChange } = props;
  const [name, setName] = useState('');
  const has = (n: string) => s.friends.some((f) => f.person.toLowerCase() === n.trim().toLowerCase());
  const add = (person: string, phone = '') => {
    const p = person.trim();
    if (!p || has(p)) return;
    onChange({ ...s, friends: [...s.friends, { person: p, phone, amount: '' }] });
    setName('');
  };
  const remove = (i: number) => onChange({ ...s, friends: s.friends.filter((_, j) => j !== i) });
  const setAmount = (i: number, amount: string) => onChange({ ...s, friends: s.friends.map((f, j) => (j === i ? { ...f, amount } : f)) });
  const shares = computeShares(props.totalPaise, s);
  const suggestions = props.people.filter((p) => !has(p.person));
  const owed = typeof shares === 'string' ? 0 : shares.friendsPaise.reduce((t, p) => t + p, 0);

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="people" size={18} color={colors.accent} />
        <Text style={styles.title}>{tr('Split with friends')}</Text>
      </View>
      <Text style={styles.sub}>{tr('You paid the whole bill. Your share is saved as spending; each friend\'s share goes to Debts, Owed to me.')}</Text>

      {suggestions.length ? (
        <View style={styles.chips}>
          {suggestions.slice(0, 8).map((p) => <Chip key={p.person} label={`+ ${p.person}`} onPress={() => add(p.person, p.phone)} />)}
        </View>
      ) : null}
      <View style={styles.addRow}>
        <TextInput style={[styles.input, styles.flex]} value={name} onChangeText={setName} placeholder={tr('Friend\'s name')} placeholderTextColor={colors.muted}
          autoCapitalize="words" returnKeyType="done" onSubmitEditing={() => add(name)} />
        <Pressable style={[styles.addBtn, !name.trim() && styles.addBtnOff]} onPress={() => add(name)} disabled={!name.trim()} accessibilityRole="button" accessibilityLabel={tr('Add friend')}>
          <Ionicons name="person-add" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <View style={styles.chips}>
        <Chip label={tr('Equal shares')} selected={s.equal} onPress={() => onChange({ ...s, equal: true })} />
        <Chip label={tr('Type amounts')} selected={!s.equal} onPress={() => onChange({ ...s, equal: false })} />
      </View>
      <View style={styles.chips}>
        <Chip label={tr('I have a share')} selected={s.includeMe} onPress={() => onChange({ ...s, includeMe: true })} />
        <Chip label={tr('I paid only for them')} selected={!s.includeMe} onPress={() => onChange({ ...s, includeMe: false })} />
      </View>

      {s.includeMe && s.friends.length ? (
        <View style={styles.person}>
          <IconBubble round name="person" color={colors.accent} size={32} />
          <Text style={[styles.name, styles.flex]}>{tr('You')}</Text>
          <Text style={styles.share}>{typeof shares === 'string' ? '—' : rupees(shares.mePaise)}</Text>
        </View>
      ) : null}
      {s.friends.map((f, i) => (
        <View key={f.person} style={styles.person}>
          <LetterBubble name={f.person} size={32} />
          <Text style={[styles.name, styles.flex]} numberOfLines={1}>{f.person}</Text>
          {s.equal ? (
            <Text style={styles.share}>{typeof shares === 'string' ? '—' : rupees(shares.friendsPaise[i])}</Text>
          ) : (
            <TextInput style={[styles.input, styles.amt]} value={groupIndian(f.amount)} onChangeText={(t) => setAmount(i, cleanAmount(t))} keyboardType="decimal-pad"
              placeholder="₹" placeholderTextColor={colors.muted} accessibilityLabel={tr('{person}\'s share', { person: f.person })} />
          )}
          <Pressable onPress={() => remove(i)} hitSlop={10} accessibilityLabel={tr('Remove {person}', { person: f.person })}>
            <Ionicons name="close-circle" size={22} color={colors.muted} />
          </Pressable>
        </View>
      ))}

      <View style={[styles.result, typeof shares === 'string' && styles.resultWarn]}>
        <Text style={[styles.resultText, typeof shares === 'string' && { color: colors.muted }]}>
          {typeof shares === 'string'
            ? shares
            : `${namesText(s.friends.map((f) => f.person))} ${s.friends.length === 1 ? 'owes' : 'owe'} you ${rupees(owed)}.` +
              (shares.mePaise > 0 ? ` Your ${rupees(shares.mePaise)} is saved under ${props.categoryName}.` : '')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { backgroundColor: tint(colors.accent, 0.06), borderRadius: radius + 4, padding: 12, gap: 10, borderWidth: 1, borderColor: tint(colors.accent, 0.2) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 12, paddingVertical: 10 },
  addBtn: { width: 46, height: 46, borderRadius: radius, backgroundColor: colors.accentFill, alignItems: 'center', justifyContent: 'center' },
  addBtnOff: { opacity: 0.4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 10, paddingVertical: 8 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  share: { fontSize: 15, fontWeight: '800', color: colors.text },
  amt: { width: 110, textAlign: 'right', paddingVertical: 6 },
  result: { backgroundColor: tint(colors.income, 0.12), borderRadius: radius, padding: 10 },
  resultWarn: { backgroundColor: colors.card },
  resultText: { color: colors.text, fontWeight: '600', lineHeight: 20 },
});
