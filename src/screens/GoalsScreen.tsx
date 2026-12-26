import React, { useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Goal,
  GoalMove,
  addGoal,
  deleteGoal,
  deleteGoalMove,
  getAccounts,
  goalIdByName,
  listGoalMoves,
  listGoals,
  moveGoalMoney,
  restoreSnapshot,
  setGoalClosed,
  takeSnapshot,
  updateGoal,
} from '../db';
import { GOAL_LOOKS, GoalPlan, addMonths, goalLook, goalPlan, guessLook } from '../goals';
import { dayLabel, monthLabel, parseToPaise, rupees, todayIso } from '../format';
import { confirmDelete } from '../confirm';
import { showToast } from '../toast';
import { success } from '../haptics';
import AmountInput from '../components/AmountInput';
import BackHeader from '../components/BackHeader';
import DateField from '../components/DateField';
import EmptyState from '../components/EmptyState';
import ProgressBar from '../components/ProgressBar';
import { AddButton, IconBubble, IconName, Panel, SectionHeader, shared } from '../components/Display';
import { Button, Chip } from '../components/ui';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

type Sub = { t: 'list' } | { t: 'form'; id: number | null } | { t: 'detail'; id: number };
type Moving = { goal: Goal; dir: 1 | -1 };

// One line on how the goal is doing, for the list and the detail hero.
export function planLine(g: Goal, p: GoalPlan): string {
  const by = g.targetMonth ? monthLabel(g.targetMonth) : '';
  switch (p.status) {
    case 'reached':
      return tr('Target reached');
    case 'overdue':
      return tr('{by} has passed · {amount} still to go', { by, amount: rupees(p.remainingPaise) });
    case 'ontrack':
      return tr("On track · this month's {amount} is in", { amount: rupees(p.monthlyPaise ?? 0) });
    case 'todo':
      return tr('Save {left} more this month · {monthly} a month till {by}', { left: rupees(p.thisMonthLeftPaise), monthly: rupees(p.monthlyPaise ?? 0), by });
    case 'open':
      if (!g.targetPaise) return tr('No target · save what you like');
      if (p.etaMonth) return tr('At {pace} a month, there by {month}', { pace: rupees(p.pacePaise), month: monthLabel(p.etaMonth) });
      return tr('{amount} to go · no month set', { amount: rupees(p.remainingPaise) });
  }
}

// A warning when the recent pace will not make the month.
function paceWarning(g: Goal, p: GoalPlan): string | null {
  if (!g.targetMonth || (p.status !== 'todo' && p.status !== 'ontrack') || !p.etaMonth || p.pacePaise === 0) return null;
  if (p.etaMonth <= g.targetMonth) return null;
  return tr('At your recent {pace} a month you would get there in {month}, after your target.', { pace: rupees(p.pacePaise), month: monthLabel(p.etaMonth) });
}

