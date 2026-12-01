import { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Platform, Linking, AppState, Alert, TouchableOpacity } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { BlurView } from 'expo-blur';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './src/config/supabase';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthGateContext } from './src/context/AuthGate';
import { HabitsProvider, useHabits } from './src/context/HabitsContext';
import { rescheduleAllHabitReminders, runWatchdog } from './src/utils/notifications';
import {
  configureNotificationHandler,
  initializeNotificationService,
  checkMotivationalIntegrity,
  recordAppOpen,
} from './src/utils/notificationService';
import './src/utils/location';
import InstallBanner from './src/components/InstallBanner';

import OnboardingScreen from './src/screens/OnboardingScreen';
import WelcomeSetupScreen from './src/screens/WelcomeSetupScreen';
import AuthScreen       from './src/screens/AuthScreen';
import DashboardScreen  from './src/screens/DashboardScreen';
import TrackerScreen    from './src/screens/TrackerScreen';
import StatisticsScreen from './src/screens/StatisticsScreen';
import ProfileScreen    from './src/screens/ProfileScreen';

const Tab = createBottomTabNavigator();

// Module-level ref so the notification tap handler (outside any component) can navigate
const navigationRef = createNavigationContainerRef();

// ─── Tab Navigator (shown for both guest + logged-in users) ──────────────────
function TabNavigator() {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const TAB_BAR_HEIGHT = 64 + bottomInset;
  const navigationTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.bg,
      card: theme.bg,
      text: theme.text,
      border: theme.bg,
      primary: theme.primary,
      notification: theme.primary,
    },
  };
  const tabs = {
    Dashboard: {
      icon: 'home',
      label: 'Home',
      accent: '#e76f78',
    },
    Tracker: {
      icon: 'checkmark-circle',
      label: 'Disciplines',
      accent: '#8b5cf6',
    },
    Stats: {
      icon: 'stats-chart',
      label: 'Stats',
      accent: '#0ea5a4',
    },
    Profile: {
      icon: 'person',
      label: 'Profile',
      accent: '#d9469b',
    },
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      style={{ backgroundColor: theme.bg }}
    >
      <StatusBar
        style={isDark ? 'light' : 'dark'}
        backgroundColor={theme.bg}
      />
      <Tab.Navigator
        screenOptions={({ route }) => ({
          tabBarIcon: ({ focused, color, size }) => {
            const tab = tabs[route.name];
            const tint = focused ? tab.accent : color;
            return (
              <View
                style={[
                  styles.tabPill,
                  focused && { backgroundColor: tab.accent + '20' },
                ]}
              >
                <Ionicons
                  name={focused ? tab.icon : `${tab.icon}-outline`}
                  size={size}
                  color={tint}
                />
                {focused && (
                  <Text style={[styles.tabPillLabel, { color: tint }]}>
                    {tab.label}
                  </Text>
                )}
              </View>
            );
          },
          tabBarActiveTintColor:   theme.text,
          tabBarInactiveTintColor: theme.subtext,
          tabBarShowLabel: false,
          tabBarAccessibilityLabel: tabs[route.name].label,
          headerShown: false,
          tabBarStyle: {
            backgroundColor: theme.bg,
            borderTopWidth: 0,
            elevation: 0,
            height:          TAB_BAR_HEIGHT,
            paddingBottom:   bottomInset,
            paddingTop:      4,
          },
          sceneContainerStyle: { backgroundColor: theme.bg },
          tabBarBackground: () => (
            <View
              style={[
                styles.tabBarBackground,
                { backgroundColor: theme.bg },
              ]}
            >
              <View
                style={[
                  styles.tabBarCapsule,
                  {
                    backgroundColor: isDark
                      ? 'rgba(51,65,85,0.68)'
                      : 'rgba(255,255,255,0.82)',
                    bottom: bottomInset + 4,
                    shadowOpacity: isDark ? 0.3 : 0.08,
                    borderColor: isDark
                      ? 'rgba(255,255,255,0.2)'
                      : 'rgba(255,255,255,0.96)',
                  },
                ]}
              >
                <BlurView
                  intensity={isDark ? 80 : 65}
                  tint={
                    Platform.OS === 'ios'
                      ? isDark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'
                      : isDark ? 'dark' : 'light'
                  }
                  blurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : 'none'}
                  style={styles.tabBarBlur}
                />
              </View>
            </View>
          ),
          tabBarItemStyle: { paddingVertical: 5 },
        })}
      >
        <Tab.Screen name="Dashboard" component={DashboardScreen} />
        <Tab.Screen name="Tracker"   component={TrackerScreen} />
        <Tab.Screen name="Stats"     component={StatisticsScreen} />
        <Tab.Screen name="Profile"   component={ProfileScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = {
  tabBarBackground: {
    ...StyleSheet.absoluteFillObject,
  },
  tabBarCapsule: {
    position: 'absolute',
    top: 4,
    left: 18,
    right: 18,
    borderRadius: 32,
    borderWidth: 1,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 5 },
    shadowRadius: 14,
    elevation: 8,
  },
  tabBarBlur: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 32,
    overflow: 'hidden',
  },
  tabPill: {
    minWidth: 42,
    height: 40,
    paddingHorizontal: 9,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  tabPillLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
};


