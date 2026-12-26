import React, { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import Shell from '../components/Shell';
import { IconName } from '../components/Display';
import {
  Kind,
  accountUseCount,
  addAccount,
  addCategory,
  categorySubCount,
  categoryUseCount,
  deleteAccount,
  deleteCategory,
  getCategories,
  hasBudget,
  moveCategory,
  listAccountBalances,
  renameAccount,
  renameCategory,
  restoreSnapshot,
  takeSnapshot,
  SnapshotKind,
} from '../db';
import { rupees } from '../format';
import { showToast } from '../toast';
import { colorFor, colors, radius, tint } from '../theme';
import { tr } from '../i18n';

type Tab = 'expense' | 'income' | 'account';

interface Row { id: number; name: string; uses: number; balancePaise?: number; parentId?: number | null }

const TABS: { k: Tab; label: string; icon: IconName }[] = [
  { k: 'expense', label: tr('Expenses'), icon: 'arrow-up-circle-outline' },
  { k: 'income', label: tr('Income'), icon: 'arrow-down-circle-outline' },
  { k: 'account', label: tr('Accounts'), icon: 'wallet-outline' },
];

const HINTS: Record<Tab, { add: string; about: string }> = {
  expense: { add: 'New expense category', about: 'What you spend on. Pick one each time you add a spending entry.' },
  income: { add: 'New income category', about: 'Where your money comes from, like salary or rent received.' },
  account: { add: 'New account', about: 'Where the money sits: cash, a bank account, a card or a wallet.' },
};

// Icons for the names the app starts with and other common ones; anything else shows its first letter.
const ICONS: [RegExp, IconName][] = [
  [/food|grocer|restaurant|dining|meal/i, 'fast-food-outline'],
  [/transport|travel|fuel|petrol|taxi|cab|bus|train/i, 'car-outline'],
  [/rent|house|home/i, 'home-outline'],
  [/bill|electric|water|mobile|internet|recharge/i, 'receipt-outline'],
  [/shop|cloth/i, 'bag-handle-outline'],
  [/health|medic|doctor|hospital|pharma/i, 'medkit-outline'],
  [/educat|school|college|tuition|course/i, 'school-outline'],
  [/entertain|movie|film|fun|game/i, 'film-outline'],
  [/emi|debt|loan/i, 'trending-down-outline'],
  [/saving|invest|fund|deposit/i, 'leaf-outline'],
  [/gift|donat/i, 'gift-outline'],
  [/salary|wage|pay ?check|job/i, 'briefcase-outline'],
  [/business|freelanc/i, 'storefront-outline'],
  [/interest|dividend/i, 'stats-chart-outline'],
  [/bank/i, 'business-outline'],
  [/cash/i, 'cash-outline'],
  [/card|credit/i, 'card-outline'],
  [/upi|wallet|gpay|phonepe|paytm/i, 'phone-portrait-outline'],
];

function iconFor(name: string): IconName | null {
  return ICONS.find(([re]) => re.test(name))?.[1] ?? null;
}

function Badge({ name, small }: { name: string; small?: boolean }) {
  const color = colorFor(name);
  const icon = iconFor(name);
  return (
    <View style={[styles.badge, small && styles.badgeSmall, { backgroundColor: tint(color, 0.14) }]}>
      {icon ? (
        <Ionicons name={icon} size={small ? 16 : 20} color={color} />
      ) : (
        <Text style={[styles.badgeLetter, small && styles.badgeLetterSmall, { color }]}>{name.charAt(0).toUpperCase()}</Text>
      )}
    </View>
  );
}

function RoundButton(props: { icon: IconName; color: string; label: string; onPress: () => void; faded?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: tint(props.color, props.faded ? 0.06 : 0.12) }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      hitSlop={4}
    >
      <Ionicons name={props.icon} size={18} color={props.faded ? colors.muted : props.color} />
    </Pressable>
  );
}

