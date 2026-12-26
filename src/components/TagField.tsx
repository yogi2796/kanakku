import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip } from './ui';
import { listTags } from '../db';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

// A short label such as "Amma" or "School" to group entries by person or purpose.
export default function TagField({ value, onChange }: { value: string; onChange: (tag: string) => void }) {
  const [known] = useState<string[]>(() => listTags().slice(0, 8));
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{tr('For whom / tag (optional)')}</Text>
      {known.length > 0 && (
        <View style={styles.chips}>
          {known.map((t) => (
            <Chip key={t} label={t} selected={value === t} onPress={() => onChange(value === t ? '' : t)} />
          ))}
        </View>
      )}
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={tr('e.g. Amma, School, Trip')}
        placeholderTextColor={colors.muted}
        maxLength={24}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: 10, fontSize: 13, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { fontSize: 16, color: colors.text, backgroundColor: colors.card, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 12 },
});
