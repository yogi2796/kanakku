import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Bill,
  BillInput,
  BillPayment,
  Category,
  addBill,
  deleteBill,
  getAccounts,
  getCategories,
  listBillPayments,
  listBills,
  payBill,
  restoreSnapshot,
  setBillActive,
  skipBill,
  takeSnapshot,
  undoBillPayment,
  updateBill,
} from '../db';
import { FREQS, PRESETS, billLook, daysBetween, dueText, freqInfo, perMonthPaise, perYearPaise } from '../bills';
import { dayLabel, monthShort, parseToPaise, rupees, todayIso } from '../format';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import { syncReminders } from '../reminders';
import { success } from '../haptics';
import BackHeader from '../components/BackHeader';
import AmountInput from '../components/AmountInput';
import CategoryPicker from '../components/CategoryPicker';
import DateField from '../components/DateField';
import EmptyState from '../components/EmptyState';
import { AddButton, IconBubble, Panel, SectionHeader, shared } from '../components/Display';
import { Button, Chip } from '../components/ui';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

type Sub = { t: 'list' } | { t: 'form'; id: number | null } | { t: 'detail'; id: number };
type Filter = 'all' | 'subscription' | 'bill';

const REMIND: { v: number; label: string }[] = [
  { v: -1, label: tr('Off') },
  { v: 0, label: tr('On the day') },
  { v: 1, label: tr('1 day before') },
  { v: 2, label: tr('2 days') },
  { v: 3, label: tr('3 days') },
  { v: 7, label: tr('A week') },
];

const shortDate = (iso: string) => dayLabel(iso, todayIso());
const refreshReminders = () => void syncReminders();
// "Due in 5 days · Thu, 31 Dec", but just "Due today" / "Due tomorrow" when the date would repeat it.
const dueLine = (due: string, today: string) => (Math.abs(daysBetween(today, due)) <= 1 ? dueText(due, today) : `${dueText(due, today)} · ${Number(due.slice(8, 10))} ${monthShort(due)}`);

