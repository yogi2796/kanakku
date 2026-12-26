import React, { useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { pickReceipt } from '../receipts';
import { colors, radius, tint } from '../theme';
import { tr } from '../i18n';

// A receipt photo for an entry: add from the camera or gallery, view full screen, or remove.
export default function ReceiptField({ uri, onChange }: { uri: string | null; onChange: (uri: string | null) => void }) {
  const [viewing, setViewing] = useState(false);
  const [broken, setBroken] = useState(false);

  const add = (source: 'camera' | 'gallery') => {
    void pickReceipt(source).then((r) => {
      if (!r) return;
      if ('error' in r) Alert.alert(tr('No photo'), r.error);
      else {
        setBroken(false);
        onChange(r.uri);
      }
    });
  };
  const choose = () =>
    Alert.alert(tr('Receipt photo'), tr('Take a photo of the bill, or pick one you already have.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Gallery'), onPress: () => add('gallery') },
      { text: tr('Camera'), onPress: () => add('camera') },
    ]);
  const remove = () =>
    Alert.alert(tr('Remove the photo?'), tr('The receipt photo is deleted from this entry.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Remove'), style: 'destructive', onPress: () => onChange(null) },
    ]);

  if (!uri) {
    return (
      <Pressable style={styles.add} onPress={choose} accessibilityRole="button">
        <Ionicons name="camera" size={18} color={colors.accent} />
        <Text style={styles.addText}>{tr('Add receipt photo (optional)')}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.box}>
      <Pressable onPress={() => setViewing(true)} accessibilityRole="imagebutton" accessibilityLabel={tr('View the receipt photo')}>
        {broken ? (
          <View style={[styles.thumb, styles.missing]}>
            <Ionicons name="image-outline" size={22} color={colors.muted} />
          </View>
        ) : (
          <Image source={{ uri }} style={styles.thumb} onError={() => setBroken(true)} />
        )}
      </Pressable>
      <View style={styles.flex}>
        <Text style={styles.title}>{tr('Receipt photo')}</Text>
        <Text style={styles.meta}>{broken ? tr('The photo is not on this phone (photos are not in backups).') : tr('Tap the photo to see it full size.')}</Text>
        <View style={styles.actions}>
          <Pressable onPress={choose} hitSlop={8} accessibilityRole="button"><Text style={styles.link}>{tr('Replace')}</Text></Pressable>
          <Pressable onPress={remove} hitSlop={8} accessibilityRole="button"><Text style={[styles.link, styles.danger]}>{tr('Remove')}</Text></Pressable>
        </View>
      </View>
      <Modal visible={viewing && !broken} transparent animationType="fade" onRequestClose={() => setViewing(false)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(false)} accessibilityLabel={tr('Close the photo')}>
          <Image source={{ uri }} style={styles.full} resizeMode="contain" />
          <View style={styles.close}><Ionicons name="close" size={26} color="#ffffff" /></View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 3 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius, backgroundColor: tint(colors.accent, 0.08) },
  addText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  box: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius, padding: 10 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.line },
  missing: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted, lineHeight: 16 },
  actions: { flexDirection: 'row', gap: 18, marginTop: 2 },
  link: { color: colors.accent, fontWeight: '700' },
  danger: { color: colors.expense },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%', height: '85%' },
  close: { position: 'absolute', top: 44, right: 20 },
});
