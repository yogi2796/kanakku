import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './ui';
import { colors } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export default function EmptyState(props: { icon: IconName; title: string; text?: string; buttonLabel?: string; onPress?: () => void }) {
  return (
    <View style={styles.box}>
      <Ionicons name={props.icon} size={44} color={colors.muted} />
      <Text style={styles.title}>{props.title}</Text>
      {props.text ? <Text style={styles.text}>{props.text}</Text> : null}
      {props.buttonLabel && props.onPress ? <Button title={props.buttonLabel} onPress={props.onPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 6, paddingVertical: 28, paddingHorizontal: 12 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
  text: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
});
