import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Shows an "Add to Home Screen" nudge banner on iOS Safari.
 * Dismissed permanently once the user taps the X.
 * Uses AsyncStorage so it works on both native and web.
 */
export default function InstallBanner({ bottomOffset = 20 }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Only relevant on web — skip entirely on native iOS/Android
    if (Platform.OS !== 'web') return;

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;

    if (!isIOS || isStandalone) return;

    AsyncStorage.getItem('pwa-banner-dismissed').then(val => {
      if (!val) setVisible(true);
    }).catch(error => console.error('[InstallBanner] Could not read install prompt preference:', error));
  }, []);

  const dismiss = () => {
    AsyncStorage.setItem('pwa-banner-dismissed', '1').catch(error => {
      console.error('[InstallBanner] Could not save install prompt preference:', error);
    });
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <View style={[styles.banner, { bottom: bottomOffset }]}>
      <Text style={styles.icon}>📲</Text>
      <View style={styles.textWrap}>
        <Text style={styles.title}>Install Discipline Tracker</Text>
        <Text style={styles.subtitle}>
          Open in Safari, tap <Text style={styles.bold}>Share</Text>, then{' '}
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