// ─── Inner app (has access to ThemeContext) ───────────────────────────────────
function MainApp({ session, onboarded, recoveryPending, setupCompleteUserId, onOnboardingDone, onSetupDone, onBlockClose, onUnblockClose, onPasswordRecovery }) {
  const { theme } = useTheme();

  // Still loading
  if (onboarded === undefined || session === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.bg }}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  // First launch: show onboarding
  if (!onboarded) {
    return <OnboardingScreen onDone={onOnboardingDone} />;
  }

  if (recoveryPending) {
    return <AuthScreen onBlockClose={onBlockClose} onUnblockClose={onUnblockClose} onPasswordRecovery={onPasswordRecovery} />;
  }

  // Onboarded but not logged in: show auth screen
  if (!session) {
    return <AuthScreen onBlockClose={onBlockClose} onUnblockClose={onUnblockClose} onPasswordRecovery={onPasswordRecovery} />;
  }

  if (
    session.user.user_metadata?.habitflow_onboarding_complete === false &&
    setupCompleteUserId !== session.user.id
  ) {
    return <WelcomeSetupScreen user={session.user} onComplete={onSetupDone} />;
  }

  // Logged in: show tabs
  return <TabNavigator />;
}

function ThemedAppSurface(props) {
  const { theme } = useTheme();
  const { online, syncStatus, syncError, pendingCount, retrySync } = useHabits();
  const showSyncStatus = !online || pendingCount > 0;
  const syncMessage = !online
    ? 'Offline — saved habits are available on this device.'
    : syncStatus === 'error'
      ? `Saved locally; sync failed. Tap to retry.${syncError ? ` ${syncError}` : ''}`
      : syncStatus === 'syncing'
        ? `Syncing ${pendingCount} saved change${pendingCount === 1 ? '' : 's'}…`
        : `${pendingCount} saved change${pendingCount === 1 ? '' : 's'} waiting to sync.`;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {showSyncStatus ? (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={!online || syncStatus === 'syncing'}
          onPress={retrySync}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 9,
            backgroundColor: theme.card,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.primary,
          }}
        >
          <Text style={{ color: theme.text, fontSize: 13, textAlign: 'center' }}>{syncMessage}</Text>
        </TouchableOpacity>
      ) : null}
      <MainApp {...props} />
      <InstallBanner bottomOffset={props.session?.user ? 96 : 20} />
    </View>
  );
}

configureNotificationHandler();

