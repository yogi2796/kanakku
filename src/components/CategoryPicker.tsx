import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, SUB_SEPARATOR } from '../db';
import { colors, radius, tint } from '../theme';
import { Chip } from './ui';
import { tr } from '../i18n';

// "Entertainment › Movies" for a sub-category, the plain name for a main category.
export function categoryLabel(categories: Category[], id: number | null): string {
  const c = categories.find((x) => x.id === id);
  if (!c) return '';
  const parent = c.parentId === null ? null : categories.find((x) => x.id === c.parentId);
  return parent ? `${parent.name}${SUB_SEPARATOR}${c.name}` : c.name;
}

// Main categories as chips. Picking one that has sub-categories opens a second row below it; leaving
// "General" picked files the entry under the main category itself.
export default function CategoryPicker(props: { categories: Category[]; value: number | null; onChange: (id: number) => void }) {
  const { categories, value, onChange } = props;
  const mains = categories.filter((c) => c.parentId === null);
  const selected = categories.find((c) => c.id === value);
  const mainId = selected ? (selected.parentId ?? selected.id) : null;
  const main = mains.find((m) => m.id === mainId);
  const subs = categories.filter((c) => c.parentId !== null && c.parentId === mainId);
  const hasSubs = new Set(categories.filter((c) => c.parentId !== null).map((c) => c.parentId));

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {mains.map((m) => (
          <Chip key={m.id} label={hasSubs.has(m.id) ? `${m.name}  \u25be` : m.name} selected={m.id === mainId} onPress={() => onChange(m.id)} />
        ))}
      </View>
      {main && subs.length > 0 ? (
        <View style={styles.subBox}>
          <View style={styles.subHead}>
            <Ionicons name="return-down-forward" size={16} color={colors.accent} />
            <Text style={styles.subTitle}>{tr('{name}: which one? (optional)', { name: main.name })}</Text>
          </View>
          <View style={styles.chips}>
            <Chip label={tr('General')} selected={value === main.id} onPress={() => onChange(main.id)} />
            {subs.map((s) => (
              <Chip key={s.id} label={s.name} selected={value === s.id} onPress={() => onChange(s.id)} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subBox: { gap: 8, padding: 10, borderRadius: radius, backgroundColor: tint(colors.accent, 0.08), borderWidth: 1, borderColor: tint(colors.accent, 0.2) },
  subHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subTitle: { fontSize: 13, fontWeight: '600', color: colors.accent },
});
