import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import EmptyState from '../components/EmptyState';
import Fab from '../components/Fab';
import SwipeRow from '../components/SwipeRow';
import { Chip } from '../components/ui';
import { Kind, Txn, deleteTransaction, duplicateTransaction, listTransactions } from '../db';
import { currentMonth, monthLabel, rupees, todayIso } from '../format';
import { tick } from '../haptics';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import EditEntryScreen from './EditEntryScreen';

function shift(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

type KindFilter = 'all' | Kind;
const UNDO_MS = 4500;

export default function ListScreen() {
  const navigation = useNavigation();
  const [items, setItems] = useState<Txn[]>([]);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState<string | null>(currentMonth());
  const [kind, setKind] = useState<KindFilter>('all');
  const [hiddenId, setHiddenId] = useState<number | null>(null);
  const pending = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  const reload = useCallback(() => setItems(listTransactions()), []);
  useFocusEffect(reload);

  // A swiped row disappears at once but is only deleted after the Undo window, or when you leave the screen.
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    deleteTransaction(p.id);
    setHiddenId(null);
    reload();
  }, [reload]);

  useFocusEffect(useCallback(() => flush, [flush]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') flush();
    });
    return () => sub.remove();
  }, [flush]);

  const swipeDelete = (t: Txn) => {
    flush();
    tick();
    setHiddenId(t.id);
    pending.current = { id: t.id, timer: setTimeout(flush, UNDO_MS) };
    showToast(`Deleted ${t.categoryName} ${rupees(t.amountPaise)}`, {
      label: 'Undo',
      onPress: () => {
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = null;
        setHiddenId(null);
      },
    });
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((t) => {
      if (t.id === hiddenId) return false;
      if (month && !t.date.startsWith(month)) return false;
      if (kind !== 'all' && t.kind !== kind) return false;
      if (!q) return true;
      return [t.categoryName, t.accountName, t.note, t.tag, t.date, String(t.amountPaise / 100)].some((f) => f.toLowerCase().includes(q));
    });
  }, [items, query, month, kind, hiddenId]);

  const totals = useMemo(() => {
    let income = 0;
    let spent = 0;
    for (const t of shown) {
      if (t.kind === 'income') income += t.amountPaise;
      else spent += t.amountPaise;
    }
    return { income, spent };
  }, [shown]);

  const confirmDelete = (t: Txn) => {
    Alert.alert(`${t.categoryName}, ${rupees(t.amountPaise)}`, `${t.date}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Copy to today', onPress: () => { duplicateTransaction(t.id, todayIso()); showToast('Copied to today'); reload(); } },
      { text: 'Delete', style: 'destructive', onPress: () => swipeDelete(t) },
    ]);
  };

  if (editing) {
    return (
      <EditEntryScreen
        key={editing.id}
        txn={editing}
        onDone={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }

  const header = (
    <View style={styles.header}>
      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Search category, note, account or amount"
        placeholderTextColor={colors.muted}
        returnKeyType="search"
      />
      <View style={styles.monthRow}>
        <Pressable onPress={() => setMonth(shift(month ?? currentMonth(), -1))} style={styles.arrowBtn} accessibilityLabel="Previous month"><Text style={styles.arrow}>‹</Text></Pressable>
        <Text style={styles.monthText}>{month ? monthLabel(month) : 'All time'}</Text>
        <Pressable onPress={() => setMonth(shift(month ?? currentMonth(), 1))} style={styles.arrowBtn} accessibilityLabel="Next month"><Text style={styles.arrow}>›</Text></Pressable>
        <Chip label="All time" selected={month === null} onPress={() => setMonth(month === null ? currentMonth() : null)} />
      </View>
      <View style={styles.chips}>
        {(['all', 'expense', 'income'] as KindFilter[]).map((k) => (
          <Chip key={k} label={k === 'all' ? 'All' : k === 'expense' ? 'Expenses' : 'Income'} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <Text style={styles.totals}>
        {shown.length} {shown.length === 1 ? 'entry' : 'entries'} · Income {rupees(totals.income)} · Spent {rupees(totals.spent)}
      </Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        style={styles.screen}
        contentContainerStyle={styles.content}
        data={shown}
        keyExtractor={(t) => String(t.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={
          items.length === 0 ? (
            <EmptyState
              icon="receipt-outline"
              title="No entries yet"
              text="Record your first income or expense and it will show up here."
              buttonLabel="Add your first entry"
              onPress={() => navigation.navigate('Add' as never)}
            />
          ) : (
            <EmptyState
              icon="search-outline"
              title="No entries match"
              text="Try a different month, type or search word."
              buttonLabel="Clear filters"
              onPress={() => {
                setQuery('');
                setKind('all');
                setMonth(null);
              }}
            />
          )
        }
        renderItem={({ item: t }) => (
          <SwipeRow onDelete={() => swipeDelete(t)}>
            <Pressable style={styles.row} onPress={() => setEditing(t)} onLongPress={() => confirmDelete(t)}>
              <View style={styles.left}>
                <Text style={styles.cat}>{t.categoryName}</Text>
                <Text style={styles.meta}>
                  {t.date} · {t.accountName}
                  {t.note ? ` · ${t.note}` : ''}
                  {t.tag ? ` · #${t.tag}` : ''}
                </Text>
              </View>
              <Text style={[styles.amt, { color: t.kind === 'income' ? colors.income : colors.expense }]}>
                {t.kind === 'income' ? '+' : '-'}
                {rupees(t.amountPaise)}
              </Text>
            </Pressable>
          </SwipeRow>
        )}
        ListFooterComponent={shown.length ? <Text style={styles.hint}>Tap to edit. Swipe left to delete.</Text> : undefined}
      />
      <Fab />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 96 },
  header: { gap: 10, marginBottom: 4 },
  search: { fontSize: 15, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 10 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  arrowBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrow: { fontSize: 28, color: colors.accent, fontWeight: '700' },
  monthText: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.text },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  totals: { fontSize: 12, color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: 14,
    gap: 12,
  },
  left: { flex: 1, gap: 3 },
  cat: { fontSize: 16, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  amt: { fontSize: 16, fontWeight: '700' },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 8 },
});
