import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Shell from '../components/Shell';
import {
  Account,
  Category,
  Kind,
  accountUseCount,
  addAccount,
  addCategory,
  categoryUseCount,
  deleteAccount,
  deleteCategory,
  getAccounts,
  getCategories,
  renameAccount,
  renameCategory,
  restoreSnapshot,
  takeSnapshot,
  SnapshotKind,
} from '../db';
import { showToast } from '../toast';
import { colors, radius } from '../theme';

interface Item { id: number; name: string }

function Section(props: {
  title: string;
  items: Item[];
  placeholder: string;
  onAdd: (name: string) => string | null;
  onRename: (id: number, name: string) => string | null;
  onDelete: (item: Item) => void;
}) {
  const { title, items, placeholder, onAdd, onRename, onDelete } = props;
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  const add = () => {
    const err = onAdd(newName);
    if (err) Alert.alert('Cannot add', err);
    else setNewName('');
  };

  const saveEdit = () => {
    if (editId === null) return;
    const err = onRename(editId, editName);
    if (err) Alert.alert('Cannot rename', err);
    else setEditId(null);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{title}</Text>
      {items.map((it) =>
        editId === it.id ? (
          <View key={it.id} style={styles.row}>
            <TextInput style={[styles.input, styles.flex]} value={editName} onChangeText={setEditName} autoFocus />
            <Pressable onPress={saveEdit} style={styles.tap}><Text style={styles.link}>Save</Text></Pressable>
            <Pressable onPress={() => setEditId(null)} style={styles.tap}><Text style={styles.muted}>Cancel</Text></Pressable>
          </View>
        ) : (
          <View key={it.id} style={styles.row}>
            <Text style={[styles.name, styles.flex]}>{it.name}</Text>
            <Pressable onPress={() => { setEditId(it.id); setEditName(it.name); }} style={styles.tap}>
              <Text style={styles.link}>Rename</Text>
            </Pressable>
            <Pressable onPress={() => onDelete(it)} style={styles.tap}><Text style={styles.danger}>Delete</Text></Pressable>
          </View>
        ),
      )}
      <View style={styles.row}>
        <TextInput
          style={[styles.input, styles.flex]}
          value={newName}
          onChangeText={setNewName}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          onSubmitEditing={add}
        />
        <Pressable style={styles.addBtn} onPress={add}><Text style={styles.addText}>Add</Text></Pressable>
      </View>
    </View>
  );
}

export default function CategoriesScreen({ onBack }: { onBack: () => void }) {
  const [expense, setExpense] = useState<Category[]>([]);
  const [income, setIncome] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  const reload = useCallback(() => {
    setExpense(getCategories('expense'));
    setIncome(getCategories('income'));
    setAccounts(getAccounts());
  }, []);
  useFocusEffect(reload);

  const withReload = <A extends unknown[]>(fn: (...a: A) => string | null) =>
    (...a: A) => {
      const err = fn(...a);
      if (!err) reload();
      return err;
    };

  const confirmDelete = (what: string, uses: number, snapKind: SnapshotKind, id: number, remove: () => void) => {
    if (uses > 0) {
      Alert.alert(
        `Cannot delete ${what}`,
        `It is used by ${uses} ${uses === 1 ? 'entry or item' : 'entries or items'}. Delete or change those first, or rename it instead.`,
      );
      return;
    }
    const snap = takeSnapshot(snapKind, id);
    remove();
    reload();
    showToast(`Deleted ${what}`, { label: 'Undo', onPress: () => { restoreSnapshot(snap); reload(); } });
  };

  const catSection = (title: string, kind: Kind, items: Category[]) => (
    <Section
      title={title}
      items={items}
      placeholder="New category"
      onAdd={withReload((n: string) => addCategory(n, kind))}
      onRename={withReload(renameCategory)}
      onDelete={(it) => confirmDelete(it.name, categoryUseCount(it.id), 'category', it.id, () => deleteCategory(it.id))}
    />
  );

  return (
    <Shell title="Categories and accounts" onBack={onBack}>
      {catSection('Expense categories', 'expense', expense)}
      {catSection('Income categories', 'income', income)}
      <Section
        title="Accounts"
        items={accounts}
        placeholder="New account"
        onAdd={withReload(addAccount)}
        onRename={withReload(renameAccount)}
        onDelete={(it) => confirmDelete(it.name, accountUseCount(it.id), 'account', it.id, () => deleteAccount(it.id))}
      />
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tap: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  name: { fontSize: 16, color: colors.text },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  link: { color: colors.accent, fontWeight: '600' },
  muted: { color: colors.muted },
  danger: { color: colors.expense, fontWeight: '600' },
  addBtn: { backgroundColor: colors.accentFill, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11 },
  addText: { color: '#ffffff', fontWeight: '700' },
});
