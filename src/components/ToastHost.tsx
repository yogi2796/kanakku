import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { ToastAction, onToast } from '../toast';
import { colors } from '../theme';

export default function ToastHost() {
  const [message, setMessage] = useState('');
  const [action, setAction] = useState<ToastAction | undefined>(undefined);
  const [visible, setVisible] = useState(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const [timer] = useState<{ id: ReturnType<typeof setTimeout> | null }>({ id: null });

  useEffect(
    () =>
      onToast((m, a) => {
        setMessage(m);
        setAction(a);
        setVisible(true);
        if (timer.id) clearTimeout(timer.id);
        Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
        timer.id = setTimeout(() => {
          Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setVisible(false));
        }, a ? 4500 : m.length > 60 ? 4500 : 2200); // longer messages (such as spending alerts) stay longer
      }),
    [opacity, timer],
  );

  const press = () => {
    action?.onPress();
    setVisible(false);
    opacity.setValue(0);
  };

  return (
    <Animated.View pointerEvents={visible && action ? 'box-none' : 'none'} style={[styles.wrap, { opacity }]}>
      <View style={styles.pill}>
        <Text style={styles.text}>{message}</Text>
        {action ? (
          <Pressable onPress={press} hitSlop={12} accessibilityRole="button">
            <Text style={styles.action}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: colors.text, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 24 },
  text: { color: colors.bg, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  action: { color: colors.accentFill === colors.accent ? '#9db4ff' : colors.accent, fontWeight: '800', fontSize: 14 },
});
