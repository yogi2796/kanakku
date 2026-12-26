import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import EmptyState from '../components/EmptyState';
import { confirmDelete as confirmDeleteFn } from '../confirm';
import Fab from '../components/Fab';
import { CalendarView, EntryRow, Timeline, groupByDay } from '../components/EntryViews';
import { Ionicons } from '@expo/vector-icons';
import { MonthSwitcher } from '../components/Display';
import { Kind, Txn, deleteTransaction, duplicateTransaction, getSetting, listTransactions, setSetting } from '../db';
import { currentMonth, dayLabel, rupees, todayIso } from '../format';
import { tick } from '../haptics';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import EditEntryScreen from './EditEntryScreen';
import { tr } from '../i18n';

type KindFilter = 'all' | Kind;
type View3 = 'list' | 'timeline' | 'calendar';
const VIEWS: { k: View3; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { k: 'list', label: tr('List'), icon: 'list-outline' },
  { k: 'timeline', label: tr('Timeline'), icon: 'git-commit-outline' },
  { k: 'calendar', label: tr('Calendar'), icon: 'calendar-outline' },
];
const VIEW_KEY = 'entries_view';
const UNDO_MS = 4500;
const KINDS: { k: KindFilter; label: string }[] = [
  { k: 'all', label: tr('All') },
  { k: 'expense', label: tr('Expenses') },
  { k: 'income', label: tr('Income') },
];

