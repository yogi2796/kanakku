import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import EmptyState from '../components/EmptyState';
import Fab from '../components/Fab';
import SwipeRow from '../components/SwipeRow';
import { Ionicons } from '@expo/vector-icons';
import { LetterBubble, MonthSwitcher } from '../components/Display';
import { Kind, Txn, deleteTransaction, duplicateTransaction, listTransactions } from '../db';
import { currentMonth, dayLabel, rupees, todayIso } from '../format';
import { tick } from '../haptics';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import EditEntryScreen from './EditEntryScreen';

type KindFilter = 'all' | Kind;
const UNDO_MS = 4500;
const KINDS: { k: KindFilter; label: string }[] = [
  { k: 'all', label: 'All' },
  { k: 'expense', label: 'Expenses' },
  { k: 'income', label: 'Income' },
];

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

  // Each day gets a heading with what was spent that day.
  const daySpent = new Map<string, number>();
  for (const t of shown) if (t.kind === 'expense') daySpent.set(t.date, (daySpent.get(t.date) ?? 0) + t.amountPaise);
  const today = todayIso();
  const nowMonth = currentMonth();

  const header = (
    <View style={styles.header}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search category, note, account or amount"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <MonthSwitcher
        month={month ?? nowMonth}
        home={nowMonth}
        onChange={setMonth}
        label={month ? undefined : 'All time'}
        hint={month ? undefined : 'Tap to go to this month'}
      />

      <View style={styles.filterRow}>
        <View style={styles.segment}>
          {KINDS.map(({ k, label }) => (
            <Pressable
              key={k}
              style={[styles.segBtn, kind === k && styles.segOn]}
              onPress={() => setKind(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === k }}
            >
              <Text style={[styles.segText, kind === k && styles.segTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          style={[styles.allTime, month === null && styles.allTimeOn]}
          onPress={() => setMonth(month === null ? nowMonth : null)}
          accessibilityRole="button"
          accessibilityState={{ selected: month === null }}
        >
          <Ionicons name="infinite" size={16} color={month === null ? '#ffffff' : colors.text} />
          <Text style={[styles.segText, month === null && styles.segTextOn]}>All time</Text>
        </Pressable>
      </View>

      <View style={styles.strip}>
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Entries</Text>
          <Text style={styles.stripValue}>{shown.length}</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Income</Text>
          <Text style={[styles.stripValue, { color: colors.income }]} numberOfLines={1} adjustsFontSizeToFit>{rupees(totals.income)}</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>Spent</Text>
          <Text style={[styles.stripValue, { color: colors.expense }]} numberOfLines={1} adjustsFontSizeToFit>{rupees(totals.spent)}</Text>
        </View>
      </View>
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
        renderItem={({ item: t, index }) => {
          const newDay = index === 0 || shown[index - 1].date !== t.date;
          const spentToday = daySpent.get(t.date) ?? 0;
          const meta = [t.accountName, t.note, t.tag ? `#${t.tag}` : ''].filter(Boolean).join(' · ');
          return (
            <View>
              {newDay ? (
                <View style={styles.dayHead}>
                  <Text style={styles.dayText}>{dayLabel(t.date, today)}</Text>
                  {spentToday > 0 ? <Text style={styles.dayTotal}>-{rupees(spentToday)}</Text> : null}
                </View>
              ) : null}
              <SwipeRow onDelete={() => swipeDelete(t)}>
                <Pressable style={styles.row} onPress={() => setEditing(t)} onLongPress={() => confirmDelete(t)}>
                  <LetterBubble name={t.categoryName} />
                  <View style={styles.left}>
                    <Text style={styles.cat} numberOfLines={1}>{t.categoryName}</Text>
                    <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
                  </View>
                  <Text style={[styles.amt, { color: t.kind === 'income' ? colors.income : colors.text }]}>
                    {t.kind === 'income' ? '+' : '-'}
                    {rupees(t.amountPaise)}
                  </Text>
                </Pressable>
              </SwipeRow>
            </View>
          );
        }}
        ListFooterComponent={shown.length ? <Text style={styles.hint}>Tap to edit. Swipe left to delete. Long-press for more.</Text> : undefined}
      />
      <Fab />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 100 },
  header: { gap: 12, marginBottom: 4 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  search: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 12 },
  filterRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  segment: { flex: 1, flexDirection: 'row', backgroundColor: colors.line, borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, minHeight: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.card, elevation: 1 },
  segText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.text },
  allTime: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.line },
  allTimeOn: { backgroundColor: colors.accentFill },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  stripCell: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 6 },
  stripDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: colors.line },
  stripLabel: { fontSize: 12, color: colors.muted },
  stripValue: { fontSize: 16, fontWeight: '700', color: colors.text },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, marginBottom: 6, paddingHorizontal: 4 },
  dayText: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  dayTotal: { fontSize: 13, fontWeight: '600', color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  left: { flex: 1, gap: 3 },
  cat: { fontSize: 15, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  amt: { fontSize: 15, fontWeight: '700' },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 12 },
});