// ─── Root App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [session,   setSession]   = useState(undefined);
  const [onboarded, setOnboarded] = useState(undefined);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [setupCompleteUserId, setSetupCompleteUserId] = useState(null);
  const blockSignupSignOut = useRef(false);
  const notifSubRef        = useRef(null);

  useEffect(() => {
    // Load onboarding flag
    AsyncStorage.getItem('@habitflow_onboarded').then(v => setOnboarded(!!v));

    // Load session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    // Handle email confirmation deep links
    const handleDeepLink = async (url) => {
      if (!url) return;
      const parsedUrl = new URL(url);
      const queryParams = new URLSearchParams(parsedUrl.search);
      const fragmentParams = new URLSearchParams(parsedUrl.hash.slice(1));
      const getParam = (key) => fragmentParams.get(key) || queryParams.get(key);
      const errorDescription = getParam('error_description');
      if (errorDescription) {
        Alert.alert('Email verification failed', errorDescription);
        return;
      }

      const access_token  = getParam('access_token');
      const refresh_token = getParam('refresh_token');
      if (access_token && refresh_token) {
        const { error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) {
          Alert.alert('Email verification failed', error.message);
        }
      }
    };

    // Notification tap → navigate to the relevant screen
    import('expo-notifications').then(N => {
      notifSubRef.current = N.addNotificationResponseReceivedListener(response => {
        const data = response.notification.request.content.data ?? {};
        if (!navigationRef.isReady()) return;
        // Habit alarm tap → open Tracker; motivational/streak tap → open Dashboard
        const target = data.habitId ? 'Tracker' : 'Dashboard';
        navigationRef.navigate(target);
      });
    }).catch(() => {});

    // Re-register all habit alarms on startup (handles app update / alarm loss)
    rescheduleAllHabitReminders().catch(() => {});

    // Initialize Native Notify push registration + motivational reminders.
    // Session may not be resolved yet — use null for now; re-runs on auth change below.
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      initializeNotificationService(s?.user?.id ?? null).catch(() => {});
      recordAppOpen().catch(() => {});
    });

    Linking.getInitialURL()
      .then(handleDeepLink)
      .catch(error => Alert.alert('Could not open verification link', error.message));
    const linkSub = Linking.addEventListener('url', ({ url }) => {
      handleDeepLink(url).catch(error => {
        Alert.alert('Could not open verification link', error.message);
      });
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryPending(true);
      setSession(sess);
      if (event === 'SIGNED_OUT' && !blockSignupSignOut.current) {
        // Real logout — send user back to onboarding
        AsyncStorage.removeItem('@habitflow_onboarded');
        setOnboarded(false);
        setSetupCompleteUserId(null);
      }
    });
    return () => {
      subscription.unsubscribe();
      linkSub.remove();
      notifSubRef.current?.remove();
    };
  }, []);

  // ── Watchdog: re-check all alarms whenever the app comes to the foreground ──
  // runWatchdog        → repairs missing habit alarms + detects timezone change (rate-limited 1×/hr)
  // checkMotivationalIntegrity → repairs missing motivational/streak alarms (rate-limited inside)
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        runWatchdog().catch(() => {});
        checkMotivationalIntegrity().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const handleOnboardingDone = useCallback(() => setOnboarded(true), []);
  const handleSetupDone = useCallback(() => {
    setSetupCompleteUserId(session?.user?.id ?? null);
  }, [session?.user?.id]);
  const handleBlockClose     = useCallback(() => { blockSignupSignOut.current = true;  }, []);
  const handleUnblockClose   = useCallback(() => {
    blockSignupSignOut.current = false;
    setRecoveryPending(false);
  }, []);
  const handlePasswordRecovery = useCallback(() => setRecoveryPending(true), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <HabitsProvider key={session?.user?.id ?? 'guest'} userId={session?.user?.id ?? null}>
            <AuthGateContext.Provider value={{ openAuth: () => {} }}>
              <ThemedAppSurface
                session={session}
                onboarded={onboarded}
                recoveryPending={recoveryPending}
                setupCompleteUserId={setupCompleteUserId}
                onOnboardingDone={handleOnboardingDone}
                onSetupDone={handleSetupDone}
                onBlockClose={handleBlockClose}
                onUnblockClose={handleUnblockClose}
                onPasswordRecovery={handlePasswordRecovery}
              />
            </AuthGateContext.Provider>
          </HabitsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
