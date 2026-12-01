import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@habitflow_dark_mode';

export const lightTheme = {
  bg:       '#f8fafc',
  card:     '#ffffff',
  cardAlt:  '#f9fafb',
  text:     '#111827',
  subtext:  '#6b7280',
  border:   '#e5e7eb',
  mutedBg:  '#f3f4f6',
  primary:  '#10b981',
  tabBar:   '#ffffff',
  inputBg:  '#f9fafb',
  // overlays & special
  overlay:  'rgba(0,0,0,0.4)',
  progressBar: 'rgba(255,255,255,0.3)',
  badgeBg:  'rgba(255,255,255,0.25)',
  isDark:   false,
};

export const darkTheme = {
  bg:       '#0f172a',
  card:     '#1e293b',
  cardAlt:  '#1e293b',
  text:     '#f1f5f9',
  subtext:  '#94a3b8',
  border:   '#334155',
  mutedBg:  '#0f172a',
  primary:  '#10b981',
  tabBar:   '#1e293b',
  inputBg:  '#0f172a',
  overlay:  'rgba(0,0,0,0.7)',
  progressBar: 'rgba(255,255,255,0.2)',
  badgeBg:  'rgba(255,255,255,0.15)',
  isDark:   true,
};

const ThemeContext = createContext({
  theme: lightTheme,
  isDark: false,
  toggleTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(val => {
      if (val === 'true') setIsDark(true);
    });
  }, []);

  const toggleTheme = async () => {
    const next = !isDark;
    setIsDark(next);
    await AsyncStorage.setItem(STORAGE_KEY, String(next));
  };

  const value = useMemo(() => ({
    theme: isDark ? darkTheme : lightTheme,
    isDark,
    toggleTheme,
  }), [isDark]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
