import React, { useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  Lent,
  LentInput,
  Repayment,
  addLent,
  addRepayment,
  deleteLent,
  deleteRepayment,
  getAccounts,
  lentPeople,
  listLent,
  listRepayments,
  splitInfo,
  restoreSnapshot,
  takeSnapshot,
  updateLent,
} from '../db';
import { dayLabel, monthShort, parseToPaise, rupees, todayIso } from '../format';
import { daysBetween } from '../bills';
import { reminderText } from '../lent';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import { success } from '../haptics';
import AmountInput from '../components/AmountInput';
import BackHeader from '../components/BackHeader';
import DateField from '../components/DateField';
import EmptyState from '../components/EmptyState';
import ProgressBar from '../components/ProgressBar';
import { AddButton, IconBubble, LetterBubble, Panel, SectionHeader, shared } from '../components/Display';
import { Button, Chip } from '../components/ui';
import { colors, radius, tint } from '../theme';

type Sub = { t: 'list' } | { t: 'form'; id: number | null } | { t: 'detail'; id: number };

const dm = (iso: string) => `${Number(iso.slice(8, 10))} ${monthShort(iso)}`;
const isOverdue = (l: Lent, today: string) => l.outstandingPaise > 0 && !!l.dueDate && l.dueDate < today;

function dueLine(l: Lent, today: string): string {
  if (l.outstandingPaise === 0) return `Settled${l.lastRepaid ? ` on ${dm(l.lastRepaid)}` : ''}`;
  if (!l.dueDate) return l.splitId ? `${l.note} · ${dm(l.date)}` : `Lent ${dm(l.date)} · no due date`;
  const n = daysBetween(today, l.dueDate);
  if (n < 0) return `Overdue by ${-n} ${n === -1 ? 'day' : 'days'} · was due ${dm(l.dueDate)}`;
  if (n === 0) return 'Due back today';
  if (n === 1) return 'Due back tomorrow';
  return `Due back in ${n} days · ${dm(l.dueDate)}`;
}

function remind(l: Lent) {
  const msg = reminderText(l);
  const digits = l.phone.replace(/\D/g, '');
  const num = digits.length === 10 ? `91${digits}` : digits;
  const shareOther = () => void Share.share({ message: msg });
  Alert.alert(`Remind ${l.person}`, msg, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Other apps', onPress: shareOther },
    {
      text: 'WhatsApp',
      onPress: () => {
        const url = num ? `https://wa.me/${num}?text=${encodeURIComponent(msg)}` : `whatsapp://send?text=${encodeURIComponent(msg)}`;
        Linking.openURL(url).catch(shareOther);
      },
    },
  ]);
}

