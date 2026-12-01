import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Shows an "Add to Home Screen" nudge banner on iOS Safari.
 * Dismissed permanently once the user taps the X.
 * Uses AsyncStorage so it works on both native and web.
 */
export default function InstallBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Only relevant on web — skip entirely on native iOS/Android
    if (Platform.OS !== 'web') return;

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.navigator.standalone === true;

    if (!isIOS || isStandalone) return;

    AsyncStorage.getItem('pwa-banner-dismissed').then(val => {
      if (!val) setVisible(true);
    });
  }, []);

  const dismiss = () => {
    AsyncStorage.setItem('pwa-banner-dismissed', '1');
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.icon}>📲</Text>
      <View style={styles.textWrap}>
        <Text style={styles.title}>Install Discipline Tracker</Text>
        <Text style={styles.subtitle}>
          Tap <Text style={styles.bold}>Share</Text> then{' '}
          <Text style={styles.bold}>"Add to Home Screen"</Text>
        </Text>
      </View>
      <TouchableOpacity onPress={dismiss} style={styles.close} accessibilityLabel="Dismiss">
        <Text style={styles.closeText}>✕</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    bottom: 20,
    left: 16,
    right: 16,
    backgroundColor: '#16a34a',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 9999,
  },
  icon: { fontSize: 28, marginRight: 10 },
  textWrap: { flex: 1 },
  title: { color: '#fff', fontWeight: '700', fontSize: 15 },
  subtitle: { color: '#d1fae5', fontSize: 13, marginTop: 2 },
  bold: { fontWeight: '700', color: '#fff' },
  close: { padding: 6 },
  closeText: { color: '#fff', fontSize: 18 },
});