export default function ListScreen() {
  const navigation = useNavigation();
  const [items, setItems] = useState<Txn[]>([]);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState<string | null>(currentMonth());
  const [kind, setKind] = useState<KindFilter>('all');
  const [hiddenId, setHiddenId] = useState<number | null>(null);
  const [view, setView] = useState<View3>(() => {
    const v = getSetting(VIEW_KEY);
    return v === 'timeline' || v === 'calendar' ? v : 'list';
  });
  const [picked, setPicked] = useState<string | null>(null); // the calendar's chosen day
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
    showToast(tr('Deleted {categoryName} {amountPaise}', { categoryName: t.categoryName, amountPaise: rupees(t.amountPaise) }), {
      label: tr('Undo'),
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
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Copy to today'), onPress: () => { duplicateTransaction(t.id, todayIso()); showToast(tr('Copied to today')); reload(); } },
      {
        text: tr('Delete'),
        style: 'destructive',
        onPress: () => confirmDeleteFn(`Delete ${t.categoryName}, ${rupees(t.amountPaise)}?`, 'You can undo right after.', () => swipeDelete(t)),
      },
    ]);
  };

  const pickView = (v: View3) => {
    setView(v);
    setSetting(VIEW_KEY, v);
    if (v === 'calendar' && month === null) setMonth(currentMonth()); // a calendar shows one month
  };

  // The calendar starts on today in this month, else on the latest day with entries, else on the 1st.
  const calMonth = month ?? currentMonth();
  const calDay = useMemo(() => {
    if (picked && picked.startsWith(calMonth)) return picked;
    const t = todayIso();
    if (t.startsWith(calMonth)) return t;
    return shown.find((x) => x.date.startsWith(calMonth))?.date ?? `${calMonth}-01`;
  }, [picked, calMonth, shown]);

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
      <View style={styles.viewSwitch}>
        {VIEWS.map(({ k, label, icon }) => {
          const on = view === k;
          return (
            <Pressable
              key={k}
              style={[styles.viewBtn, on && styles.viewOn]}
              onPress={() => pickView(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Ionicons name={icon} size={17} color={on ? '#ffffff' : colors.muted} />
              <Text style={[styles.viewText, on && styles.viewTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder={tr('Search category, note, account or amount')}
          placeholderTextColor={colors.muted}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel={tr('Clear search')}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <MonthSwitcher
        month={month ?? nowMonth}
        home={nowMonth}
        onChange={setMonth}
        label={month ? undefined : tr('All time')}
        hint={month ? undefined : tr('Tap to go to this month')}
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
              <Text style={[styles.segText, kind === k && styles.segTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {view === 'calendar' ? null : (
        <Pressable
          style={[styles.allTime, month === null && styles.allTimeOn]}
          onPress={() => setMonth(month === null ? nowMonth : null)}
          accessibilityRole="button"
          accessibilityState={{ selected: month === null }}
        >
          <Ionicons name="infinite" size={16} color={month === null ? '#ffffff' : colors.text} />
          <Text style={[styles.segText, month === null && styles.segTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{tr('All time')}</Text>
        </Pressable>
        )}
      </View>

      <View style={styles.strip}>
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>{tr('Entries')}</Text>
          <Text style={styles.stripValue}>{shown.length}</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>{tr('Income')}</Text>
          <Text style={[styles.stripValue, { color: colors.income }]} numberOfLines={1} adjustsFontSizeToFit>{rupees(totals.income)}</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCell}>
          <Text style={styles.stripLabel}>{tr('Spent')}</Text>
          <Text style={[styles.stripValue, { color: colors.expense }]} numberOfLines={1} adjustsFontSizeToFit>{rupees(totals.spent)}</Text>
        </View>
      </View>
    </View>
  );

  const emptyState =
    items.length === 0 ? (
      <EmptyState
        icon="receipt-outline"
        title={tr('No entries yet')}
        text={tr('Record your first income or expense and it will show up here.')}
        buttonLabel={tr('Add your first entry')}
        onPress={() => navigation.navigate('Add' as never)}
      />
    ) : (
      <EmptyState
        icon="search-outline"
        title={tr('No entries match')}
        text={tr('Try a different month, type or search word.')}
        buttonLabel={tr('Clear filters')}
        onPress={() => {
          setQuery('');
          setKind('all');
          setMonth(null);
        }}
      />
    );

  if (view !== 'list') {
    return (
      <View style={styles.screen}>
        <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {header}
          {view === 'timeline' ? (
            shown.length === 0 ? (
              emptyState
            ) : (
              <Timeline key={`${month}-${kind}-${query}`} days={groupByDay(shown)} today={today} onEdit={setEditing} onMore={confirmDelete} />
            )
          ) : (
            <CalendarView
              month={calMonth}
              items={shown}
              selected={calDay}
              today={today}
              onSelect={setPicked}
              onEdit={setEditing}
              onMore={confirmDelete}
              onDelete={swipeDelete}
            />
          )}
          {shown.length ? <Text style={styles.hint}>{tr('Tap an entry to edit it. Long-press for more.')}</Text> : null}
        </ScrollView>
        <Fab />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        style={styles.screen}
        contentContainerStyle={styles.content}
        data={shown}
        keyExtractor={(t) => String(t.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState}
        renderItem={({ item: t, index }) => {
          const newDay = index === 0 || shown[index - 1].date !== t.date;
          const spentToday = daySpent.get(t.date) ?? 0;
          return (
            <View>
              {newDay ? (
                <View style={styles.dayHead}>
                  <Text style={styles.dayText}>{dayLabel(t.date, today)}</Text>
                  {spentToday > 0 ? <Text style={styles.dayTotal}>-{rupees(spentToday)}</Text> : null}
                </View>
              ) : null}
              <EntryRow t={t} onPress={() => setEditing(t)} onLongPress={() => confirmDelete(t)} onDelete={() => swipeDelete(t)} />
            </View>
          );
        }}
        ListFooterComponent={shown.length ? <Text style={styles.hint}>{tr('Tap to edit. Swipe left to delete. Long-press for more.')}</Text> : undefined}
      />
      <Fab />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8, paddingBottom: 100 },
  header: { gap: 12, marginBottom: 4 },
  viewSwitch: { flexDirection: 'row', gap: 8 },
  viewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  viewOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  viewText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  viewTextOn: { color: '#ffffff' },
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
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 12 },
});