export default function LentScreen({ switcher }: { switcher: React.ReactNode }) {
  const navigation = useNavigation();
  const [items, setItems] = useState<Lent[]>(() => listLent());
  const [sub, setSub] = useState<Sub>({ t: 'list' });
  const [repaying, setRepaying] = useState<Lent | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const reload = () => setItems(listLent());
  useFocusEffect(React.useCallback(() => setItems(listLent()), []));

  useEffect(() => {
    if (sub.t === 'list') return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setSub(sub.t === 'form' && sub.id !== null ? { t: 'detail', id: sub.id } : { t: 'list' });
      return true;
    });
    return () => h.remove();
  }, [sub]);

  const today = todayIso();

  const repay = (l: Lent, amountPaise: number, date: string, accountId: number | null) => {
    const r = addRepayment(l.id, amountPaise, date, accountId);
    if (typeof r === 'string') return Alert.alert('Cannot record it', r);
    success();
    setRepaying(null);
    reload();
    const settled = amountPaise >= l.outstandingPaise;
    showToast(settled ? `${l.person} has paid it all back` : `${rupees(amountPaise)} back from ${l.person}`, {
      label: 'Undo',
      onPress: () => { deleteRepayment(r); reload(); },
    });
  };

  const sheet = repaying ? <RepaySheet item={repaying} onClose={() => setRepaying(null)} onSave={repay} /> : null;

  if (sub.t === 'form') {
    const l = sub.id === null ? null : (items.find((x) => x.id === sub.id) ?? null);
    return (
      <LentForm
        key={sub.id ?? 'new'}
        item={l}
        onCancel={() => setSub(l ? { t: 'detail', id: l.id } : { t: 'list' })}
        onSaved={(id) => { reload(); setSub({ t: 'detail', id }); }}
      />
    );
  }

  if (sub.t === 'detail') {
    const l = items.find((x) => x.id === sub.id);
    if (!l) return null;
    const removeAll = () =>
      confirmDelete(`Delete the loan to ${l.person}?`, 'Its repayments are deleted too, and account balances go back. You can undo right after.', () => {
        const snap = takeSnapshot('lent', l.id);
        deleteLent(l.id);
        setSub({ t: 'list' });
        reload();
        showToast(`Deleted the loan to ${l.person}`, { label: 'Undo', onPress: () => { restoreSnapshot(snap); reload(); } });
      });
    const removeRepayment = (r: Repayment) =>
      confirmDelete(`Delete this repayment of ${rupees(r.amountPaise)}?`, 'You can undo right after.', () => {
        const snap = takeSnapshot('repayment', r.id);
        deleteRepayment(r.id);
        reload();
        showToast('Repayment deleted', { label: 'Undo', onPress: () => { restoreSnapshot(snap); reload(); } });
      });
    return (
      <>
        <LentDetail
          item={l}
          today={today}
          onBack={() => setSub({ t: 'list' })}
          onEdit={() => setSub({ t: 'form', id: l.id })}
          onRepay={() => setRepaying(l)}
          onDelete={removeAll}
          onDeleteRepayment={removeRepayment}
        />
        {sheet}
      </>
    );
  }

  // ---- list ----
  const open = items.filter((l) => l.outstandingPaise > 0);
  const overdue = open.filter((l) => isOverdue(l, today));
  const current = open.filter((l) => !isOverdue(l, today)).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const settled = items.filter((l) => l.outstandingPaise === 0);
  const owed = open.reduce((s, l) => s + l.outstandingPaise, 0);
  const overdueSum = overdue.reduce((s, l) => s + l.outstandingPaise, 0);
  const people = new Set(open.map((l) => l.person.toLowerCase())).size;

  const row = (l: Lent, i: number) => {
    const pct = Math.round((l.repaidPaise / l.amountPaise) * 100);
    const od = isOverdue(l, today);
    return (
      <Pressable key={l.id} style={[styles.row, i > 0 && styles.rowLine]} onPress={() => setSub({ t: 'detail', id: l.id })} accessibilityRole="button"
        accessibilityLabel={`${l.person}, ${rupees(l.outstandingPaise)} still owed. ${dueLine(l, today)}`}>
        <View style={styles.rowTop}>
          <LetterBubble name={l.person} size={40} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{l.person}</Text>
            <Text style={[shared.rowSub, od && styles.overdue]} numberOfLines={1}>{dueLine(l, today)}</Text>
          </View>
          <View style={styles.right}>
            <Text style={[styles.amt, l.outstandingPaise === 0 && { color: colors.income }]}>{rupees(l.outstandingPaise || l.amountPaise)}</Text>
            <Text style={shared.rowSub}>{l.outstandingPaise === 0 ? 'paid back' : l.repaidPaise ? `of ${rupees(l.amountPaise)}` : 'owed'}</Text>
          </View>
        </View>
        {l.repaidPaise > 0 && l.outstandingPaise > 0 ? <ProgressBar pct={pct} height={5} color={colors.income} /> : null}
      </Pressable>
    );
  };

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {switcher}
        <View style={[shared.hero, { backgroundColor: '#0f9d6e', shadowColor: '#0f9d6e' }]}>
          <Text style={shared.heroLabel}>Others owe you</Text>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(owed)}</Text>
          <Text style={shared.heroCaption}>{open.length ? `${people} ${people === 1 ? 'person' : 'people'} · ${open.length} open ${open.length === 1 ? 'loan' : 'loans'}` : 'Nobody owes you anything right now.'}</Text>
          <View style={shared.statRow}>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="alert-circle" size={16} color={colors.expense} /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>Overdue</Text>
                <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(overdueSum)}</Text>
              </View>
            </View>
            <View style={shared.stat}>
              <View style={shared.statIcon}><Ionicons name="checkmark-done" size={16} color={colors.income} /></View>
              <View style={styles.flex}>
                <Text style={shared.statLabel}>Settled</Text>
                <Text style={shared.statValue}>{settled.length}</Text>
              </View>
            </View>
          </View>
        </View>

        {overdue.length ? (
          <View style={styles.group}>
            <SectionHeader icon="alert-circle-outline" color={colors.expense} title="Overdue" right={rupees(overdueSum)} />
            <Panel>{overdue.map(row)}</Panel>
          </View>
        ) : null}
        {current.length ? (
          <View style={styles.group}>
            <SectionHeader icon="hourglass-outline" color={colors.accent} title="Still owed" right={rupees(current.reduce((s, l) => s + l.outstandingPaise, 0))} />
            <Panel>{current.map(row)}</Panel>
          </View>
        ) : null}
        {settled.length ? (
          <View style={styles.group}>
            <Pressable onPress={() => setShowSettled(!showSettled)} accessibilityRole="button" accessibilityState={{ expanded: showSettled }}>
              <SectionHeader icon={showSettled ? 'chevron-down' : 'chevron-forward'} color={colors.income} title={`Settled (${settled.length})`} right={showSettled ? 'Hide' : 'Show'} />
            </Pressable>
            {showSettled ? <Panel>{settled.map(row)}</Panel> : null}
          </View>
        ) : null}

        {items.length === 0 ? (
          <Panel>
            <EmptyState icon="hand-left-outline" title="No money lent" text="When you lend money to someone, add it here to keep track of what comes back and send a friendly reminder." />
          </Panel>
        ) : null}

        <View style={styles.actionRow}>
          <View style={styles.flex}><AddButton label="I lent money" onPress={() => setSub({ t: 'form', id: null })} /></View>
          <View style={styles.flex}><AddButton label="Split a bill" onPress={() => navigation.navigate(...(['Add', { friends: true }] as never as [never]))} /></View>
        </View>
        <Text style={styles.hint}>
          Lending is not counted as spending. If you pick an account, its balance goes down when you lend and back up as money returns.
        </Text>
      </ScrollView>
      {sheet}
    </>
  );
}

