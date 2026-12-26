import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import { tr } from '../i18n';

// Floating "+" that opens the Add screen from anywhere.
export default function Fab() {
  const navigation = useNavigation();
  return (
    <Pressable
      style={styles.fab}
      onPress={() => navigation.navigate('Add' as never)}
      accessibilityRole="button"
      accessibilityLabel={tr('Add an entry')}
    >
      <Ionicons name="add" size={30} color="#ffffff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.accentFill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
});
