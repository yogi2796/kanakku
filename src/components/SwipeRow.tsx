import React, { useMemo, useState } from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';
import { confirmDelete } from '../confirm';
import { tr } from '../i18n';

const THRESHOLD = 90;

// Drag a row to the left past the threshold to delete it; the row stays open while the app asks to confirm.
// Built on PanResponder, so it needs no extra package.
export default function SwipeRow({ children, onDelete, confirmTitle, confirmMessage = 'You can undo right after.' }: {
  children: React.ReactNode;
  onDelete: () => void;
  confirmTitle: string;
  confirmMessage?: string;
}) {
  const [x] = useState(() => new Animated.Value(0));
  const pan = useMemo(
    () =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderMove: (_, g) => {
        if (g.dx < 0) x.setValue(g.dx);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx < -THRESHOLD) {
          Animated.spring(x, { toValue: -THRESHOLD, useNativeDriver: true }).start();
          confirmDelete(
            confirmTitle,
            confirmMessage,
            () => Animated.timing(x, { toValue: -Dimensions.get('window').width, duration: 150, useNativeDriver: true }).start(() => onDelete()),
            () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
          );
        } else {
          Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
    [x, onDelete, confirmTitle, confirmMessage],
  );

  return (
    <View style={styles.wrap}>
      {/* Fades in only while dragging, so its red never shows around the row's rounded corners at rest. */}
      <Animated.View style={[styles.behind, { opacity: x.interpolate({ inputRange: [-40, -1, 0], outputRange: [1, 0, 0], extrapolate: 'clamp' }) }]}>
        <Text style={styles.behindText}>{tr('Delete')}</Text>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius + 4, overflow: 'hidden' },
  behind: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.expense, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 24 },
  behindText: { color: '#ffffff', fontWeight: '700' },
});