function LentDetail(props: {
  item: Lent; today: string;
  onBack: () => void; onEdit: () => void; onRepay: () => void; onDelete: () => void; onDeleteRepayment: (r: Repayment) => void;
}) {
  const { item: l, today } = props;
  const history = useMemo(() => listRepayments(l.id), [l]);
  const split = useMemo(() => (l.splitId ? splitInfo(l.splitId) : null), [l]);
  const pct = Math.round((l.repaidPaise / l.amountPaise) * 100);
  const od = isOverdue(l, today);
  const done = l.outstandingPaise === 0;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title={l.person} onBack={props.onBack} />

      <View style={[shared.hero, { backgroundColor: done ? '#0f9d6e' : od ? colors.expense : colors.accentFill, shadowColor: done ? '#0f9d6e' : colors.accentFill }]}>
        <Text style={shared.heroLabel}>{done ? 'All paid back' : 'Still owed to you'}</Text>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(done ? l.amountPaise : l.outstandingPaise)}</Text>
        <ProgressBar pct={pct} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} />
        <Text style={shared.heroCaption}>Got back {rupees(l.repaidPaise)} of {rupees(l.amountPaise)} · {dueLine(l, today)}</Text>
      </View>

      {!done ? (
        <View style={styles.actionRow}>
          <Pressable style={[styles.bigBtn, { backgroundColor: colors.income }]} onPress={props.onRepay} accessibilityRole="button">
            <Ionicons name="arrow-down-circle" size={20} color="#ffffff" />
            <Text style={styles.bigBtnText}>Got money back</Text>
          </Pressable>
          <Pressable style={[styles.bigBtn, styles.bigBtnWa]} onPress={() => remind(l)} accessibilityRole="button">
            <Ionicons name="logo-whatsapp" size={20} color="#128c4b" />
            <Text style={[styles.bigBtnText, { color: '#128c4b' }]}>Remind</Text>
          </Pressable>
        </View>
      ) : null}

      <Panel>
        <Info icon="calendar-outline" label="Lent on" value={dayLabel(l.date, today)} />
        <Info icon="alarm-outline" label="Due back" value={l.dueDate ? dayLabel(l.dueDate, today) : 'No date set'} />
        <Info icon="wallet-outline" label="From account" value={l.accountName ?? 'Not linked to an account'} />
        {l.phone ? <Info icon="call-outline" label="Phone" value={l.phone} /> : null}
        {l.note ? <Info icon="document-text-outline" label="Note" value={l.note} /> : null}
        {split ? (
          <View style={styles.splitBox}>
            <Text style={styles.splitTitle}>Split of {split.title} · {rupees(split.totalPaise)}</Text>
            {split.mePaise > 0 ? <Text style={shared.rowSub}>Your share: {rupees(split.mePaise)}</Text> : null}
            {split.friends.map((f) => (
              <Text key={f.lentId} style={shared.rowSub}>
                {f.person}: {rupees(f.amountPaise)} · {f.outstandingPaise === 0 ? 'paid back' : `${rupees(f.outstandingPaise)} still owed`}
              </Text>
            ))}
          </View>
        ) : null}
        <View style={styles.linkRow}>
          <Pressable style={styles.chipBtn} onPress={props.onEdit} accessibilityRole="button">
            <Ionicons name="create-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>Edit</Text>
          </Pressable>
          <Pressable style={[styles.chipBtn, styles.chipDanger]} onPress={props.onDelete} accessibilityRole="button">
            <Ionicons name="trash-outline" size={16} color={colors.expense} />
            <Text style={styles.danger}>Delete</Text>
          </Pressable>
        </View>
      </Panel>

      <Panel>
        <SectionHeader icon="time-outline" color={colors.accent} title="History" />
        {history.map((r) => (
          <View key={r.id} style={[styles.histRow, styles.rowLine]}>
            <IconBubble round name="arrow-down" color={colors.income} size={30} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>Paid back {dayLabel(r.date, today)}</Text>
              <Text style={shared.rowSub}>{r.accountName ? `Into ${r.accountName}` : 'No account'}{r.note ? ` · ${r.note}` : ''}</Text>
            </View>
            <Text style={[shared.rowAmt, { color: colors.income }]}>+{rupees(r.amountPaise)}</Text>
            <Pressable onPress={() => props.onDeleteRepayment(r)} hitSlop={8} accessibilityLabel="Delete this repayment">
              <Ionicons name="trash-outline" size={18} color={colors.muted} />
            </Pressable>
          </View>
        ))}
        <View style={[styles.histRow, history.length > 0 && styles.rowLine]}>
          <IconBubble round name="arrow-up" color={colors.expense} size={30} />
          <View style={styles.flex}>
            <Text style={shared.rowName}>Lent {dayLabel(l.date, today)}</Text>
            <Text style={shared.rowSub}>{l.accountName ? `From ${l.accountName}` : 'No account'}</Text>
          </View>
          <Text style={shared.rowAmt}>{rupees(l.amountPaise)}</Text>
        </View>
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

