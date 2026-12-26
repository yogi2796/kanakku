import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Shell from '../components/Shell';
import { Goal, addGoal, deleteGoal, listGoals, moveGoalMoney, restoreSnapshot, takeSnapshot, updateGoal } from '../db';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import AmountInput from '../components/AmountInput';
import ProgressBar from '../components/ProgressBar';
import { success } from '../haptics';
import { parseToPaise, rupees, todayIso } from '../format';
import { colors, radius } from '../theme';

export default function GoalsScreen({ onBack }: { onBack: () => void }) {
  const [goals, setGoals] = useState<Goal[]>(listGoals);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [newName, setNewName] = useState('');
  const [newTarget, setNewTarget] = useState('');

  const load = () => setGoals(listGoals());

  const move = (g: Goal, sign: 1 | -1) => {
    const paise = parseToPaise(amounts[g.id] ?? '');
    if (paise === null) return Alert.alert('Check the amount', 'Enter a number such as 5000.');
    const err = moveGoalMoney(g.id, sign * paise, todayIso());
    if (err) return Alert.alert('Cannot do that', err);
    success();
    setAmounts((a) => ({ ...a, [g.id]: '' }));
    load();
  };

  const create = () => {
    const target = newTarget.trim() === '' ? 0 : parseToPaise(newTarget);
    if (target === null) return Alert.alert('Check the target', 'Enter a number, or leave it empty.');
    const err = addGoal(newName, target);
    if (err) return Alert.alert('Cannot add', err);
    setNewName('');
    setNewTarget('');
    load();
  };

  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const startEdit = (g: Goal) => {
    setEditId(g.id);
    setEditName(g.name);
    setEditTarget(g.targetPaise ? String(g.targetPaise / 100) : '');
  };
  const saveEdit = () => {
    if (editId === null) return;
    const target = editTarget.trim() === '' ? 0 : parseToPaise(editTarget);
    if (target === null) return Alert.alert('Check the target', 'Enter a number, or leave it empty.');
    const err = updateGoal(editId, editName, target);
    if (err) return Alert.alert('Cannot save', err);
    setEditId(null);
    load();
  };

  const remove = (g: Goal) =>
    confirmDelete(`Delete ${g.name}?`, 'The goal and its history are removed. You can undo right after.', () => {
      const snap = takeSnapshot('goal', g.id);
      deleteGoal(g.id);
      load();
      showToast(`Deleted ${g.name}`, { label: 'Undo', onPress: () => { restoreSnapshot(snap); load(); } });
    });

  return (
    <Shell title="Savings goals" onBack={onBack}>
      <Text style={styles.meta}>Type an amount, then tap Add when you put money aside or Take out when you use it. Add records a Savings expense in Entries; Take out records income. Deleting that entry updates the goal.</Text>
      {goals.map((g) => {
        const pct = g.targetPaise ? Math.min(100, Math.round((g.savedPaise / g.targetPaise) * 100)) : 0;
        return (
          <View key={g.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.name}>{g.name}</Text>
              <View style={styles.row}>
                <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => startEdit(g)}><Text style={styles.edit}>Edit</Text></Pressable>
                <Pressable hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} onPress={() => remove(g)}><Text style={styles.danger}>Delete</Text></Pressable>
              </View>
            </View>
            {editId === g.id && (
              <View style={{ gap: 8 }}>
                <TextInput style={styles.input} value={editName} onChangeText={setEditName} placeholder="Name" placeholderTextColor={colors.muted} />
                <AmountInput onCard value={editTarget} onChangeText={setEditTarget} placeholder="Target amount" />
                <View style={styles.row}>
                  <Pressable style={styles.btn} onPress={saveEdit}><Text style={styles.btnText}>Save</Text></Pressable>
                  <Pressable style={[styles.btn, styles.btnAlt]} onPress={() => setEditId(null)}><Text style={[styles.btnText, { color: colors.text }]}>Cancel</Text></Pressable>
                </View>
              </View>
            )}
            <Text style={styles.big}>{rupees(g.savedPaise)}</Text>
            <Text style={styles.meta}>
              {g.targetPaise ? `Target ${rupees(g.targetPaise)} · ${pct}%` : 'No target set'}
            </Text>
            {g.targetPaise ? (
              <ProgressBar pct={pct} />
            ) : null}
            <View style={styles.row}>
              <View style={styles.flex}>
                <AmountInput onCard value={amounts[g.id] ?? ''} onChangeText={(v) => setAmounts((a) => ({ ...a, [g.id]: v }))} placeholder="Amount" />
              </View>
              <Pressable style={styles.btn} onPress={() => move(g, 1)}><Text style={styles.btnText}>Add</Text></Pressable>
              <Pressable style={[styles.btn, styles.btnAlt]} onPress={() => move(g, -1)}>
                <Text style={[styles.btnText, { color: colors.text }]}>Take out</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      <View style={styles.card}>
        <Text style={styles.name}>New goal</Text>
        <TextInput style={styles.input} value={newName} onChangeText={setNewName} placeholder="Name" placeholderTextColor={colors.muted} />
        <AmountInput onCard value={newTarget} onChangeText={setNewTarget} placeholder="Target amount (optional)" />
        <Pressable style={styles.btn} onPress={create}><Text style={styles.btnText}>Add goal</Text></Pressable>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  meta: { fontSize: 12, color: colors.muted },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  big: { fontSize: 26, fontWeight: '700', color: colors.income },
  edit: { color: colors.accent, fontWeight: '600' },
  danger: { color: colors.expense, fontWeight: '600' },
  track: { height: 8, backgroundColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.income },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  btn: { backgroundColor: colors.accentFill, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center' },
  btnAlt: { backgroundColor: colors.line },
  btnText: { color: '#ffffff', fontWeight: '700' },
});