export default function GoalsScreen({ onBack }: { onBack: () => void }) {
  const today = todayIso();
  const [goals, setGoals] = useState<Goal[]>(() => listGoals(todayIso()));
  const [sub, setSub] = useState<Sub>({ t: 'list' });
  const [moving, setMoving] = useState<Moving | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const reload = () => setGoals(listGoals(todayIso()));

  useEffect(() => {
    if (sub.t === 'list') return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setSub(sub.t === 'form' && sub.id !== null ? { t: 'detail', id: sub.id } : { t: 'list' });
      return true;
    });
    return () => h.remove();
  }, [sub]);

  const move = (g: Goal, deltaPaise: number, date: string, accountId: number | null) => {
    const before = goalPlan(g, today);
    const err = moveGoalMoney(g.id, deltaPaise, date, accountId);
    if (err) return Alert.alert(tr('Cannot do that'), err);
    success();
    setMoving(null);
    const fresh = listGoals(todayIso());
    setGoals(fresh);
    const after = fresh.find((x) => x.id === g.id);
    const reached = before.status !== 'reached' && after && goalPlan(after, today).status === 'reached';
    const moveId = listGoalMoves(g.id)[0]?.id;
    showToast(reached ? tr('{name}: target reached!', { name: g.name }) : deltaPaise > 0 ? tr('{deltaPaise} saved to {name}', { deltaPaise: rupees(deltaPaise), name: g.name }) : tr('{rupees} taken from {name}', { rupees: rupees(-deltaPaise), name: g.name }), {
      label: tr('Undo'),
      onPress: () => { if (moveId) deleteGoalMove(moveId); reload(); },
    });
  };

  const sheet = moving ? <MoveSheet goal={moving.goal} dir={moving.dir} today={today} onClose={() => setMoving(null)} onSave={move} /> : null;

  if (sub.t === 'form') {
    const g = sub.id === null ? null : (goals.find((x) => x.id === sub.id) ?? null);
    return (
      <GoalForm
        key={sub.id ?? 'new'}
        goal={g}
        today={today}
        onCancel={() => setSub(g ? { t: 'detail', id: g.id } : { t: 'list' })}
        onSaved={(id) => { reload(); setSub({ t: 'detail', id }); }}
      />
    );
  }

  if (sub.t === 'detail') {
    const g = goals.find((x) => x.id === sub.id);
    if (!g) return null;
    const remove = () =>
      confirmDelete(tr('Delete {name}?', { name: g.name }), tr('The goal and its history are removed. Entries it already added stay in Entries. You can undo right after.'), () => {
        const snap = takeSnapshot('goal', g.id);
        deleteGoal(g.id);
        setSub({ t: 'list' });
        reload();
        showToast(tr('Deleted {name}', { name: g.name }), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
      });
    const removeMove = (m: GoalMove) =>
      confirmDelete(
        tr('Delete this {v} of {rupees}?', { v: m.amountPaise > 0 ? 'saving' : 'withdrawal', rupees: rupees(Math.abs(m.amountPaise)) }),
        tr('Its entry in Entries is deleted too. You can undo right after.'),
        () => {
          const snap = takeSnapshot('goalmove', m.id);
          deleteGoalMove(m.id);
          reload();
          showToast(tr('Deleted'), { label: tr('Undo'), onPress: () => { restoreSnapshot(snap); reload(); } });
        },
      );
    const toggleClosed = () => {
      if (g.closedAt) {
        setGoalClosed(g.id, null);
        reload();
        return showToast(tr('{name} is open again', { name: g.name }));
      }
      Alert.alert(tr('Close {name}?', { name: g.name }), tr('It moves to Closed goals with its history and stops counting in the forecast. You can open it again any time.'), [
        { text: tr('Cancel'), style: 'cancel' },
        { text: tr('Close goal'), onPress: () => { setGoalClosed(g.id, today); setSub({ t: 'list' }); reload(); showToast(tr('Closed {name}', { name: g.name }), { label: tr('Undo'), onPress: () => { setGoalClosed(g.id, null); reload(); } }); } },
      ]);
    };
    return (
      <>
        <GoalDetail
          goal={g}
          today={today}
          onBack={() => setSub({ t: 'list' })}
          onEdit={() => setSub({ t: 'form', id: g.id })}
          onMove={(dir) => setMoving({ goal: g, dir })}
          onClose={toggleClosed}
          onDelete={remove}
          onDeleteMove={removeMove}
        />
        {sheet}
      </>
    );
  }

  // ---- list ----
  const open = goals.filter((g) => !g.closedAt);
  const closed = goals.filter((g) => g.closedAt);
  const plans = new Map(goals.map((g) => [g.id, goalPlan(g, today)]));
  const active = open.filter((g) => plans.get(g.id)!.status !== 'reached');
  const reached = open.filter((g) => plans.get(g.id)!.status === 'reached');
  const saved = open.reduce((s, g) => s + g.savedPaise, 0);
  const target = open.reduce((s, g) => s + g.targetPaise, 0);
  const toSave = active.reduce((s, g) => s + plans.get(g.id)!.thisMonthLeftPaise, 0);
  const thisMonth = open.reduce((s, g) => s + g.monthPaise, 0);
  // most urgent first: overdue, then the soonest month, then goals without one
  const order = (g: Goal) => (plans.get(g.id)!.status === 'overdue' ? '0' : g.targetMonth ? `1${g.targetMonth}` : '9');
  active.sort((a, b) => order(a).localeCompare(order(b)) || a.id - b.id);

  const card = (g: Goal) => {
    const p = plans.get(g.id)!;
    const look = goalLook(g);
    const warn = p.status === 'overdue' || p.status === 'todo';
    return (
      <Pressable key={g.id} style={styles.goalCard} onPress={() => setSub({ t: 'detail', id: g.id })} accessibilityRole="button"
        accessibilityLabel={tr('{name}, {savedPaise} saved{v}. {planLine}', { name: g.name, savedPaise: rupees(g.savedPaise), v: g.targetPaise ? tr(' of {targetPaise}', { targetPaise: rupees(g.targetPaise) }) : '', planLine: planLine(g, p) })}>
        <View style={styles.rowTop}>
          <IconBubble name={look.icon as IconName} color={look.color} size={42} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{g.name}</Text>
            <Text style={[shared.rowSub, p.status === 'overdue' && styles.overdue]} numberOfLines={2}>{planLine(g, p)}</Text>
          </View>
          <View style={styles.right}>
            <Text style={styles.amt}>{rupees(g.savedPaise)}</Text>
            <Text style={shared.rowSub}>{g.targetPaise ? tr('of {targetPaise}', { targetPaise: rupees(g.targetPaise) }) : 'saved'}</Text>
          </View>
        </View>
        {g.targetPaise ? (
          <View style={styles.barRow}>
            <View style={styles.flex}><ProgressBar pct={p.pct} height={8} color={p.status === 'reached' ? colors.income : look.color} /></View>
            <Text style={styles.pct}>{p.pct}%</Text>
          </View>
        ) : null}
        {p.status !== 'reached' ? (
          <View style={styles.quickRow}>
            <Pressable style={[styles.quickBtn, { backgroundColor: tint(look.color, 0.14) }]} onPress={() => setMoving({ goal: g, dir: 1 })} accessibilityRole="button" accessibilityLabel={tr('Add money to {name}', { name: g.name })}>
              <Ionicons name="add" size={16} color={look.color} />
              <Text style={[styles.quickText, { color: look.color }]}>{warn && p.thisMonthLeftPaise ? tr('Add {thisMonthLeftPaise}', { thisMonthLeftPaise: rupees(p.thisMonthLeftPaise) }) : tr('Add money')}</Text>
            </Pressable>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <BackHeader title={tr('Savings goals')} onBack={onBack} />
        <View style={[shared.hero, { backgroundColor: '#d97706', shadowColor: '#d97706' }]}>
          <Text style={shared.heroLabel}>{tr('Saved in goals')}</Text>
          <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(saved)}</Text>
          {target > 0 ? <ProgressBar pct={Math.min(100, Math.floor((saved / target) * 100))} height={6} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} /> : null}
          <Text style={shared.heroCaption}>
            {open.length ? `${open.length} ${open.length === 1 ? 'goal' : 'goals'}${target > 0 ? ` · ${rupees(target)} in targets` : ''}` : tr('Start a goal for something you want to buy or a fund you want to build.')}
          </Text>
          {open.length ? (
            <View style={shared.statRow}>
              {active.some((g) => g.targetMonth) ? (
                <View style={shared.stat}>
                  <View style={shared.statIcon}><Ionicons name="calendar" size={16} color="#d97706" /></View>
                  <View style={styles.flex}>
                    <Text style={shared.statLabel}>{tr('Still to save this month')}</Text>
                    <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{toSave ? rupees(toSave) : tr('All done')}</Text>
                  </View>
                </View>
              ) : null}
              <View style={shared.stat}>
                <View style={shared.statIcon}><Ionicons name="arrow-up" size={16} color={colors.income} /></View>
                <View style={styles.flex}>
                  <Text style={shared.statLabel}>{tr('Saved this month')}</Text>
                  <Text style={shared.statValue} numberOfLines={1} adjustsFontSizeToFit>{rupees(thisMonth)}</Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>

        {active.length ? <View style={styles.group}>{active.map(card)}</View> : null}

        {reached.length ? (
          <View style={styles.group}>
            <SectionHeader icon="trophy-outline" color={colors.income} title={tr('Reached ({length})', { length: reached.length })} />
            {reached.map(card)}
          </View>
        ) : null}

        {goals.length === 0 ? (
          <Panel>
            <EmptyState icon="flag-outline" title={tr('No savings goals yet')} text={tr('Pick what you are saving for and by when. The app works out how much to put aside each month and keeps it out of your free-to-spend money.')} />
          </Panel>
        ) : null}

        <AddButton label={tr('New goal')} onPress={() => setSub({ t: 'form', id: null })} />

        {closed.length ? (
          <View style={styles.group}>
            <Pressable onPress={() => setShowClosed(!showClosed)} accessibilityRole="button" accessibilityState={{ expanded: showClosed }}>
              <SectionHeader icon={showClosed ? 'chevron-down' : 'chevron-forward'} color={colors.muted} title={tr('Closed ({length})', { length: closed.length })} right={showClosed ? tr('Hide') : tr('Show')} />
            </Pressable>
            {showClosed ? closed.map(card) : null}
          </View>
        ) : null}

        <Text style={styles.hint}>
          {tr('Adding money records a Savings expense in Entries, and taking it out records income, so your balance stays right. Deleting that entry updates the goal.')}</Text>
      </ScrollView>
      {sheet}
    </>
  );
}

function GoalDetail(props: {
  goal: Goal; today: string;
  onBack: () => void; onEdit: () => void; onMove: (dir: 1 | -1) => void; onClose: () => void; onDelete: () => void; onDeleteMove: (m: GoalMove) => void;
}) {
  const { goal: g, today } = props;
  const history = useMemo(() => listGoalMoves(g.id), [g]);
  const p = goalPlan(g, today);
  const look = goalLook(g);
  const done = p.status === 'reached';
  const hero = done ? '#0f9d6e' : look.color;
  const warn = paceWarning(g, p);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackHeader title={g.name} onBack={props.onBack} />

      <View style={[shared.hero, { backgroundColor: hero, shadowColor: hero }]}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}><Ionicons name={(done ? 'trophy' : look.icon) as IconName} size={22} color={hero} /></View>
          <Text style={[shared.heroLabel, styles.flex]}>{done ? tr('Target reached') : g.closedAt ? tr('Closed goal') : tr('Saved so far')}</Text>
          {g.targetPaise ? <Text style={styles.heroPct}>{p.pct}%</Text> : null}
        </View>
        <Text style={shared.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{rupees(g.savedPaise)}</Text>
        {g.targetPaise ? <ProgressBar pct={p.pct} height={8} color="#ffffff" trackColor={shared.heroTrack.backgroundColor} /> : null}
        <Text style={shared.heroCaption}>{g.targetPaise ? tr('of {targetPaise} · {planLine}', { targetPaise: rupees(g.targetPaise), planLine: planLine(g, p) }) : planLine(g, p)}</Text>
      </View>

      {!g.closedAt ? (
        <View style={styles.actionRow}>
          <Pressable style={[styles.bigBtn, { backgroundColor: colors.income }]} onPress={() => props.onMove(1)} accessibilityRole="button">
            <Ionicons name="add-circle" size={20} color="#ffffff" />
            <Text style={styles.bigBtnText}>{tr('Add money')}</Text>
          </Pressable>
          <Pressable style={[styles.bigBtn, styles.bigBtnAlt]} onPress={() => props.onMove(-1)} disabled={g.savedPaise <= 0} accessibilityRole="button" accessibilityState={{ disabled: g.savedPaise <= 0 }}>
            <Ionicons name="remove-circle-outline" size={20} color={g.savedPaise > 0 ? colors.text : colors.muted} />
            <Text style={[styles.bigBtnText, { color: g.savedPaise > 0 ? colors.text : colors.muted }]}>{tr('Take out')}</Text>
          </Pressable>
        </View>
      ) : null}

      {g.targetPaise && !done ? (
        <Panel accent={p.status === 'overdue' ? colors.expense : look.color}>
          <SectionHeader icon="analytics-outline" color={look.color} title={tr('Plan')} />
          <Info icon="flag-outline" label={tr('Still to go')} value={rupees(p.remainingPaise)} />
          <Info icon="calendar-outline" label={tr('Reach it by')} value={g.targetMonth ? monthLabel(g.targetMonth) : 'No month set'} />
          {p.monthlyPaise !== null && p.status !== 'overdue' ? (
            <Info icon="repeat" label={tr('Each month')} value={`${rupees(p.monthlyPaise)} for ${p.monthsLeft} ${p.monthsLeft === 1 ? 'month' : 'months'}`} />
          ) : null}
          {g.targetMonth ? <Info icon="today-outline" label={tr('This month')} value={p.thisMonthLeftPaise ? `${rupees(p.thisMonthLeftPaise)} still to save` : `Done · ${rupees(g.monthPaise)} saved`} /> : null}
          {p.pacePaise > 0 ? <Info icon="speedometer-outline" label={tr('Recent pace')} value={`${rupees(p.pacePaise)} a month`} /> : null}
          {warn ? <Text style={styles.warn}>{warn}</Text> : null}
          {!g.targetMonth ? <Text style={shared.rowSub}>{tr('Set a month in Edit to get a monthly amount, and to have it kept aside in the forecast.')}</Text> : null}
        </Panel>
      ) : null}

      <Panel>
        <SectionHeader icon="time-outline" color={colors.accent} title={tr('History')} />
        {history.length === 0 && !g.startPaise ? <Text style={shared.rowSub}>{tr('Nothing saved yet. Tap Add money when you put some aside.')}</Text> : null}
        {history.map((m, i) => (
          <View key={m.id} style={[styles.histRow, i > 0 && styles.rowLine]}>
            <IconBubble round name={m.amountPaise > 0 ? 'arrow-up' : 'arrow-down'} color={m.amountPaise > 0 ? colors.income : colors.expense} size={30} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>{m.amountPaise > 0 ? tr('Saved') : tr('Taken out')} {dayLabel(m.date, today)}</Text>
              <Text style={shared.rowSub}>{m.accountName ? `${m.amountPaise > 0 ? 'From' : 'Into'} ${m.accountName}` : tr('No entry')}</Text>
            </View>
            <Text style={[shared.rowAmt, { color: m.amountPaise > 0 ? colors.income : colors.expense }]}>{m.amountPaise > 0 ? '+' : '−'}{rupees(Math.abs(m.amountPaise))}</Text>
            <Pressable onPress={() => props.onDeleteMove(m)} hitSlop={8} accessibilityLabel={tr('Delete this')}>
              <Ionicons name="trash-outline" size={18} color={colors.muted} />
            </Pressable>
          </View>
        ))}
        {g.startPaise ? (
          <View style={[styles.histRow, history.length > 0 && styles.rowLine]}>
            <IconBubble round name="flag" color={colors.muted} size={30} />
            <View style={styles.flex}>
              <Text style={shared.rowName}>{tr('Starting amount')}</Text>
              <Text style={shared.rowSub}>{tr('Saved before the history was kept')}</Text>
            </View>
            <Text style={shared.rowAmt}>{rupees(g.startPaise)}</Text>
          </View>
        ) : null}
      </Panel>

      <View style={styles.linkRow}>
        <Pressable style={styles.chipBtn} onPress={props.onEdit} accessibilityRole="button">
          <Ionicons name="create-outline" size={16} color={colors.accent} />
          <Text style={styles.link}>{tr('Edit')}</Text>
        </Pressable>
        <Pressable style={styles.chipBtn} onPress={props.onClose} accessibilityRole="button">
          <Ionicons name={g.closedAt ? 'refresh' : 'archive-outline'} size={16} color={colors.accent} />
          <Text style={styles.link}>{g.closedAt ? tr('Open again') : tr('Close goal')}</Text>
        </Pressable>
        <Pressable style={[styles.chipBtn, styles.chipDanger]} onPress={props.onDelete} accessibilityRole="button">
          <Ionicons name="trash-outline" size={16} color={colors.expense} />
          <Text style={styles.danger}>{tr('Delete')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Info({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={shared.listRow}>
      <IconBubble name={icon} color={colors.muted} size={30} />
      <Text style={[shared.rowSub, styles.infoLabel]}>{label}</Text>
      <Text style={[shared.rowName, styles.infoValue]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function MoveSheet(props: { goal: Goal; dir: 1 | -1; today: string; onClose: () => void; onSave: (g: Goal, deltaPaise: number, date: string, accountId: number | null) => void }) {
  const { goal: g, today } = props;
  const accounts = useMemo(() => getAccounts(), []);
  const p = goalPlan(g, today);
  const saving = props.dir > 0;
  const suggest = saving ? (p.thisMonthLeftPaise || p.monthlyPaise || 0) : 0;
  const [amount, setAmount] = useState(suggest ? String(suggest / 100) : '');
  const [date, setDate] = useState(today);
  const [acc, setAcc] = useState<number | null>(accounts[0]?.id ?? null);
  const paise = parseToPaise(amount) ?? 0;
  const set = (v: number) => setAmount(String(v / 100));
  const submit = () => {
    if (paise <= 0) return Alert.alert(tr('Check the amount'), tr('Enter a number such as 2000.'));
    props.onSave(g, props.dir * paise, date, acc);
  };
  const chips: { label: string; paise: number }[] = saving
    ? [
        ...(p.thisMonthLeftPaise ? [{ label: tr('This month\'s {thisMonthLeftPaise}', { thisMonthLeftPaise: rupees(p.thisMonthLeftPaise) }), paise: p.thisMonthLeftPaise }] : []),
        ...(p.monthlyPaise && p.monthlyPaise !== p.thisMonthLeftPaise && p.status !== 'overdue' ? [{ label: tr('Monthly {monthlyPaise}', { monthlyPaise: rupees(p.monthlyPaise) }), paise: p.monthlyPaise }] : []),
        ...(p.remainingPaise && p.remainingPaise !== p.thisMonthLeftPaise ? [{ label: tr('All {remainingPaise} left', { remainingPaise: rupees(p.remainingPaise) }), paise: p.remainingPaise }] : []),
      ]
    : [{ label: tr('All {savedPaise}', { savedPaise: rupees(g.savedPaise) }), paise: g.savedPaise }];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={props.onClose}>
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={styles.backdrop} onPress={props.onClose} accessibilityLabel={tr('Close')} />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.sheetTitle}>{saving ? tr('Save to {name}', { name: g.name }) : tr('Take out of {name}', { name: g.name })}</Text>
        <Text style={shared.rowSub}>{tr('{savedPaise} saved{v}', { savedPaise: rupees(g.savedPaise), v: g.targetPaise ? tr(' of {targetPaise}', { targetPaise: rupees(g.targetPaise) }) : '' })}</Text>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.sheetBody}>
          <Text style={styles.label}>{tr('Amount (₹)')}</Text>
          <AmountInput value={amount} onChangeText={setAmount} />
          {chips.length ? (
            <View style={styles.chips}>
              {chips.map((c) => <Chip key={c.label} label={c.label} selected={paise === c.paise} onPress={() => set(c.paise)} />)}
            </View>
          ) : null}
          <Text style={styles.label}>{tr('Date')}</Text>
          <DateField value={date} onChange={setDate} chips />
          <Text style={styles.label}>{saving ? tr('From account') : tr('Into account')}</Text>
          <View style={styles.chips}>
            {accounts.map((a) => <Chip key={a.id} label={a.name} selected={acc === a.id} onPress={() => setAcc(a.id)} />)}
          </View>
          {!saving && paise > g.savedPaise ? <Text style={styles.warn}>{tr('Only {savedPaise} is saved in this goal.', { savedPaise: rupees(g.savedPaise) })}</Text> : null}
          {saving && g.targetPaise && paise >= p.remainingPaise && p.remainingPaise > 0 ? <Text style={styles.good}>{tr('This reaches your target.')}</Text> : null}
          <Button title={paise ? `${saving ? 'Save' : 'Take out'} ${rupees(paise)}` : saving ? tr('Save') : tr('Take out')} onPress={submit} />
          <Text style={styles.sheetHint}>{saving ? tr('Recorded as a Savings expense in Entries.') : tr('Recorded as income in Entries.')}</Text>
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function GoalForm({ goal, today, onCancel, onSaved }: { goal: Goal | null; today: string; onCancel: () => void; onSaved: (id: number) => void }) {
  const month = today.slice(0, 7);
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal?.targetPaise ? String(goal.targetPaise / 100) : '');
  const [hasMonth, setHasMonth] = useState(goal ? !!goal.targetMonth : true);
  const [by, setBy] = useState(goal?.targetMonth ?? addMonths(month, 11));
  const [icon, setIcon] = useState(goal?.icon ?? '');
  const [color, setColor] = useState(goal?.color ?? '');
  // until an icon is picked, it follows the name
  const look = icon ? { icon, color } : guessLook(name);
  const targetPaise = target.trim() === '' ? 0 : parseToPaise(target);

  const preview = useMemo(() => {
    if (!targetPaise || !hasMonth) return null;
    const p = goalPlan({ targetPaise, savedPaise: goal?.savedPaise ?? 0, targetMonth: by, monthPaise: goal?.monthPaise ?? 0, recentPaise: 0 }, today);
    if (p.status === 'reached') return tr('Already reached with what is saved.');
    if (p.status === 'overdue') return tr('That month has passed. Pick a later one.');
    return p.monthsLeft === 1 ? tr('Save about {amount} a month for 1 month.', { amount: rupees(p.monthlyPaise ?? 0) }) : tr('Save about {amount} a month for {n} months.', { amount: rupees(p.monthlyPaise ?? 0), n: p.monthsLeft });
  }, [targetPaise, hasMonth, by, goal, today]);

  const save = () => {
    if (targetPaise === null) return Alert.alert(tr('Check the target'), tr('Enter a number, or leave it empty.'));
    if (hasMonth && targetPaise && by < month) return Alert.alert(tr('Check the month'), tr('Pick this month or a later one.'));
    const opts = { targetMonth: hasMonth && targetPaise ? by : null, icon: look.icon, color: look.color };
    if (goal) {
      const err = updateGoal(goal.id, name, targetPaise, opts);
      if (err) return Alert.alert(tr('Cannot save'), err);
      return onSaved(goal.id);
    }
    const err = addGoal(name, targetPaise, opts);
    if (err) return Alert.alert(tr('Cannot save'), err);
    const id = goalIdByName(name);
    if (id !== null) onSaved(id);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <BackHeader title={goal ? tr('Edit goal') : tr('New goal')} onBack={onCancel} />

      <View style={styles.previewRow}>
        <IconBubble name={look.icon as IconName} color={look.color} size={52} />
        <View style={styles.flex}>
          <Text style={styles.label}>{tr('What are you saving for?')}</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={tr('e.g. New bike, Emergency fund')} placeholderTextColor={colors.muted} autoCapitalize="sentences" />
        </View>
      </View>

      <Text style={styles.label}>{tr('Icon')}</Text>
      <View style={styles.looks}>
        {GOAL_LOOKS.map((l) => {
          const on = look.icon === l.icon;
          return (
            <Pressable key={l.key} style={[styles.look, on && { borderColor: l.color, backgroundColor: tint(l.color, 0.12) }]} onPress={() => { setIcon(l.icon); setColor(l.color); }}
              accessibilityRole="button" accessibilityLabel={l.label} accessibilityState={{ selected: on }}>
              <Ionicons name={l.icon as IconName} size={22} color={l.color} />
              <Text style={styles.lookText} numberOfLines={1}>{l.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>{tr('Target amount (₹)')}</Text>
      <AmountInput value={target} onChangeText={setTarget} placeholder={tr('Leave empty for a fund with no limit')} />

      {targetPaise ? (
        <>
          <Text style={styles.label}>{tr('Reach it by')}</Text>
          <View style={styles.chips}>
            <Chip label={tr('No month')} selected={!hasMonth} onPress={() => setHasMonth(false)} />
            {[3, 6, 12, 24].map((n) => (
              <Chip key={n} label={n < 12 ? tr('{n} months', { n: n }) : n === 12 ? tr('1 year') : tr('2 years')} selected={hasMonth && by === addMonths(month, n - 1)} onPress={() => { setBy(addMonths(month, n - 1)); setHasMonth(true); }} />
            ))}
          </View>
          {hasMonth ? <DateField value={by} onChange={(v) => { setBy(v); setHasMonth(true); }} monthOnly /> : null}
          {preview ? (
            <View style={styles.planBox}>
              <Ionicons name="bulb-outline" size={18} color={colors.accent} />
              <Text style={styles.planText}>{preview}</Text>
            </View>
          ) : null}
        </>
      ) : null}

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
  group: { gap: 10 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, lineHeight: 18 },
  label: { marginTop: 8, fontSize: 13, color: colors.muted },
  warn: { fontSize: 12, color: colors.expense, fontWeight: '600', lineHeight: 18 },
  good: { fontSize: 12, color: colors.income, fontWeight: '700' },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  goalCard: { backgroundColor: colors.card, borderRadius: radius + 4, padding: 14, gap: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  amt: { fontSize: 16, fontWeight: '800', color: colors.text },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pct: { fontSize: 12, fontWeight: '700', color: colors.muted, minWidth: 34, textAlign: 'right' },
  overdue: { color: colors.expense, fontWeight: '700' },
  quickRow: { flexDirection: 'row' },
  quickBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 12, borderRadius: 18 },
  quickText: { fontWeight: '700', fontSize: 13 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  heroPct: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
  actionRow: { flexDirection: 'row', gap: 10 },
  bigBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: radius + 4 },
  bigBtnAlt: { backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  bigBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  infoLabel: { width: 96, fontSize: 13 },
  infoValue: { flex: 1, textAlign: 'right', fontWeight: '600' },
  linkRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius, backgroundColor: tint(colors.accent, 0.1) },
  chipDanger: { backgroundColor: tint(colors.expense, 0.1) },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  danger: { color: colors.expense, fontWeight: '700', fontSize: 14 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  previewRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  looks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  look: { width: '23%', alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: radius, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: colors.card },
  lookText: { fontSize: 11, color: colors.text },
  planBox: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: tint(colors.accent, 0.1), borderRadius: radius, padding: 12, marginTop: 4 },
  planText: { flex: 1, color: colors.text, fontWeight: '600', lineHeight: 20 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  flex1: { flex: 1 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingBottom: 20, paddingTop: 8, maxHeight: '85%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sheetBody: { gap: 6, paddingTop: 4 },
  sheetHint: { fontSize: 12, color: colors.muted, textAlign: 'center' },
});