function RepaySheet({ item: l, onClose, onSave }: { item: Lent; onClose: () => void; onSave: (l: Lent, amountPaise: number, date: string, accountId: number | null) => void }) {
  const accounts = useMemo(() => getAccounts(), []);
  const [amount, setAmount] = useState(String(l.outstandingPaise / 100));
  const [date, setDate] = useState(todayIso());
  const [acc, setAcc] = useState<number | null>(l.accountId ?? accounts[0]?.id ?? null);
  const paise = parseToPaise(amount) ?? 0;
  const submit = () => {
    if (paise <= 0) return Alert.alert('Check the amount', 'Enter how much was paid back.');
    onSave(l, paise, date, acc);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.sheetTitle}>Money back from {l.person}</Text>
        <Text style={shared.rowSub}>{rupees(l.outstandingPaise)} is still owed</Text>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
          <Text style={styles.label}>Amount paid back (₹)</Text>
          <AmountInput value={amount} onChangeText={setAmount} />
          <View style={styles.chips}>
            <Chip label="All of it" selected={paise === l.outstandingPaise} onPress={() => setAmount(String(l.outstandingPaise / 100))} />
            {l.outstandingPaise >= 200 ? <Chip label="Half" selected={paise === Math.round(l.outstandingPaise / 200) * 100} onPress={() => setAmount(String(Math.round(l.outstandingPaise / 200)))} /> : null}
          </View>
          <Text style={styles.label}>Date</Text>
          <DateField value={date} onChange={setDate} chips />
          <Text style={styles.label}>Into account</Text>
          <View style={styles.chips}>
            {accounts.map((a) => <Chip key={a.id} label={a.name} selected={acc === a.id} onPress={() => setAcc(a.id)} />)}
            <Chip label="No account" selected={acc === null} onPress={() => setAcc(null)} />
          </View>
          {paise > l.outstandingPaise ? <Text style={styles.warn}>That is more than the {rupees(l.outstandingPaise)} still owed.</Text> : null}
          <Button title={paise >= l.outstandingPaise ? 'Mark fully paid back' : `Save · ${rupees(paise)}`} onPress={submit} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function LentForm({ item, onCancel, onSaved }: { item: Lent | null; onCancel: () => void; onSaved: (id: number) => void }) {
  const accounts = useMemo(() => getAccounts(), []);
  const people = useMemo(() => lentPeople(), []);
  const [person, setPerson] = useState(item?.person ?? '');
  const [phone, setPhone] = useState(item?.phone ?? '');
  const [amount, setAmount] = useState(item ? String(item.amountPaise / 100) : '');
  const [date, setDate] = useState(item?.date ?? todayIso());
  const [hasDue, setHasDue] = useState(item ? !!item.dueDate : false);
  const [due, setDue] = useState(item?.dueDate ?? '');
  const [acc, setAcc] = useState<number | null>(item ? item.accountId : (accounts[0]?.id ?? null));
  const [note, setNote] = useState(item?.note ?? '');

  const quickDue = (days: number) => {
    const [y, m, d] = date.split('-').map(Number);
    const t = new Date(y, m - 1, d + days);
    setDue(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`);
    setHasDue(true);
  };

  const save = () => {
    const paise = parseToPaise(amount);
    if (paise === null) return Alert.alert('Check the amount', 'Enter a number such as 5000.');
    const input: LentInput = { person, phone, amountPaise: paise, date, dueDate: hasDue && due ? due : null, accountId: acc, note };
    if (item) {
      const err = updateLent(item.id, input);
      if (err) return Alert.alert('Cannot save', err);
      return onSaved(item.id);
    }
    const r = addLent(input);
    if (typeof r === 'string') return Alert.alert('Cannot save', r);
    onSaved(r);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <BackHeader title={item ? 'Edit loan' : 'I lent money'} onBack={onCancel} />

      <Text style={styles.label}>Lent to</Text>
      {!item && people.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {people.map((p) => (
            <Chip key={p.person} label={p.person} selected={person === p.person} onPress={() => { setPerson(p.person); if (p.phone) setPhone(p.phone); }} />
          ))}
        </ScrollView>
      ) : null}
      <TextInput style={styles.input} value={person} onChangeText={setPerson} placeholder="Name, e.g. Ravi" placeholderTextColor={colors.muted} autoCapitalize="words" />

      <Text style={styles.label}>Amount (₹)</Text>
      <AmountInput value={amount} onChangeText={setAmount} />

      <Text style={styles.label}>Date lent</Text>
      <DateField value={date} onChange={setDate} chips />

      <Text style={styles.label}>Due back (optional)</Text>
      <View style={styles.chips}>
        <Chip label="No date" selected={!hasDue} onPress={() => setHasDue(false)} />
        <Chip label="In a week" selected={false} onPress={() => quickDue(7)} />
        <Chip label="In 15 days" selected={false} onPress={() => quickDue(15)} />
        <Chip label="In a month" selected={false} onPress={() => quickDue(30)} />
      </View>
      {hasDue ? <DateField value={due} onChange={(v) => { setDue(v); setHasDue(true); }} /> : null}

      <Text style={styles.label}>Paid from</Text>
      <View style={styles.chips}>
        {accounts.map((a) => <Chip key={a.id} label={a.name} selected={acc === a.id} onPress={() => setAcc(a.id)} />)}
        <Chip label="No account" selected={acc === null} onPress={() => setAcc(null)} />
      </View>

      <Text style={styles.label}>Their phone number (optional, for WhatsApp reminders)</Text>
      <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="e.g. 98765 43210" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Note (optional)</Text>
      <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="e.g. For his hospital bill" placeholderTextColor={colors.muted} />

      <Button title="Save" onPress={save} />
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
  warn: { fontSize: 12, color: colors.expense, fontWeight: '600' },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { gap: 8, paddingVertical: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  amt: { fontSize: 16, fontWeight: '800', color: colors.text },
  overdue: { color: colors.expense, fontWeight: '700' },
  actionRow: { flexDirection: 'row', gap: 10 },
  bigBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: radius + 4 },
  bigBtnWa: { backgroundColor: tint('#25d366', 0.15) },
  bigBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  infoLabel: { width: 96, fontSize: 13 },
  infoValue: { flex: 1, textAlign: 'right', fontWeight: '600' },
  linkRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius, backgroundColor: tint(colors.accent, 0.1) },
  chipDanger: { backgroundColor: tint(colors.expense, 0.1) },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  danger: { color: colors.expense, fontWeight: '700', fontSize: 14 },
  splitBox: { backgroundColor: tint(colors.accent, 0.08), borderRadius: radius, padding: 10, gap: 3, marginTop: 4 },
  splitTitle: { fontWeight: '700', color: colors.text, fontSize: 14 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingBottom: 20, paddingTop: 8, maxHeight: '85%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sheetBody: { gap: 6, paddingTop: 4 },
});