export default function BillsScreen({ onBack }: { onBack: () => void }) {
  const [bills, setBills] = useState<Bill[]>(() => listBills());
  const [sub, setSub] = useState<Sub>({ t: 'list' });
  const [filter, setFilter] = useState<Filter>('all');
  const [paying, setPaying] = useState<Bill | null>(null);
  const reload = useCallback(() => setBills(listBills()), []);

  // The back button closes a form or detail first; on the list, Settings handles it.
  useEffect(() => {
    if (sub.t === 'list') return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setSub(sub.t === 'form' && sub.id !== null ? { t: 'detail', id: sub.id } : { t: 'list' });
      return true;
    });
    return () => h.remove();
  }, [sub]);

  const today = todayIso();

  const pay = (b: Bill, amountPaise: number, paidOn: string, accountId: number | null, addEntry: boolean) => {
    const r = payBill(b.id, amountPaise, paidOn, accountId, addEntry);
    if (typeof r === 'string') return Alert.alert(tr('Cannot mark paid'), r);
    success();
    setPaying(null);
    reload();
    refreshReminders();
    showToast(tr('Paid {name} {amountPaise}', { name: b.name, amountPaise: rupees(amountPaise) }), { label: tr('Undo'), onPress: () => { undoBillPayment(r); reload(); refreshReminders(); } });
  };

  const skip = (b: Bill) =>
    Alert.alert(tr('Skip {name} this time?', { name: b.name }), tr('Moves the due date from {shortDate} to the next one without paying.', { shortDate: shortDate(b.nextDue) }), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Skip'),
        onPress: () => {
          skipBill(b.id);
          reload();
          refreshReminders();
          const pid = listBillPayments(b.id)[0]?.id;
          showToast(tr('Skipped {name}', { name: b.name }), pid ? { label: tr('Undo'), onPress: () => { undoBillPayment(pid); reload(); refreshReminders(); } } : undefined);
        },
      },
    ]);

  const remove = (b: Bill) =>
    confirmDelete(tr('Delete {name}?', { name: b.name }), tr('Its payment history goes too. Expense entries it added stay in Entries. You can undo right after.'), () => {
      const snap = takeSnapshot('bill', b.id);
      deleteBill(b.id);
      setSub({ t: 'list' });
      reload();
      refreshReminders();
      showToast(tr('Deleted {name}', { name: b.name }), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); refreshReminders(); } });
    });

  const sheet = paying ? <PaySheet bill={paying} onClose={() => setPaying(null)} onPay={pay} /> : null;

  if (sub.t === 'form') {
    const b = sub.id === null ? null : (bills.find((x) => x.id === sub.id) ?? null);
    return (
      <BillForm
        key={sub.id ?? 'new'}
        bill={b}
        onCancel={() => setSub(b ? { t: 'detail', id: b.id } : { t: 'list' })}
        onSaved={(id) => {
          reload();
          refreshReminders();
          setSub({ t: 'detail', id });
        }}
      />
    );
  }

  if (sub.t === 'detail') {
    const b = bills.find((x) => x.id === sub.id);
    if (!b) return null;
    return (
      <>
        <BillDetail
          bill={b}
          today={today}
          onBack={() => setSub({ t: 'list' })}
          onEdit={() => setSub({ t: 'form', id: b.id })}
          onPay={() => setPaying(b)}
          onSkip={() => skip(b)}
          onToggle={() => { setBillActive(b.id, !b.active); reload(); refreshReminders(); }}
          onDelete={() => remove(b)}
          onUndo={(p) => { undoBillPayment(p.id); reload(); refreshReminders(); }}
        />
        {sheet}
      </>
    );
  }

  // ---- list ----
  const active = bills.filter((b) => b.active);
  const monthly = active.reduce((s, b) => s + perMonthPaise(b.amountPaise, b.freq), 0);
  const yearly = active.reduce((s, b) => s + perYearPaise(b.amountPaise, b.freq), 0);
  const subsMonthly = active.filter((b) => b.kind === 'subscription').reduce((s, b) => s + perMonthPaise(b.amountPaise, b.freq), 0);
  const shown = bills.filter((b) => filter === 'all' || b.kind === filter);
  const soon = todayPlus(today, 7);
  const groups: { key: string; title: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string; items: Bill[] }[] = [
    { key: 'over', title: tr('Overdue'), icon: 'alert-circle-outline', color: colors.expense, items: shown.filter((b) => b.active && b.nextDue < today) },
    { key: 'soon', title: tr('Due in the next 7 days'), icon: 'time-outline', color: '#f59e0b', items: shown.filter((b) => b.active && b.nextDue >= today && b.nextDue <= soon) },
    { key: 'later', title: tr('Later'), icon: 'calendar-outline', color: colors.accent, items: shown.filter((b) => b.active && b.nextDue > soon) },
    { key: 'paused', title: tr('Paused'), icon: 'pause-circle-outline', color: colors.muted, items: shown.filter((b) => !b.active) },
  ];
  const dueSoonTotal = active.filter((b) => b.nextDue <= soon).reduce((s, b) => s + b.amountPaise, 0);

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <BackHeader title={tr('Bills and subscriptions')} onBack={onBack} />

        <View style={shared.hero}>
          <Text style={shared.heroLabel}>{tr('Costs you each month')}</Text>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(monthly)}</Text>
          <Text style={shared.heroCaption}>{tr('{yearly} a year across {length} active {v}', { yearly: rupees(yearly), length: active.length, v: active.length === 1 ? 'item' : 'items' })}</Text>
          <View style={shared.statRow}>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="refresh-circle" size={18} color="#8b5cf6" /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>{tr('Subscriptions')}</Text>
                <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{tr('{subsMonthly}/mo', { subsMonthly: rupees(subsMonthly) })}</Text>
              </View>
            </View>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="time" size={16} color="#f59e0b" /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>{tr('Due in 7 days')}</Text>
                <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(dueSoonTotal)}</Text>
              </View>
            </View>
          </View>
        </View>

        {bills.length > 0 ? (
          <View style={styles.segment}>
            {(['all', 'subscription', 'bill'] as Filter[]).map((f) => (
              <Pressable key={f} style={[styles.segBtn, filter === f && styles.segOn]} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: filter === f }}>
                <Text style={[styles.segText, filter === f && styles.segTextOn]}>{f === 'all' ? tr('All') : f === 'subscription' ? tr('Subscriptions') : tr('Bills')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {groups.filter((g) => g.items.length).map((g) => (
          <View key={g.key} style={styles.group}>
            <SectionHeader icon={g.icon} color={g.color} title={g.title} right={g.key === 'paused' ? undefined : rupees(g.items.reduce((s, b) => s + b.amountPaise, 0))} />
            <Panel>
              {g.items.map((b, i) => (
                <BillRow key={b.id} bill={b} today={today} first={i === 0} onPress={() => setSub({ t: 'detail', id: b.id })} onPay={() => setPaying(b)} />
              ))}
            </Panel>
          </View>
        ))}

        {bills.length === 0 ? (
          <Panel>
            <EmptyState icon="receipt-outline" title={tr('No bills yet')} text={tr('Add your subscriptions and regular bills to see what they cost and get a reminder before each one is due.')} />
          </Panel>
        ) : shown.length === 0 ? (
          <Text style={styles.hint}>{tr('Nothing here yet.')}</Text>
        ) : null}

        <AddButton label={tr('Add a bill or subscription')} onPress={() => setSub({ t: 'form', id: null })} />
        <Text style={styles.hint}>
          {tr('Tap Pay when you pay: it adds the expense to Entries and moves the due date on. Turn on Bill reminder in Settings, then Reminders, to be told before each is due.')}</Text>
      </ScrollView>
      {sheet}
    </>
  );
}

function todayPlus(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function BillRow({ bill: b, today, first, onPress, onPay }: { bill: Bill; today: string; first: boolean; onPress: () => void; onPay: () => void }) {
  const look = billLook(b.name, b.kind);
  const overdue = b.active && b.nextDue < today;
  const soon = b.active && !overdue && b.nextDue <= todayPlus(today, 3);
  return (
    <Pressable style={[styles.billRow, !first && styles.rowLine]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${b.name}, ${rupees(b.amountPaise)}, ${dueText(b.nextDue, today)}`}>
      <IconBubble name={look.icon} color={b.active ? look.color : colors.muted} size={40} />
      <View style={styles.flex}>
        <Text style={styles.billName} numberOfLines={1}>{b.name}</Text>
        <Text style={[shared.rowSub, overdue && styles.overdue, soon && styles.soon]} numberOfLines={1}>
          {b.active ? dueLine(b.nextDue, today) : tr('Paused')}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.billAmt}>{b.variable ? '~' : ''}{rupees(b.amountPaise)}</Text>
        <Text style={shared.rowSub}>/{freqInfo(b.freq).short}</Text>
      </View>
      {b.active ? (
        <Pressable style={[styles.payBtn, overdue && { backgroundColor: colors.expense }]} onPress={onPay} accessibilityRole="button" accessibilityLabel={tr('Pay {name}', { name: b.name })} hitSlop={6}>
          <Text style={styles.payText}>{tr('Pay')}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function BillDetail(props: {
  bill: Bill; today: string;
  onBack: () => void; onEdit: () => void; onPay: () => void; onSkip: () => void; onToggle: () => void; onDelete: () => void;
  onUndo: (p: BillPayment) => void;
}) {
  const { bill: b, today } = props;
  const history = useMemo(() => listBillPayments(b.id), [b]);
  const look = billLook(b.name, b.kind);
  const paidTotal = history.filter((p) => !p.skipped).reduce((s, p) => s + p.amountPaise, 0);
  const overdue = b.active && b.nextDue < today;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title={b.name} onBack={props.onBack} />

      <View style={[styles.detailHero, { backgroundColor: tint(look.color, 0.12) }]}>
        <IconBubble name={look.icon} color={look.color} size={52} round />
        <Text style={styles.detailAmt}>{b.variable ? tr('About ') : ''}{rupees(b.amountPaise)}</Text>
        <Text style={styles.detailSub}>{freqInfo(b.freq).label} · {b.kind === 'subscription' ? tr('Subscription') : tr('Bill')}</Text>
        <View style={[styles.duePill, { backgroundColor: overdue ? colors.expense : b.active ? look.color : colors.muted }]}>
          <Text style={styles.duePillText}>{b.active ? dueLine(b.nextDue, today) : tr('Paused')}</Text>
        </View>
      </View>

      {b.active ? (
        <View style={styles.actionRow}>
          <Pressable style={[styles.bigBtn, { backgroundColor: colors.accentFill }]} onPress={props.onPay} accessibilityRole="button">
            <Ionicons name="checkmark-circle" size={20} color="#ffffff" />
            <Text style={styles.bigBtnText}>{tr('Mark paid')}</Text>
          </Pressable>
          <Pressable style={[styles.bigBtn, styles.bigBtnGhost]} onPress={props.onSkip} accessibilityRole="button">
            <Ionicons name="play-skip-forward" size={18} color={colors.accent} />
            <Text style={[styles.bigBtnText, { color: colors.accent }]}>{tr('Skip once')}</Text>
          </Pressable>
        </View>
      ) : null}

      <Panel>
        <Info icon="calendar-number-outline" label={tr('Yearly cost')} value={rupees(perYearPaise(b.amountPaise, b.freq))} />
        <Info icon="pricetag-outline" label={tr('Category')} value={b.categoryName ?? 'Bills'} />
        <Info icon="wallet-outline" label={tr('Paid from')} value={b.accountName ?? 'First account'} />
        <Info icon="notifications-outline" label={tr('Reminder')} value={REMIND.find((r) => r.v === b.remindDays)?.label.replace(/^(\d) days$/, '$1 days before') ?? `${b.remindDays} days before`} />
        {b.note ? <Info icon="document-text-outline" label={tr('Note')} value={b.note} /> : null}
        <View style={styles.linkRow}>
          <Pressable style={styles.chipBtn} onPress={props.onEdit} accessibilityRole="button">
            <Ionicons name="create-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>{tr('Edit')}</Text>
          </Pressable>
          <Pressable style={styles.chipBtn} onPress={props.onToggle} accessibilityRole="button">
            <Ionicons name={b.active ? 'pause-outline' : 'play-outline'} size={16} color={colors.accent} />
            <Text style={styles.link}>{b.active ? tr('Pause') : tr('Resume')}</Text>
          </Pressable>
          <Pressable style={[styles.chipBtn, styles.chipDanger]} onPress={props.onDelete} accessibilityRole="button">
            <Ionicons name="trash-outline" size={16} color={colors.expense} />
            <Text style={styles.danger}>{tr('Delete')}</Text>
          </Pressable>
        </View>
      </Panel>

      <Panel>
        <SectionHeader icon="time-outline" color={colors.accent} title={tr('History')} right={paidTotal ? tr('{paidTotal} paid', { paidTotal: rupees(paidTotal) }) : undefined} />
        {history.length === 0 ? <Text style={shared.rowSub}>{tr('Nothing paid yet.')}</Text> : null}
        {history.map((p, i) => (
          <View key={p.id} style={[styles.histRow, i > 0 && styles.rowLine]}>
            <Ionicons name={p.skipped ? 'play-skip-forward-circle-outline' : 'checkmark-circle'} size={22} color={p.skipped ? colors.muted : colors.income} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>{p.skipped ? tr('Skipped') : tr('Paid {shortDate}', { shortDate: shortDate(p.paidOn ?? p.dueDate) })}</Text>
              <Text style={shared.rowSub}>{tr('Due {shortDate}{v}', { shortDate: shortDate(p.dueDate), v: !p.skipped && p.txnId === null ? tr(' · no entry') : '' })}</Text>
            </View>
            {!p.skipped ? <Text style={shared.rowAmt}>{rupees(p.amountPaise)}</Text> : null}
            {i === 0 ? (
              <Pressable
                onPress={() =>
                  confirmDelete(
                    p.skipped ? tr('Undo this skip?') : tr('Undo this payment?'),
                    p.skipped || p.txnId === null ? tr('The due date goes back to {shortDate}.', { shortDate: shortDate(p.dueDate) }) : tr('Its expense entry is deleted and the due date goes back to {shortDate}.', { shortDate: shortDate(p.dueDate) }),
                    () => props.onUndo(p),
                    undefined,
                    'Undo',
                  )
                }
                hitSlop={8}
                accessibilityLabel={tr('Undo the latest')}
              >
                <Ionicons name="arrow-undo-outline" size={20} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ))}
      </Panel>
    </ScrollView>
  );
}

function Info({ icon, label, value }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; value: string }) {
  return (
    <View style={shared.listRow}>
      <IconBubble name={icon} color={colors.muted} size={30} />
      <Text style={[shared.rowSub, styles.infoLabel]}>{label}</Text>
      <Text style={[shared.rowName, styles.infoValue]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

// Bottom sheet to confirm the amount, date and account when paying.
function PaySheet({ bill: b, onClose, onPay }: {
  bill: Bill; onClose: () => void;
  onPay: (b: Bill, amountPaise: number, paidOn: string, accountId: number | null, addEntry: boolean) => void;
}) {
  const accounts = useMemo(() => getAccounts(), []);
  const [amount, setAmount] = useState(b.amountPaise ? String(b.amountPaise / 100) : '');
  const [date, setDate] = useState(todayIso());
  const [acc, setAcc] = useState<number | null>(b.accountId ?? accounts[0]?.id ?? null);
  const [addEntry, setAddEntry] = useState(true);
  const look = billLook(b.name, b.kind);
  const submit = () => {
    const p = parseToPaise(amount);
    if (p === null || p <= 0) return Alert.alert(tr('Check the amount'), tr('Enter the amount you paid.'));
    onPay(b, p, date, acc, addEntry);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={tr('Close')} />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.sheetHead}>
          <IconBubble name={look.icon} color={look.color} size={40} />
          <View style={styles.flex}>
            <Text style={styles.sheetTitle}>{tr('Pay {name}', { name: b.name })}</Text>
            <Text style={shared.rowSub}>{tr('Due {shortDate}{v}', { shortDate: shortDate(b.nextDue), v: b.variable ? tr(' · enter this time\'s amount') : '' })}</Text>
          </View>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.sheetBody}>
          <Text style={styles.label}>{tr('Amount paid (₹)')}</Text>
          <AmountInput value={amount} onChangeText={setAmount} />
          <Text style={styles.label}>{tr('Paid on')}</Text>
          <DateField value={date} onChange={setDate} chips />
          <Text style={styles.label}>{tr('Paid from')}</Text>
          <View style={styles.chips}>
            {accounts.map((a) => <Chip key={a.id} label={a.name} selected={acc === a.id} onPress={() => setAcc(a.id)} />)}
          </View>
          <View style={styles.switchRow}>
            <Text style={[shared.rowName, styles.flex]}>{tr('Add it to Entries as an expense')}</Text>
            <Switch value={addEntry} onValueChange={setAddEntry} />
          </View>
          <Button title={tr('Mark paid · {rupees}', { rupees: rupees(parseToPaise(amount) ?? 0) })} onPress={submit} />
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function BillForm({ bill, onCancel, onSaved }: { bill: Bill | null; onCancel: () => void; onSaved: (id: number) => void }) {
  const cats = useMemo<Category[]>(() => getCategories('expense'), []);
  const accounts = useMemo(() => getAccounts(), []);
  const billsCat = cats.find((c) => c.name === 'Bills' && c.parentId === null)?.id ?? null;
  const entCat = cats.find((c) => c.name === 'Entertainment' && c.parentId === null)?.id ?? billsCat;
  const [kind, setKind] = useState<'bill' | 'subscription'>(bill?.kind ?? 'subscription');
  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill && bill.amountPaise ? String(bill.amountPaise / 100) : '');
  const [variable, setVariable] = useState(bill?.variable ?? false);
  const [freq, setFreq] = useState(bill?.freq ?? 'monthly');
  const [due, setDue] = useState(bill?.nextDue ?? todayIso());
  const [cat, setCat] = useState<number | null>(bill?.categoryId ?? entCat);
  const [acc, setAcc] = useState<number | null>(bill?.accountId ?? accounts[0]?.id ?? null);
  const [remind, setRemind] = useState(bill?.remindDays ?? 2);
  const [note, setNote] = useState(bill?.note ?? '');
  const [catTouched, setCatTouched] = useState(!!bill);

  const pickKind = (k: 'bill' | 'subscription') => {
    setKind(k);
    if (!catTouched) setCat(k === 'subscription' ? entCat : billsCat);
  };
  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setName(p.name);
    setFreq(p.freq);
    setVariable(!!p.variable);
    pickKind(p.kind);
  };

  const save = () => {
    const paise = amount.trim() === '' ? 0 : parseToPaise(amount);
    if (paise === null) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 199.'));
    const input: BillInput = { name, kind, amountPaise: paise, variable, freq, nextDue: due, categoryId: cat, accountId: acc, remindDays: remind, note };
    if (bill) {
      const err = updateBill(bill.id, input);
      if (err) return Alert.alert(tr('Cannot save'), err);
      return onSaved(bill.id);
    }
    const r = addBill(input);
    if (typeof r === 'string') return Alert.alert(tr('Cannot save'), r);
    onSaved(r);
  };

  const look = billLook(name, kind);
  const paise = parseToPaise(amount) ?? 0;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={bill ? tr('Edit') : tr('Add a bill or subscription')} onBack={onCancel} />

      {!bill ? (
        <>
          <Text style={styles.label}>{tr('Quick pick')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
            {PRESETS.map((p) => {
              const l = billLook(p.name, p.kind);
              return (
                <Pressable key={p.name} style={[styles.preset, name === p.name && { borderColor: l.color, backgroundColor: tint(l.color, 0.1) }]} onPress={() => applyPreset(p)} accessibilityRole="button">
                  <Ionicons name={l.icon} size={16} color={l.color} />
                  <Text style={styles.presetText}>{p.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      <View style={styles.segment}>
        {(['subscription', 'bill'] as const).map((k) => (
          <Pressable key={k} style={[styles.segBtn, kind === k && styles.segOn]} onPress={() => pickKind(k)} accessibilityRole="button" accessibilityState={{ selected: kind === k }}>
            <Text style={[styles.segText, kind === k && styles.segTextOn]}>{k === 'subscription' ? tr('Subscription') : tr('Bill')}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>{tr('Name')}</Text>
      <View style={styles.nameRow}>
        <IconBubble name={look.icon} color={look.color} size={44} />
        <TextInput style={[styles.input, styles.flex]} value={name} onChangeText={setName} placeholder={kind === 'subscription' ? tr('e.g. Netflix') : tr('e.g. Electricity')} placeholderTextColor={colors.muted} />
      </View>

      <Text style={styles.label}>{variable ? tr('Usual amount (₹, a guess is fine)') : tr('Amount (₹)')}</Text>
      <AmountInput value={amount} onChangeText={setAmount} />
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={shared.rowName}>{tr('The amount changes each time')}</Text>
          <Text style={shared.rowSub}>{tr('For electricity, water and the like. You type the real amount when you pay.')}</Text>
        </View>
        <Switch value={variable} onValueChange={setVariable} />
      </View>

      <Text style={styles.label}>{tr('How often')}</Text>
      <View style={styles.chips}>
        {FREQS.map((f) => <Chip key={f.key} label={f.label} selected={freq === f.key} onPress={() => setFreq(f.key)} />)}
      </View>
      {paise > 0 ? <Text style={styles.costLine}>{tr('{rupees} a month · {rupees2} a year', { rupees: rupees(perMonthPaise(paise, freq)), rupees2: rupees(perYearPaise(paise, freq)) })}</Text> : null}

      <Text style={styles.label}>{bill ? tr('Next due date') : tr('Next due date')}</Text>
      <DateField value={due} onChange={setDue} />

      <Text style={styles.label}>{tr('Remind me')}</Text>
      <View style={styles.chips}>
        {REMIND.map((r) => <Chip key={r.v} label={r.label} selected={remind === r.v} onPress={() => setRemind(r.v)} />)}
      </View>

      <Text style={styles.label}>{tr('Category for the expense')}</Text>
      <CategoryPicker categories={cats} value={cat} onChange={(id) => { setCat(id); setCatTouched(true); }} />

      <Text style={styles.label}>{tr('Usually paid from')}</Text>
      <View style={styles.chips}>
        {accounts.map((a) => <Chip key={a.id} label={a.name} selected={acc === a.id} onPress={() => setAcc(a.id)} />)}
      </View>

      <Text style={styles.label}>{tr('Note (optional)')}</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder={tr('e.g. Consumer no. 0123')} placeholderTextColor={colors.muted} />

      <Button title={tr('Save')} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  formContent: { padding: 16, gap: 8, paddingBottom: 40 },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  group: { gap: 8 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, lineHeight: 18 },
  label: { marginTop: 8, fontSize: 13, color: colors.muted },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segment: { flexDirection: 'row', backgroundColor: colors.line, borderRadius: radius + 4, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: radius, alignItems: 'center' },
  segOn: { backgroundColor: colors.card, elevation: 1 },
  segText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.text },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  billName: { fontSize: 15, fontWeight: '700', color: colors.text },
  billAmt: { fontSize: 15, fontWeight: '700', color: colors.text },
  overdue: { color: colors.expense, fontWeight: '700' },
  soon: { color: '#d97706', fontWeight: '600' },
  payBtn: { backgroundColor: colors.accentFill, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  payText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  detailHero: { borderRadius: 22, padding: 20, alignItems: 'center', gap: 6 },
  detailAmt: { fontSize: 32, fontWeight: '800', color: colors.text, marginTop: 4 },
  detailSub: { fontSize: 13, color: colors.muted },
  duePill: { marginTop: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14 },
  duePillText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  actionRow: { flexDirection: 'row', gap: 10 },
  bigBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: radius + 4 },
  bigBtnGhost: { backgroundColor: tint(colors.accent, 0.1) },
  bigBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  infoLabel: { width: 90, fontSize: 13 },
  infoValue: { flex: 1, textAlign: 'right', fontWeight: '600' },
  linkRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius, backgroundColor: tint(colors.accent, 0.1) },
  chipDanger: { backgroundColor: tint(colors.expense, 0.1) },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  danger: { color: colors.expense, fontWeight: '700', fontSize: 14 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  flex1: { flex: 1 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingBottom: 20, paddingTop: 8, maxHeight: '85%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sheetBody: { gap: 6, paddingTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, marginBottom: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  presetRow: { gap: 8, paddingVertical: 2 },
  preset: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  presetText: { fontSize: 13, fontWeight: '600', color: colors.text },
  costLine: { fontSize: 13, fontWeight: '700', color: colors.accent },
});