function ItemRow(props: {
  row: Row;
  tab: Tab;
  last: boolean;
  onRename: (name: string) => string | null;
  onDelete: () => void;
  sub?: boolean; // a sub-category, shown indented under its main category
  subCount?: number;
  expanded?: boolean;
  onToggle?: () => void; // main categories: show or hide the sub-categories
  onMove?: () => void; // categories only: put it under another main category, or make it a main one
}) {
  const { row, tab, last, sub: isSub } = props;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(row.name);

  const save = () => {
    if (name.trim() === row.name) { setEditing(false); return; }
    const err = props.onRename(name);
    if (err) Alert.alert(tr('Cannot rename'), err);
    else setEditing(false);
  };

  const used = row.uses === 0 ? 'Not used yet' : `Used in ${row.uses} ${row.uses === 1 ? 'entry' : 'entries'}`;
  const subs = props.subCount ? `${props.subCount} sub-categor${props.subCount === 1 ? 'y' : 'ies'}` : '';
  const sub = subs ? `${subs} · ${used}` : used;
  const blocked = row.uses > 0 || !!props.subCount;
  const onPressName = props.onToggle ?? (() => setEditing(true));

  return (
    <View style={[styles.row, isSub && styles.subRow, !last && styles.rowLine]}>
      {isSub ? <View style={styles.branch} /> : null}
      <Badge name={editing ? name || row.name : row.name} small={isSub} />
      {editing ? (
        <>
          <TextInput
            style={[styles.input, styles.flex]}
            value={name}
            onChangeText={setName}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={save}
            accessibilityLabel={tr('New name for {name}', { name: row.name })}
          />
          <RoundButton icon="checkmark" color={colors.income} label={tr('Save name')} onPress={save} />
          <RoundButton icon="close" color={colors.muted} label={tr('Cancel')} onPress={() => { setName(row.name); setEditing(false); }} />
        </>
      ) : (
        <>
          <Pressable
            style={[styles.flex, styles.nameWrap]}
            onPress={onPressName}
            accessibilityRole="button"
            accessibilityLabel={props.onToggle ? tr('{v} sub-categories of {name}', { v: props.expanded ? tr('Hide') : tr('Show'), name: row.name }) : tr('Rename {name}', { name: row.name })}
          >
            <View style={styles.flex}>
              <Text style={[styles.name, isSub && styles.subName]} numberOfLines={1}>{row.name}</Text>
            <Text style={styles.sub} numberOfLines={2}>
              {tab === 'account' && row.balancePaise !== undefined ? (
                <Text style={[styles.balance, row.balancePaise < 0 && { color: colors.expense }]}>{rupees(row.balancePaise)}  ·  </Text>
              ) : null}
              {sub}
            </Text>
            </View>
            {props.onToggle ? (
              <Ionicons name={props.expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
            ) : null}
          </Pressable>
          <View style={styles.buttons}>
            {props.onMove ? <RoundButton icon="swap-vertical" color={colors.income} label={tr('Move {name}', { name: row.name })} onPress={props.onMove} /> : null}
            <RoundButton icon="pencil" color={colors.accent} label={tr('Rename {name}', { name: row.name })} onPress={() => setEditing(true)} />
            <RoundButton
              icon={blocked ? 'lock-closed-outline' : 'trash-outline'}
              color={colors.expense}
              label={blocked ? tr('{name} is in use', { name: row.name }) : tr('Delete {name}', { name: row.name })}
              onPress={props.onDelete}
              faded={blocked}
            />
          </View>
        </>
      )}
    </View>
  );
}

// Bottom sheet listing where a category can go: under one of the other main categories, or (for a
// sub-category) back to being a main category.
function MoveSheet(props: { row: Row | null; mains: Row[]; subCountOf: (id: number) => number; onPick: (parentId: number | null) => void; onClose: () => void }) {
  const { row } = props;
  const targets = row ? props.mains.filter((m) => m.id !== row.id && m.id !== row.parentId) : [];
  return (
    <Modal visible={!!row} transparent animationType="slide" onRequestClose={props.onClose}>
      <Pressable style={styles.backdrop} onPress={props.onClose} accessibilityLabel={tr('Close')} />
      {row ? (
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>{tr('Move {name}', { name: row.name })}</Text>
          <Text style={styles.sheetSub}>
            {row.uses > 0 ? tr('Its {uses} {v} with it.', { uses: row.uses, v: row.uses === 1 ? tr('entry moves') : tr('entries move') }) : tr('Pick where it should go.')}
          </Text>
          <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
            {row.parentId ? (
              <Pressable style={({ pressed }) => [styles.option, pressed && styles.pressed]} onPress={() => props.onPick(null)} accessibilityRole="button">
                <View style={[styles.badge, { backgroundColor: tint(colors.income, 0.14) }]}>
                  <Ionicons name="arrow-up-circle-outline" size={22} color={colors.income} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name}>{tr('Make it a main category')}</Text>
                  <Text style={styles.sub}>{tr('It will stand on its own in the list')}</Text>
                </View>
              </Pressable>
            ) : null}
            <Text style={styles.sheetGroup}>{tr('Put it under')}</Text>
            {targets.length === 0 ? <Text style={styles.sub}>{tr('There is no other main category yet.')}</Text> : null}
            {targets.map((m) => {
              const n = props.subCountOf(m.id);
              return (
                <Pressable key={m.id} style={({ pressed }) => [styles.option, pressed && styles.pressed]} onPress={() => props.onPick(m.id)} accessibilityRole="button" accessibilityLabel={tr('Move under {name}', { name: m.name })}>
                  <Badge name={m.name} />
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>{m.name}</Text>
                    <Text style={styles.sub}>{n ? tr('{n} sub-categor{v}', { n: n, v: n === 1 ? 'y' : 'ies' }) : tr('No sub-categories yet')}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable style={styles.sheetCancel} onPress={props.onClose} accessibilityRole="button">
            <Text style={styles.sheetCancelText}>{tr('Cancel')}</Text>
          </Pressable>
        </View>
      ) : null}
    </Modal>
  );
}

function AddSub(props: { mainName: string; onAdd: (name: string) => string | null }) {
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    const err = props.onAdd(name);
    if (err) Alert.alert(tr('Cannot add'), err);
    else setName('');
  };
  return (
    <View style={[styles.row, styles.subRow, styles.rowLine]}>
      <View style={styles.branch} />
      <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
      <TextInput
        style={[styles.subInput, styles.flex]}
        value={name}
        onChangeText={setName}
        placeholder={tr('New sub-category')}
        placeholderTextColor={colors.muted}
        returnKeyType="done"
        onSubmitEditing={add}
        maxLength={40}
      />
      <Pressable
        style={[styles.subAdd, !name.trim() && styles.addBtnOff]}
        onPress={add}
        disabled={!name.trim()}
        accessibilityRole="button"
        accessibilityLabel={tr('Add sub-category to {mainName}', { mainName: props.mainName })}
      >
        <Text style={styles.subAddText}>{tr('Add')}</Text>
      </Pressable>
    </View>
  );
}

export default function CategoriesScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('expense');
  const [rows, setRows] = useState<Record<Tab, Row[]>>({ expense: [], income: [], account: [] });
  const [newName, setNewName] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [moving, setMoving] = useState<Row | null>(null);
  const toggle = (id: number) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const reload = useCallback(() => {
    const cats = (kind: Kind) => getCategories(kind).map((c) => ({ id: c.id, name: c.name, uses: categoryUseCount(c.id), parentId: c.parentId }));
    setRows({
      expense: cats('expense'),
      income: cats('income'),
      account: listAccountBalances().map((a) => ({ id: a.id, name: a.name, uses: accountUseCount(a.id), balancePaise: a.balancePaise })),
    });
  }, []);
  useFocusEffect(reload);

  const items = rows[tab];
  const mains = items.filter((r) => !r.parentId);
  const subsOf = (id: number) => items.filter((r) => r.parentId === id);
  const mainCount = (k: Tab) => rows[k].filter((r) => !r.parentId).length;
  const isAccount = tab === 'account';
  const what = isAccount ? tr('account') : tr('category');

  const add = () => {
    if (!newName.trim()) return;
    const err = isAccount ? addAccount(newName) : addCategory(newName, tab);
    if (err) { Alert.alert(tr('Cannot add'), err); return; }
    showToast(tr('Added {trim}', { trim: newName.trim() }));
    setNewName('');
    reload();
  };

  const rename = (id: number) => (name: string) => {
    const err = isAccount ? renameAccount(id, name) : renameCategory(id, name);
    if (!err) reload();
    return err;
  };

  const addSub = (parentId: number) => (name: string) => {
    if (isAccount) return null;
    const err = addCategory(name, tab, parentId);
    if (!err) {
      showToast(tr('Added {trim}', { trim: name.trim() }));
      reload();
    }
    return err;
  };

  const startMove = (row: Row) => {
    const n = subsOf(row.id).length;
    if (n > 0) {
      Alert.alert(
        tr('{name} has sub-categories', { name: row.name }),
        tr('Only a category without its own sub-categories can go under another one. Move or delete its {n} sub-categor{v} first.', { n: n, v: n === 1 ? 'y' : 'ies' }),
      );
      return;
    }
    setMoving(row);
  };

  const doMove = (row: Row, parentId: number | null) => {
    const err = moveCategory(row.id, parentId);
    if (err) {
      Alert.alert(tr('Cannot move'), err);
      return;
    }
    const target = parentId === null ? null : mains.find((m) => m.id === parentId);
    if (target) setOpen((o) => new Set(o).add(target.id));
    reload();
    showToast(target ? tr('Moved {name} under {name2}', { name: row.name, name2: target.name }) : tr('{name} is now a main category', { name: row.name }));
  };

  const pickMove = (parentId: number | null) => {
    const row = moving;
    setMoving(null);
    if (!row) return;
    if (parentId !== null && !row.parentId && hasBudget(row.id)) {
      const target = mains.find((m) => m.id === parentId)?.name ?? 'it';
      Alert.alert(
        tr('Move {name} under {target}?', { name: row.name, target: target }),
        tr('{name} has a monthly budget. Budgets are set on main categories, so it will be removed; its spending will count towards {target}\'s budget instead.', { name: row.name, target: target }),
        [
          { text: tr('Cancel'), style: 'cancel' },
          { text: tr('Move'), onPress: () => doMove(row, parentId) },
        ],
      );
      return;
    }
    doMove(row, parentId);
  };

  const remove = (row: Row) => {
    const subCount = isAccount ? 0 : categorySubCount(row.id);
    if (subCount > 0) {
      Alert.alert(
        tr('{name} has sub-categories', { name: row.name }),
        tr('Delete or move its {subCount} sub-categor{v} first. You can also rename it.', { subCount: subCount, v: subCount === 1 ? 'y' : 'ies' }),
      );
      return;
    }
    if (row.uses > 0) {
      Alert.alert(
        tr('{name} is in use', { name: row.name }),
        tr('It is used by {uses} {v}, so it cannot be deleted. You can rename it, or change those entries first.', { uses: row.uses, v: row.uses === 1 ? tr('entry or item') : tr('entries or items') }),
      );
      return;
    }
    Alert.alert(tr('Delete {name}?', { name: row.name }), tr('This {what} is not used anywhere. You can undo right after.', { what: what }), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Delete'),
        style: 'destructive',
        onPress: () => {
          const kind: SnapshotKind = isAccount ? 'account' : 'category';
          const snap = takeSnapshot(kind, row.id);
          if (isAccount) deleteAccount(row.id);
          else deleteCategory(row.id);
          reload();
          showToast(tr('Deleted {name}', { name: row.name }), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
        },
      },
    ]);
  };

  return (
    <Shell title={tr('Categories and accounts')} onBack={onBack}>
      <View style={styles.segment}>
        {TABS.map(({ k, label, icon }) => {
          const on = tab === k;
          return (
            <Pressable
              key={k}
              style={[styles.segBtn, on && styles.segOn]}
              onPress={() => { setTab(k); setNewName(''); }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Ionicons name={icon} size={18} color={on ? colors.accent : colors.muted} />
              <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>{label}</Text>
              <View style={[styles.count, on && styles.countOn]}>
                <Text style={[styles.countText, on && styles.countTextOn]}>{mainCount(k)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.about}>{HINTS[tab].about}</Text>

      <View style={styles.addCard}>
        <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
        <TextInput
          style={styles.addInput}
          value={newName}
          onChangeText={setNewName}
          placeholder={HINTS[tab].add}
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          onSubmitEditing={add}
          maxLength={40}
        />
        <Pressable
          style={[styles.addBtn, !newName.trim() && styles.addBtnOff]}
          onPress={add}
          disabled={!newName.trim()}
          accessibilityRole="button"
          accessibilityLabel={tr('Add {what}', { what: what })}
        >
          <Text style={styles.addText}>{tr('Add')}</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {mains.length === 0 ? (
          <Text style={styles.empty}>{tr('Nothing here yet. Add one above.')}</Text>
        ) : (
          mains.map((r, i) => {
            const subs = subsOf(r.id);
            const expanded = open.has(r.id);
            const last = i === mains.length - 1;
            return (
              <View key={`${tab}-${r.id}`}>
                <ItemRow
                  key={`${r.id}-${r.name}`}
                  row={r}
                  tab={tab}
                  last={last && !expanded}
                  onRename={rename(r.id)}
                  onDelete={() => remove(r)}
                  subCount={isAccount ? undefined : subs.length}
                  expanded={expanded}
                  onToggle={isAccount ? undefined : () => toggle(r.id)}
                  onMove={isAccount ? undefined : () => startMove(r)}
                />
                {expanded ? (
                  <View style={[styles.subList, last && styles.subListLast]}>
                    {subs.map((sr) => (
                      <ItemRow
                        key={`${sr.id}-${sr.name}`}
                        row={sr}
                        tab={tab}
                        last={false}
                        sub
                        onRename={rename(sr.id)}
                        onDelete={() => remove(sr)}
                        onMove={() => startMove(sr)}
                      />
                    ))}
                    <AddSub mainName={r.name} onAdd={addSub(r.id)} />
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </View>

      <View style={styles.tip}>
        <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
        <Text style={styles.tipText}>
          {isAccount
            ? tr('Tap a name or the pencil to rename it. A lock means it is used by entries, so it cannot be deleted; renaming keeps all those entries.')
            : tr('Tap a category to see its sub-categories and add new ones, like Movies under Entertainment. The arrows move a category under another one (or back out). The pencil renames. A lock means it is in use, so it cannot be deleted.')}
        </Text>
      </View>
      <MoveSheet row={moving} mains={mains} subCountOf={(id) => subsOf(id).length} onPick={pickMove} onClose={() => setMoving(null)} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  segment: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: 14, padding: 3 },
  segBtn: { flex: 1, minHeight: 56, borderRadius: 11, alignItems: 'center', justifyContent: 'center', gap: 2, flexDirection: 'column' },
  segOn: { backgroundColor: colors.card, elevation: 1 },
  segText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.accent },
  count: { position: 'absolute', top: 5, right: 8, minWidth: 20, paddingHorizontal: 5, height: 18, borderRadius: 9, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  countOn: { backgroundColor: tint(colors.accent, 0.14) },
  countText: { fontSize: 11, fontWeight: '700', color: colors.muted },
  countTextOn: { color: colors.accent },
  about: { fontSize: 13, color: colors.muted, lineHeight: 18, paddingHorizontal: 4 },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius + 4,
    paddingLeft: 14,
    padding: 6,
    borderWidth: 1.5,
    borderColor: tint(colors.accent, 0.35),
    borderStyle: 'dashed',
  },
  addInput: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10 },
  addBtn: { backgroundColor: colors.accentFill, borderRadius: radius, paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  addBtnOff: { opacity: 0.45 },
  addText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  list: { backgroundColor: colors.card, borderRadius: radius + 4, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  badge: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  badgeLetter: { fontSize: 18, fontWeight: '800' },
  badgeSmall: { width: 32, height: 32, borderRadius: 10 },
  badgeLetterSmall: { fontSize: 14 },
  nameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subName: { fontSize: 15, fontWeight: '500' },
  subRow: { paddingVertical: 8, paddingLeft: 8 },
  branch: { width: 2, alignSelf: 'stretch', backgroundColor: tint(colors.accent, 0.25), borderRadius: 1, marginVertical: -8 },
  subList: { backgroundColor: tint(colors.accent, 0.04), marginHorizontal: -14, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  subListLast: { borderBottomWidth: 0, borderBottomLeftRadius: radius + 4, borderBottomRightRadius: radius + 4 },
  subInput: { fontSize: 15, color: colors.text, paddingVertical: 8 },
  subAdd: { backgroundColor: colors.accentFill, borderRadius: radius - 2, paddingHorizontal: 14, minHeight: 38, justifyContent: 'center' },
  subAddText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  balance: { fontWeight: '700', color: colors.text },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', gap: 6 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingBottom: 20, paddingTop: 8, maxHeight: '75%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sheetSub: { fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: 8 },
  sheetList: { flexGrow: 0 },
  sheetListContent: { paddingBottom: 6 },
  sheetGroup: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 10, marginBottom: 2 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderRadius: radius },
  sheetCancel: { marginTop: 8, minHeight: 48, borderRadius: radius, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  sheetCancelText: { fontSize: 16, fontWeight: '700', color: colors.text },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.accent },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 24 },
  tip: { flexDirection: 'row', gap: 6, paddingHorizontal: 4, alignItems: 'flex-start' },
  tipText: { flex: 1, fontSize: 12, color: colors.muted, lineHeight: 17 },
});
