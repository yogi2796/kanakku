import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Shell from '../components/Shell';
import { BudgetRow, budgetRows, setBudget } from '../db';
import AmountInput from '../components/AmountInput';
import ProgressBar from '../components/ProgressBar';
import { Button } from '../components/ui';
import { currentMonth, parseToPaise, rupees } from '../format';
import { showToast } from '../toast';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

function limitText(rows: BudgetRow[]): Record<number, string> {
  const t: Record<number, string> = {};
  for (const x of rows) t[x.categoryId] = x.limitPaise ? String(x.limitPaise / 100) : '';
  return t;
}

export default function BudgetsScreen({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<BudgetRow[]>(() => budgetRows(currentMonth()));
  const [text, setText] = useState<Record<number, string>>(() => limitText(budgetRows(currentMonth())));

  const load = () => {
    const r = budgetRows(currentMonth());
    setRows(r);
    setText(limitText(r));
  };

  const save = () => {
    for (const r of rows) {
      const raw = (text[r.categoryId] ?? '').trim();
      if (raw === '') {
        setBudget(r.categoryId, null);
        continue;
      }
      const paise = parseToPaise(raw);
      if (paise === null) return Alert.alert(tr('Check the amount'), tr('"{raw}" for {name} is not a valid amount.', { raw: raw, name: r.name }));
      setBudget(r.categoryId, paise);
    }
    load();
    showToast(tr('Budgets saved'));
  };

  return (
    <Shell title={tr('Monthly budgets')} onBack={onBack}>
      <Text style={styles.meta}>{tr('Set a limit per category. Leave it empty for no limit. Home shows how much you have used.')}</Text>
      {rows.map((r) => {
        const pct = r.limitPaise ? Math.min(100, Math.round((r.spentPaise / r.limitPaise) * 100)) : 0;
        const over = r.limitPaise !== null && r.spentPaise > r.limitPaise;
        return (
          <View key={r.categoryId} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.name}>{r.name}</Text>
              <View style={styles.limitBox}>
                <AmountInput onCard value={text[r.categoryId] ?? ''} onChangeText={(v) => setText((t) => ({ ...t, [r.categoryId]: v }))} placeholder={tr('No limit')} />
              </View>
            </View>
            <Text style={[styles.meta, over && styles.over]}>
              {tr('This month: {spentPaise}', { spentPaise: rupees(r.spentPaise) })}
              {r.limitPaise ? tr(' of {limitPaise}{v}', { limitPaise: rupees(r.limitPaise), v: over ? tr(' (over budget)') : '' }) : ''}
            </Text>
            {r.limitPaise ? (
              <ProgressBar pct={pct} color={over ? colors.expense : colors.income} />
            ) : null}
          </View>
        );
      })}
      <Button title={tr('Save budgets')} onPress={save} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  meta: { fontSize: 12, color: colors.muted },
  over: { color: colors.expense, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  limitBox: { width: 150 },
  name: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  input: { width: 120, fontSize: 16, color: colors.text, backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, textAlign: 'right' },
  track: { height: 8, backgroundColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.income },
  fillOver: { backgroundColor: colors.expense },
  save: { marginTop: 8, backgroundColor: colors.accentFill, borderRadius: radius, paddingVertical: 15, alignItems: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
