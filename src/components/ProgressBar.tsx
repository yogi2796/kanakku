import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

// A bar that grows smoothly to its value (0 to 100).
export default function ProgressBar({ pct, color = colors.income, height = 8, trackColor }: { pct: number; color?: string; height?: number; trackColor?: string }) {
  const [w] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(w, { toValue: Math.max(0, Math.min(100, pct)), duration: 500, useNativeDriver: false }).start();
  }, [pct, w]);
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }, trackColor ? { backgroundColor: trackColor } : null]}>
      <Animated.View style={{ height, backgroundColor: color, borderRadius: height / 2, width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { backgroundColor: colors.line, overflow: 'hidden' },
});
