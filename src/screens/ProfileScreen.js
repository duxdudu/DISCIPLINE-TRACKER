import { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Modal, ActivityIndicator, Linking, Platform, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../config/supabase';
import { useTheme } from '../context/ThemeContext';
import { useHabits } from '../context/HabitsContext';
import {
  requestPermissions, scheduleHabitReminder, cancelAllReminders,
  saveNotifEnabled, getNotifEnabled, getSavedReminderTime,
  shouldPromptExactAlarm, openExactAlarmSettings,
  requestBatteryOptimizationExemptionOnce, showOemBatteryGuidance,
} from '../utils/notifications';
import { calcXP, levelFromXP, levelTitle, levelProgress, xpIntoLevel, xpForCurrentLevel } from '../utils/xp';
import {
  requestLocationPermission, saveCurrentAsHome, getHomeLocation,
  startHomeGeofence, stopHomeGeofence, getLocationNotifEnabled,
} from '../utils/location';
import { hapticLight, hapticSuccess, hapticWarning } from '../utils/haptics';
import TextInput from '../components/AppTextInput';

// ── Badge definitions ──────────────────────────────────────────────────────────
const BADGES = [
  {
    id: 'first_step',  icon: 'footsteps',    color: '#10b981', bg: '#d1fae5',
    name: 'First Step',   desc: 'Complete your first discipline',
    unlocked: (s) => s.total >= 1,
  },
  {
    id: 'week_warrior', icon: 'flame',       color: '#f59e0b', bg: '#fef3c7',
    name: 'Week Warrior', desc: '7-day streak',
    unlocked: (s) => s.streak >= 7,
  },
  {
    id: 'consistent',  icon: 'checkmark-done', color: '#3b82f6', bg: '#dbeafe',
    name: 'Consistent',   desc: '30 total completions',
    unlocked: (s) => s.total >= 30,
  },
  {
    id: 'on_fire',     icon: 'bonfire',      color: '#ef4444', bg: '#fee2e2',
    name: 'On Fire',      desc: '14-day streak',
    unlocked: (s) => s.streak >= 14,
  },
  {
    id: 'collector',   icon: 'layers',       color: '#8b5cf6', bg: '#ede9fe',
    name: 'Collector',    desc: '5+ active disciplines',
    unlocked: (s) => s.habitCount >= 5,
  },
  {
    id: 'century',     icon: 'trophy',       color: '#f59e0b', bg: '#fef3c7',
    name: 'Century Club', desc: '100 total completions',
    unlocked: (s) => s.total >= 100,
  },
  {
    id: 'clean_sweep', icon: 'sparkles',     color: '#06b6d4', bg: '#ecfeff',
    name: 'Clean Sweep',  desc: 'All disciplines done today',
    unlocked: (s) => s.cleanSweep,
  },
  {
    id: 'dedicated',   icon: 'medal',        color: '#10b981', bg: '#d1fae5',
    name: 'Dedicated',    desc: '30-day streak',
    unlocked: (s) => s.streak >= 30,
  },
];

const TIME_PRESETS = [
  { label: '7 AM',  hour: 7,  minute: 0 },
  { label: '12 PM', hour: 12, minute: 0 },
  { label: '8 PM',  hour: 20, minute: 0 },
];

export default function ProfileScreen() {
  const { theme, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { habits } = useHabits();

  const [userEmail, setUserEmail]               = useState('');
  const [userName, setUserName]                 = useState('');
  const [editingProfile, setEditingProfile]     = useState(false);
  const [editName, setEditName]                 = useState('');
  const [savingProfile, setSavingProfile]       = useState(false);
  const [notifEnabled, setNotifEnabled]         = useState(false);
  const [reminderHour, setReminderHour]         = useState(20);
  const [badgeStats, setBadgeStats]             = useState({ total: 0, streak: 0, habitCount: 0, cleanSweep: false });
  const [xpData, setXpData]                     = useState({ xp: 0, level: 1, title: 'Beginner', progress: 0, into: 0, total: 80 });
  const [activeModal, setActiveModal]           = useState(null); // 'about' | 'help' | 'rate' | 'contact'
  const [starRating, setStarRating]             = useState(0);
  const [rated, setRated]                       = useState(false);
  const [contactSubject, setContactSubject]     = useState('');
  const [contactMsg, setContactMsg]             = useState('');
  const [sendingContact, setSendingContact]     = useState(false);
  const [notifPermGranted, setNotifPermGranted] = useState(false);

  // Location reminder state
  const [locEnabled, setLocEnabled]             = useState(false);
  const [homeLocation, setHomeLocation]         = useState(null); // { latitude, longitude }
  const [locLoading, setLocLoading]             = useState(false);

  useFocusEffect(useCallback(() => { loadProfile(); }, []));

  const loadProfile = async () => {
    try {
      const enabled = await getNotifEnabled();
      setNotifEnabled(enabled);
      const { hour } = await getSavedReminderTime();
      setReminderHour(hour);

      const locOn = await getLocationNotifEnabled();
      const home = await getHomeLocation();
      setLocEnabled(locOn);
      setHomeLocation(home);

      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (user?.email) setUserEmail(user.email);
      const savedName = user?.user_metadata?.full_name || user?.user_metadata?.name || '';
      setUserName(savedName);
    } catch (e) { console.error(e); }
  };

  // Recompute badge stats + XP whenever habits change (from shared context)
  useMemo(() => {
    if (!habits.length) return;
    const today = new Date().toISOString().split('T')[0];
    let total = 0;
    habits.forEach(h => { if (h.completions) total += Object.keys(h.completions).length; });

    let streak = 0;
    const check = new Date();
    while (habits.length > 0) {
      const ds = check.toISOString().split('T')[0];
      if (habits.every(h => h.completions?.[ds])) { streak++; check.setDate(check.getDate() - 1); }
      else break;
    }

    const cleanSweep = habits.every(h => h.completions?.[today]);
    setBadgeStats({ total, streak, habitCount: habits.length, cleanSweep });

    const xp = calcXP(habits);
    const level = levelFromXP(xp);
    setXpData({
      xp, level,
      title:    levelTitle(level),
      progress: levelProgress(xp),
      into:     xpIntoLevel(xp),
      total:    xpForCurrentLevel(xp),
    });
  }, [habits]);

  const handleToggleLocation = async (value) => {
    hapticLight();
    if (value) {
      setLocLoading(true);
      try {
        const granted = await requestLocationPermission();
        if (!granted) {
          hapticWarning();
          Alert.alert(
            'Permission Required',
            'Please grant "Always" location access in your device settings so Discipline Tracker can detect when you arrive home.',
          );
          setLocLoading(false);
          return;
        }
        const home = await saveCurrentAsHome();
        await startHomeGeofence(home.latitude, home.longitude);
        setHomeLocation(home);
        setLocEnabled(true);
        hapticSuccess();
        Alert.alert(
          'Home location saved 🏠',
          `We'll remind you to check your disciplines when you arrive within 200 m of this spot.\n\nLat ${home.latitude.toFixed(4)}, Lon ${home.longitude.toFixed(4)}`,
        );
      } catch (e) {
        console.error(e);
        Alert.alert('Error', 'Could not get your location. Please try again.');
      } finally {
        setLocLoading(false);
      }
    } else {
      await stopHomeGeofence();
      setLocEnabled(false);
      setHomeLocation(null);
      hapticLight();
    }
  };

  const handleUpdateHome = async () => {
    hapticLight();
    setLocLoading(true);
    try {
      const home = await saveCurrentAsHome();
      await startHomeGeofence(home.latitude, home.longitude);
      setHomeLocation(home);
      hapticSuccess();
      Alert.alert('Home updated 🏠', `New home: ${home.latitude.toFixed(4)}, ${home.longitude.toFixed(4)}`);
    } catch (e) {
      Alert.alert('Error', 'Could not update home location.');
    } finally {
      setLocLoading(false);
    }
  };

  const handleToggleNotif = async (value) => {
    if (value) {
      const granted = await requestPermissions();
      if (!granted) {
        Alert.alert('Permission Required', 'Please enable notifications in your device settings to use this feature.');
        return;
      }
      // Battery optimization + OEM guidance (shown once, same as TrackerScreen)
      requestBatteryOptimizationExemptionOnce().catch(() => {});
      showOemBatteryGuidance().catch(() => {});
      // Android 12+: SCHEDULE_EXACT_ALARM must be granted manually by the user
      const needsExact = await shouldPromptExactAlarm();
      if (needsExact) {
        Alert.alert(
          'One More Step',
          'To make sure reminders fire exactly on time, please allow "Alarms & Reminders" on the next screen. Tap your app name and switch it ON.',
          [
            { text: 'Open Settings', onPress: () => openExactAlarmSettings() },
            { text: 'Skip' },
          ],
        );
      }
      await scheduleHabitReminder(reminderHour, 0);
    } else {
      await cancelAllReminders();
    }
    setNotifEnabled(value);
    await saveNotifEnabled(value);
  };

  const handleSetReminder = async (hour) => {
    setReminderHour(hour);
    if (notifEnabled) {
      await scheduleHabitReminder(hour, 0);
    }
  };

  const openNotifSetup = async () => {
    try {
      const N = await import('expo-notifications');
      const { status } = await N.getPermissionsAsync();
      setNotifPermGranted(status === 'granted');
    } catch {
      setNotifPermGranted(false);
    }
    setActiveModal('notif-setup');
  };

  const handleSaveProfile = async () => {
    if (!editName.trim()) return;
    setSavingProfile(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: editName.trim() },
      });
      if (error) throw error;
      hapticSuccess();
      setUserName(editName.trim());
      setEditingProfile(false);
    } catch (e) {
      hapticWarning();
      Alert.alert('Error', 'Could not update your profile. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out', style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.auth.signOut();
          if (error) Alert.alert('Error', error.message);
        },
      },
    ]);
  };

  const displayName = userName || (userEmail ? userEmail.split('@')[0] : 'Discipline Tracker User');
  const avatar = displayName[0]?.toUpperCase() || '?';
  const unlockedCount = BADGES.filter(b => b.unlocked(badgeStats)).length;

  // OEM brand detection for notification setup modal
  const oemBrand    = Platform.OS === 'android' ? (Platform.constants?.Brand ?? '').toLowerCase() : '';
  const isAndroid12 = Platform.OS === 'android' && Platform.Version >= 31;
  const isSamsung   = oemBrand.includes('samsung');
  const isXiaomi    = oemBrand.includes('xiaomi') || oemBrand.includes('redmi') || oemBrand.includes('poco');
  const isHuawei    = oemBrand.includes('huawei') || oemBrand.includes('honor');
  const isOtherOEM  = oemBrand.includes('oneplus') || oemBrand.includes('oppo') || oemBrand.includes('realme') || oemBrand.includes('vivo');
  const isOEM       = isSamsung || isXiaomi || isHuawei || isOtherOEM;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Profile</Text>
          <Text style={styles.headerSub}>Account & settings</Text>
        </View>

        {/* User card */}
        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{avatar}</Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{displayName}</Text>
            {userEmail ? (
              <Text style={styles.userEmail}>{userEmail}</Text>
            ) : (
              <Text style={styles.userTag}>Building disciplined routines daily ✨</Text>
            )}
          </View>
          <TouchableOpacity
            style={styles.editProfileBtn}
            onPress={() => { setEditName(userName); setEditingProfile(true); }}
            activeOpacity={0.75}
          >
            <Ionicons name="create-outline" size={18} color="rgba(255,255,255,0.9)" />
          </TouchableOpacity>
        </View>

        {/* XP / Level card */}
        <View style={styles.xpCard}>
          <View style={styles.xpLeft}>
            <View style={styles.xpLevelBadge}>
              <Text style={styles.xpLevelNum}>{xpData.level}</Text>
            </View>
            <View>
              <Text style={styles.xpTitle}>{xpData.title}</Text>
              <Text style={styles.xpSub}>Level {xpData.level} · {xpData.xp} XP total</Text>
            </View>
          </View>
          <View style={styles.xpRight}>
            <Text style={styles.xpProgressText}>{xpData.into} / {xpData.total} XP</Text>
          </View>
          <View style={styles.xpBarBg}>
            <View style={[styles.xpBarFill, { width: `${Math.round(xpData.progress * 100)}%` }]} />
          </View>
          <Text style={styles.xpHint}>Complete disciplines daily to earn XP and level up</Text>
        </View>

        {/* Achievements */}
        <Text style={styles.sectionTitle}>ACHIEVEMENTS</Text>
        <View style={[styles.card, { marginBottom: 24 }]}>
          <View style={styles.badgeHeader}>
            <Text style={styles.badgeHeaderText}>{unlockedCount}/{BADGES.length} Unlocked</Text>
            <View style={styles.badgeProgress}>
              <View style={[styles.badgeProgressFill, { width: `${(unlockedCount / BADGES.length) * 100}%` }]} />
            </View>
          </View>
          <View style={styles.badgeGrid}>
            {BADGES.map((badge) => {
              const isUnlocked = badge.unlocked(badgeStats);
              return (
                <TouchableOpacity
                  key={badge.id}
                  style={styles.badgeCell}
                  activeOpacity={0.8}
                  onPress={() => Alert.alert(
                    isUnlocked ? `🏅 ${badge.name}` : `🔒 ${badge.name}`,
                    isUnlocked ? `You earned this! Condition: ${badge.desc}` : `Not yet unlocked.\nCondition: ${badge.desc}`
                  )}
                >
                  <View style={[
                    styles.badgeIcon,
                    { backgroundColor: isUnlocked ? badge.bg : theme.mutedBg },
                  ]}>
                    <Ionicons
                      name={badge.icon}
                      size={22}
                      color={isUnlocked ? badge.color : theme.subtext}
                    />
                    {!isUnlocked && (
                      <View style={styles.lockOverlay}>
                        <Ionicons name="lock-closed" size={10} color={theme.subtext} />
                      </View>
                    )}
                  </View>
                  <Text style={[styles.badgeName, !isUnlocked && { color: theme.subtext }]} numberOfLines={2}>
                    {badge.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Preferences */}
        <Text style={styles.sectionTitle}>PREFERENCES</Text>

        <View style={styles.card}>
          {/* Notifications */}
          <View style={styles.settingRow}>
            <View style={[styles.settingIcon, { backgroundColor: '#fef3c7' }]}>
              <Ionicons name="notifications-outline" size={20} color="#f59e0b" />
            </View>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Notifications</Text>
              <Text style={styles.settingSubtitle}>Daily discipline reminders</Text>
            </View>
            <Switch
              value={notifEnabled}
              onValueChange={handleToggleNotif}
              trackColor={{ false: theme.border, true: '#a7f3d0' }}
              thumbColor={notifEnabled ? '#10b981' : theme.mutedBg}
              ios_backgroundColor={theme.border}
            />
          </View>

          {/* Time picker — shown when notifications are on */}
          {notifEnabled && (
            <View style={styles.timeRow}>
              <Text style={styles.timeLabel}>Reminder time</Text>
              <View style={styles.timeChips}>
                {TIME_PRESETS.map(t => (
                  <TouchableOpacity
                    key={t.label}
                    style={[styles.timeChip, reminderHour === t.hour && styles.timeChipActive]}
                    onPress={() => handleSetReminder(t.hour)}
                  >
                    <Text style={[styles.timeChipText, reminderHour === t.hour && styles.timeChipTextActive]}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* Notification setup guide link */}
          <TouchableOpacity style={styles.notifSetupLink} onPress={openNotifSetup} activeOpacity={0.7}>
            <Ionicons name="shield-checkmark-outline" size={13} color="#f59e0b" />
            <Text style={styles.notifSetupLinkText}>Not receiving notifications? Tap to fix</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Dark mode */}
          <View style={styles.settingRow}>
            <View style={[styles.settingIcon, { backgroundColor: '#ede9fe' }]}>
              <Ionicons name={isDark ? 'moon' : 'moon-outline'} size={20} color="#8b5cf6" />
            </View>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Dark Mode</Text>
              <Text style={styles.settingSubtitle}>{isDark ? 'On' : 'Off'}</Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{ false: theme.border, true: '#a7f3d0' }}
              thumbColor={isDark ? '#10b981' : theme.mutedBg}
              ios_backgroundColor={theme.border}
            />
          </View>

          <View style={styles.divider} />

          {/* Location reminder */}
          <View style={styles.settingRow}>
            <View style={[styles.settingIcon, { backgroundColor: '#ecfeff' }]}>
              {locLoading
                ? <ActivityIndicator size="small" color="#06b6d4" />
                : <Ionicons name={locEnabled ? 'location' : 'location-outline'} size={20} color="#06b6d4" />
              }
            </View>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Home Reminder</Text>
              <Text style={styles.settingSubtitle}>
                {locEnabled && homeLocation
                  ? `Active · ${homeLocation.latitude.toFixed(3)}, ${homeLocation.longitude.toFixed(3)}`
                  : 'Notify when you arrive home'}
              </Text>
            </View>
            <Switch
              value={locEnabled}
              onValueChange={handleToggleLocation}
              disabled={locLoading}
              trackColor={{ false: theme.border, true: '#a5f3fc' }}
              thumbColor={locEnabled ? '#06b6d4' : theme.mutedBg}
              ios_backgroundColor={theme.border}
            />
          </View>

          {/* Update home button — shown when enabled */}
          {locEnabled && (
            <TouchableOpacity style={styles.updateHomeBtn} onPress={handleUpdateHome} disabled={locLoading}>
              <Ionicons name="locate" size={14} color="#06b6d4" />
              <Text style={styles.updateHomeBtnText}>Update home to current location</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* About */}
        <Text style={styles.sectionTitle}>ABOUT</Text>

        <View style={styles.card}>
          <MenuItem
            theme={theme} styles={styles}
            icon="information-circle-outline" iconBg="#dbeafe" iconColor="#3b82f6"
            title="About" subtitle="Discipline Tracker v1.0.0"
            onPress={() => setActiveModal('about')}
          />
          <View style={styles.divider} />
          <MenuItem
            theme={theme} styles={styles}
            icon="help-circle-outline" iconBg="#d1fae5" iconColor="#10b981"
            title="Help & Support" subtitle="Get assistance"
            onPress={() => setActiveModal('help')}
          />
          <View style={styles.divider} />
          <MenuItem
            theme={theme} styles={styles}
            icon="star-outline" iconBg="#fef3c7" iconColor="#f59e0b"
            title="Rate Discipline Tracker" subtitle="Share your feedback"
            onPress={() => { setStarRating(0); setRated(false); setActiveModal('rate'); }}
          />
          <View style={styles.divider} />
          <MenuItem
            theme={theme} styles={styles}
            icon="mail-outline" iconBg="#dbeafe" iconColor="#3b82f6"
            title="Contact Support" subtitle="Send us a message"
            onPress={() => { setContactSubject(''); setContactMsg(''); setActiveModal('contact'); }}
          />
        </View>

        {/* Sign out */}
        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color="#ef4444" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Discipline Tracker · </Text>
          <Text style={styles.footerSub}>Powered by Higa TechSolution</Text>
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>
      {/* Edit Profile modal */}
      <Modal
        visible={editingProfile}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingProfile(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setEditingProfile(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.modalSheet, { maxHeight: '90%' }]}>
            <View style={styles.modalHandle} />

            <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.modalIconWrap}>
              <View style={[styles.modalIconCircle, { backgroundColor: '#d1fae5' }]}>
                <Ionicons name="person-circle-outline" size={32} color="#10b981" />
              </View>
            </View>

            <Text style={styles.modalTitle}>Edit Profile</Text>
            <Text style={styles.modalSub}>Update your display name</Text>

            {/* Avatar preview */}
            <View style={styles.editAvatarPreview}>
              <Text style={styles.editAvatarLetter}>
                {editName.trim() ? editName.trim()[0].toUpperCase() : avatar}
              </Text>
            </View>

            {/* Name input */}
            <View style={[styles.editNameInput, { backgroundColor: theme.inputBg ?? theme.mutedBg, borderColor: theme.border }]}>
              <Ionicons name="person-outline" size={18} color={theme.subtext} />
              <TextInput
                style={[styles.editNameText, { color: theme.text }]}
                placeholder="Your display name"
                placeholderTextColor={theme.subtext}
                value={editName}
                onChangeText={setEditName}
                maxLength={40}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleSaveProfile}
              />
              {editName.length > 0 && (
                <TouchableOpacity onPress={() => setEditName('')}>
                  <Ionicons name="close-circle" size={18} color={theme.border} />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[styles.modalCloseBtn, (!editName.trim() || savingProfile) && { opacity: 0.5 }]}
              onPress={handleSaveProfile}
              disabled={!editName.trim() || savingProfile}
            >
              {savingProfile
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text style={styles.modalCloseBtnText}>Save Changes</Text>
              }
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.cancelBtn]}
              onPress={() => setEditingProfile(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            </ScrollView>
          </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Info modals — About / Help / Rate */}
      <Modal
        visible={activeModal !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setActiveModal(null)}>
          <TouchableOpacity activeOpacity={1} style={[styles.modalSheet, { maxHeight: '90%' }]}>
            <View style={styles.modalHandle} />

            <ScrollView
              style={{ flexShrink: 1 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
            {/* ── About ── */}
            {activeModal === 'about' && (
              <>
                <View style={styles.modalIconWrap}>
                  <View style={[styles.modalIconCircle, { backgroundColor: '#dbeafe' }]}>
                    <Ionicons name="information-circle" size={32} color="#3b82f6" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>About Discipline Tracker</Text>
                <View style={styles.modalInfoRow}>
                  <Ionicons name="code-slash-outline" size={16} color={theme.subtext} />
                  <Text style={styles.modalInfoText}>Built with React Native & Expo</Text>
                </View>
                <View style={styles.modalInfoRow}>
                  <Ionicons name="server-outline" size={16} color={theme.subtext} />
                  <Text style={styles.modalInfoText}>Backend powered by Supabase</Text>
                </View>
                <View style={styles.modalInfoRow}>
                  <Ionicons name="business-outline" size={16} color={theme.subtext} />
                  <Text style={styles.modalInfoText}>Made by Higa TechSolution</Text>
                </View>
                <View style={[styles.modalBadge, { backgroundColor: '#dbeafe' }]}>
                  <Text style={[styles.modalBadgeText, { color: '#3b82f6' }]}>Version 1.0.0</Text>
                </View>
                <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setActiveModal(null)}>
                  <Text style={styles.modalCloseBtnText}>Close</Text>
                </TouchableOpacity>
              </>
            )}

            {/* ── Help & Support ── */}
            {activeModal === 'help' && (
              <>
                <View style={styles.modalIconWrap}>
                  <View style={[styles.modalIconCircle, { backgroundColor: '#d1fae5' }]}>
                    <Ionicons name="help-circle" size={32} color="#10b981" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>Help & Support</Text>
                <ScrollView
                  style={{ maxHeight: 420 }}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                  {/* Adding Disciplines */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="add-circle" size={16} color="#10b981" />
                      <Text style={styles.helpSectionTitle}>Adding a Discipline</Text>
                    </View>
                    {[
                      'Open the Tracker tab (checkmark icon at the bottom).',
                      'Tap the green + button at the bottom right.',
                      'Type your discipline name (e.g. "Drink water").',
                      'Pick an emoji icon and a background color.',
                      'Optionally set a Challenge Start & End date.',
                      'Tap Add Discipline to save it.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Completing Disciplines */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="checkmark-circle" size={16} color="#3b82f6" />
                      <Text style={styles.helpSectionTitle}>Completing Disciplines</Text>
                    </View>
                    {[
                      'Go to the Tracker tab.',
                      'Tap the circle on the left of any discipline card to mark it done for today.',
                      'Completed disciplines show a filled checkmark and a strikethrough.',
                      'Completing all disciplines in a day increases your streak by 1.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Editing & Deleting */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="create" size={16} color="#8b5cf6" />
                      <Text style={styles.helpSectionTitle}>Editing & Deleting Disciplines</Text>
                    </View>
                    {[
                      'Tap the pencil icon on any discipline card to open Edit.',
                      'Change the name, icon, color, or challenge dates.',
                      'To delete, tap the red Delete button inside the edit panel.',
                      'Note: deleting a discipline removes all its completion history.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Per-habit Reminders */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="notifications" size={16} color="#f59e0b" />
                      <Text style={styles.helpSectionTitle}>Setting a Discipline Reminder</Text>
                    </View>
                    {[
                      'Tap the bell icon on a discipline card, or open Edit and scroll to Reminder.',
                      'Toggle the reminder switch to ON.',
                      'Pick a preset time: Morning 7:00, Noon 12:00, Evening 18:00, Night 21:00.',
                      'Or use the custom spinner to set any hour and minute.',
                      'Tap Save — you will receive a daily notification at that exact time.',
                      'A bell badge (e.g. 07:00) appears on the discipline card when a reminder is active.',
                      'To remove the reminder, open Edit, toggle it OFF, and tap Save.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Global Notification */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="alarm" size={16} color="#f59e0b" />
                      <Text style={styles.helpSectionTitle}>Global Daily Reminder</Text>
                    </View>
                    {[
                      'Go to Profile → Preferences → Notifications.',
                      'Toggle Notifications ON.',
                      'Pick a reminder time: 7 AM, 12 PM, or 8 PM.',
                      'A single notification will fire daily at that time for all your disciplines.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Dashboard */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="home" size={16} color="#06b6d4" />
                      <Text style={styles.helpSectionTitle}>Dashboard</Text>
                    </View>
                    {[
                      'The Dashboard shows your today\'s progress summary and current streak.',
                      'The Activity Heatmap shows your completion history for the past months.',
                      'Upcoming Reminders card lists all disciplines with active reminders and the countdown to the next one.',
                      'Disciplines highlighted in green have a reminder firing within the next 60 minutes.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Statistics */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="stats-chart" size={16} color="#8b5cf6" />
                      <Text style={styles.helpSectionTitle}>Statistics</Text>
                    </View>
                    {[
                      'Open the Stats tab to see your weekly completion bar chart.',
                      'Each bar represents the number of disciplines completed on that day.',
                      'Insights section shows your best day, average completion, and total completions.',
                      'Reminders Overview shows how many disciplines have reminders, coverage percentage, and a sorted list of reminder times.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Streaks */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="flame" size={16} color="#ef4444" />
                      <Text style={styles.helpSectionTitle}>Streaks</Text>
                    </View>
                    {[
                      'A streak counts consecutive days where ALL disciplines were completed.',
                      'Missing a single discipline on any day breaks the streak back to 0.',
                      'Your longest streak and current streak are both tracked.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* XP & Levels */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="trophy" size={16} color="#f59e0b" />
                      <Text style={styles.helpSectionTitle}>XP & Levels</Text>
                    </View>
                    {[
                      'Every discipline completion earns you XP points.',
                      'Longer streaks give bonus XP multipliers.',
                      'Accumulate enough XP to level up and earn a new title (Beginner → Expert → Master…).',
                      'Your current level and XP progress bar are shown on the Profile tab.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Badges */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="medal" size={16} color="#10b981" />
                      <Text style={styles.helpSectionTitle}>Badges & Achievements</Text>
                    </View>
                    {[
                      'Badges unlock automatically when you hit certain milestones.',
                      'First Step — complete your first discipline.',
                      'Week Warrior — reach a 7-day streak.',
                      'Consistent — 30 total discipline completions.',
                      'On Fire — reach a 14-day streak.',
                      'Collector — have 5 or more active disciplines.',
                      'Century Club — 100 total completions.',
                      'Clean Sweep — complete every discipline in a single day.',
                      'Dedicated — reach a 30-day streak.',
                      'Tap any badge icon to see its description and unlock condition.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Home Reminder */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="location" size={16} color="#06b6d4" />
                      <Text style={styles.helpSectionTitle}>Home Reminder (Location)</Text>
                    </View>
                    {[
                      'Go to Profile → Preferences → Home Reminder.',
                      'Toggle ON while you are physically at your home.',
                      'Grant "Always" location permission when prompted.',
                      'The app saves your current GPS coordinates as your home.',
                      'You will receive a notification each time you arrive within 200 m of home.',
                      'Tap "Update home to current location" if you move.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  {/* Dark Mode & Profile */}
                  <View style={styles.helpSection}>
                    <View style={styles.helpSectionHeader}>
                      <Ionicons name="person-circle" size={16} color="#8b5cf6" />
                      <Text style={styles.helpSectionTitle}>Profile & Settings</Text>
                    </View>
                    {[
                      'Tap the pencil icon on the green profile card to edit your display name.',
                      'Toggle Dark Mode in Preferences to switch between light and dark themes.',
                      'Tap Sign Out at the bottom to log out — you will be returned to the onboarding screen.',
                      'Your disciplines and data are stored in the cloud and will be available when you log back in.',
                    ].map((s, i) => <HelpStep key={i} n={i + 1} text={s} theme={theme} styles={styles} />)}
                  </View>

                  <View style={{ height: 8 }} />
                </ScrollView>

                <TouchableOpacity
                  style={[styles.contactSupportBtn, { marginTop: 14 }]}
                  activeOpacity={0.8}
                  onPress={() => { setContactSubject(''); setContactMsg(''); setActiveModal('contact'); }}
                >
                  <Ionicons name="mail" size={18} color="#fff" />
                  <Text style={styles.contactSupportText}>Contact Support</Text>
                </TouchableOpacity>

                <TouchableOpacity style={[styles.modalCloseBtn, { marginTop: 10 }]} onPress={() => setActiveModal(null)}>
                  <Text style={styles.modalCloseBtnText}>Got it</Text>
                </TouchableOpacity>
              </>
            )}

            {/* ── Rate Discipline Tracker ── */}
            {activeModal === 'rate' && (
              <>
                <View style={styles.modalIconWrap}>
                  <View style={[styles.modalIconCircle, { backgroundColor: '#fef3c7' }]}>
                    <Ionicons name="star" size={32} color="#f59e0b" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>
                  {rated ? 'Thank you! 💚' : 'Enjoying Discipline Tracker?'}
                </Text>
                <Text style={styles.modalSub}>
                  {rated
                    ? 'Your feedback means the world to us.'
                    : 'Tap a star to rate your experience'}
                </Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <TouchableOpacity key={n} onPress={() => { setStarRating(n); setRated(true); }}>
                      <Ionicons
                        name={n <= starRating ? 'star' : 'star-outline'}
                        size={38}
                        color={n <= starRating ? '#f59e0b' : theme.border}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setActiveModal(null)}>
                  <Text style={styles.modalCloseBtnText}>{rated ? 'Done' : 'Maybe Later'}</Text>
                </TouchableOpacity>
              </>
            )}

            {/* ── Contact Support ── */}
            {activeModal === 'contact' && (
              <>
                <View style={styles.modalIconWrap}>
                  <View style={[styles.modalIconCircle, { backgroundColor: '#dbeafe' }]}>
                    <Ionicons name="mail" size={32} color="#3b82f6" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>Contact Support</Text>
                <Text style={styles.modalSub}>Describe your issue and we will get back to you.</Text>

                {/* Subject */}
                <View style={[styles.contactInput, { backgroundColor: theme.inputBg ?? theme.mutedBg, borderColor: theme.border }]}>
                  <Ionicons name="text-outline" size={16} color={theme.subtext} />
                  <TextInput
                    style={[styles.contactInputText, { color: theme.text }]}
                    placeholder="Subject (e.g. Discipline not saving)"
                    placeholderTextColor={theme.subtext}
                    value={contactSubject}
                    onChangeText={setContactSubject}
                    maxLength={80}
                    returnKeyType="next"
                  />
                </View>

                {/* Message */}
                <View style={[styles.contactInput, styles.contactInputMulti, { backgroundColor: theme.inputBg ?? theme.mutedBg, borderColor: theme.border }]}>
                  <TextInput
                    style={[styles.contactInputText, { color: theme.text, textAlignVertical: 'top', minHeight: 100 }]}
                    placeholder="Describe your problem in detail..."
                    placeholderTextColor={theme.subtext}
                    value={contactMsg}
                    onChangeText={setContactMsg}
                    multiline
                    maxLength={500}
                  />
                </View>
                <Text style={styles.contactCharCount}>{contactMsg.length}/500</Text>

                {/* Send */}
                <TouchableOpacity
                  style={[styles.modalCloseBtn, { backgroundColor: '#3b82f6', shadowColor: '#3b82f6' }, (!contactMsg.trim() || sendingContact) && { opacity: 0.5 }]}
                  disabled={!contactMsg.trim() || sendingContact}
                  onPress={() => {
                    setSendingContact(true);
                    const subject = encodeURIComponent(contactSubject.trim() || 'Discipline Tracker Support Request');
                    const body = encodeURIComponent(
                      `Hi Discipline Tracker Support,\n\n${contactMsg.trim()}\n\nApp version: 1.0.0\n\nThank you.`
                    );
                    Linking.openURL(`mailto:dudufredu@gmail.com?subject=${subject}&body=${body}`)
                      .catch(() => Alert.alert('Could not open email', 'Please email us at dudufredu@gmail.com'))
                      .finally(() => { setSendingContact(false); setActiveModal(null); });
                  }}
                >
                  {sendingContact
                    ? <ActivityIndicator size="small" color="#fff" />
                    : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons name="send" size={16} color="#fff" />
                        <Text style={styles.modalCloseBtnText}>Send Message</Text>
                      </View>
                    )
                  }
                </TouchableOpacity>

                <TouchableOpacity style={styles.cancelBtn} onPress={() => setActiveModal(null)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}

            {/* ── Notification Setup ── */}
            {activeModal === 'notif-setup' && (
              <>
                <View style={styles.modalIconWrap}>
                  <View style={[styles.modalIconCircle, { backgroundColor: '#fef3c7' }]}>
                    <Ionicons name="notifications" size={32} color="#f59e0b" />
                  </View>
                </View>
                <Text style={styles.modalTitle}>Notification Setup</Text>
                <Text style={styles.modalSub}>Complete these steps to make sure reminders fire reliably.</Text>

                {/* Step 1 — Notification permission */}
                <View style={[styles.notifSetupStep, notifPermGranted && { backgroundColor: '#d1fae5' }]}>
                  <View style={[styles.notifSetupStepIcon, { backgroundColor: notifPermGranted ? '#10b981' : '#f59e0b' }]}>
                    <Ionicons name={notifPermGranted ? 'checkmark' : 'notifications-outline'} size={20} color="#fff" />
                  </View>
                  <View style={styles.notifSetupStepInfo}>
                    <Text style={styles.notifSetupStepTitle}>Allow Notifications</Text>
                    <Text style={styles.notifSetupStepSub}>
                      {notifPermGranted ? 'Already granted' : 'Required for all reminders to show'}
                    </Text>
                  </View>
                  {!notifPermGranted && (
                    <TouchableOpacity style={styles.notifSetupStepBtn} onPress={() => Linking.openSettings()}>
                      <Text style={styles.notifSetupStepBtnText}>Enable</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Step 2 — Exact alarm (Android 12+) */}
                {isAndroid12 && (
                  <View style={styles.notifSetupStep}>
                    <View style={[styles.notifSetupStepIcon, { backgroundColor: '#3b82f6' }]}>
                      <Ionicons name="alarm-outline" size={20} color="#fff" />
                    </View>
                    <View style={styles.notifSetupStepInfo}>
                      <Text style={styles.notifSetupStepTitle}>Alarms & Reminders</Text>
                      <Text style={styles.notifSetupStepSub}>Android 12+: required for exact-time alarms. Tap your app and switch it ON.</Text>
                    </View>
                    <TouchableOpacity style={[styles.notifSetupStepBtn, { backgroundColor: '#3b82f6' }]} onPress={() => openExactAlarmSettings()}>
                      <Text style={styles.notifSetupStepBtnText}>Open</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Step 3 — Battery optimization (Android) */}
                {Platform.OS === 'android' && (
                  <View style={styles.notifSetupStep}>
                    <View style={[styles.notifSetupStepIcon, { backgroundColor: '#8b5cf6' }]}>
                      <Ionicons name="battery-charging-outline" size={20} color="#fff" />
                    </View>
                    <View style={styles.notifSetupStepInfo}>
                      <Text style={styles.notifSetupStepTitle}>Remove Battery Restriction</Text>
                      <Text style={styles.notifSetupStepSub}>Prevents the OS from killing scheduled alarms. Set this app to Unrestricted.</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.notifSetupStepBtn, { backgroundColor: '#8b5cf6' }]}
                      onPress={() =>
                        Linking.sendIntent('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', [
                          { key: 'android.provider.extra.PACKAGE_NAME', value: 'com.myname.habittracker' },
                        ]).catch(() => Linking.openSettings())
                      }
                    >
                      <Text style={styles.notifSetupStepBtnText}>Open</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Step 4 — OEM-specific battery setting */}
                {isOEM && (
                  <View style={styles.notifSetupStep}>
                    <View style={[styles.notifSetupStepIcon, { backgroundColor: '#ef4444' }]}>
                      <Ionicons name="phone-portrait-outline" size={20} color="#fff" />
                    </View>
                    <View style={styles.notifSetupStepInfo}>
                      <Text style={styles.notifSetupStepTitle}>
                        {isSamsung ? 'Samsung: Sleeping Apps' : isXiaomi ? 'MIUI: Enable Auto-start' : isHuawei ? 'EMUI: App Launch' : 'Background Activity'}
                      </Text>
                      <Text style={styles.notifSetupStepSub}>
                        {isSamsung
                          ? 'Settings → Battery → Background usage limits → remove this app from Sleeping apps.'
                          : isXiaomi
                          ? 'Settings → Apps → Manage apps → Discipline Tracker → Other permissions → enable Start in background.'
                          : isHuawei
                          ? 'Settings → Battery → App Launch → Discipline Tracker → enable Auto-launch and Run in background.'
                          : "Settings → Battery → Battery Optimization → find this app → set to Don't optimize."}
                      </Text>
                    </View>
                  </View>
                )}

                <TouchableOpacity style={[styles.modalCloseBtn, { marginTop: 16 }]} onPress={() => setActiveModal(null)}>
                  <Text style={styles.modalCloseBtnText}>Done</Text>
                </TouchableOpacity>
              </>
            )}
            </ScrollView>
          </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

    </SafeAreaView>
  );
}

function HelpStep({ n, text, theme, styles }) {
  return (
    <View style={styles.helpStep}>
      <View style={styles.helpStepNum}>
        <Text style={styles.helpStepNumText}>{n}</Text>
      </View>
      <Text style={styles.helpStepText}>{text}</Text>
    </View>
  );
}

function MenuItem({ theme, styles, icon, iconBg, iconColor, title, subtitle, onPress }) {
  return (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.settingIcon, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.settingInfo}>
        <Text style={styles.settingTitle}>{title}</Text>
        <Text style={styles.settingSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.border} />
    </TouchableOpacity>
  );
}

function makeStyles(theme) {
  const card = {
    backgroundColor: theme.card,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.2 : 0.06,
    shadowRadius: 12,
    elevation: 3,
  };

  return StyleSheet.create({
    safe:   { flex: 1, backgroundColor: theme.bg },
    scroll: { paddingHorizontal: 20, paddingBottom: 40 },

    header:      { paddingTop: 20, paddingBottom: 24 },
    headerTitle: { fontSize: 28, fontWeight: '700', color: theme.text, letterSpacing: -0.5 },
    headerSub:   { fontSize: 13, color: theme.subtext, fontWeight: '500', marginTop: 4 },

    userCard: {
      ...card,
      backgroundColor: '#10b981',
      flexDirection: 'row', alignItems: 'center',
      padding: 20, marginBottom: 28,
      shadowColor: '#10b981', shadowOpacity: 0.35,
    },
    avatar:          { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.25)', justifyContent: 'center', alignItems: 'center', marginRight: 16 },
    avatarText:      { fontSize: 24, fontWeight: '700', color: '#fff' },
    userInfo:        { flex: 1 },
    userName:        { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 2 },
    userEmail:       { fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: '500' },
    userTag:         { fontSize: 13, color: 'rgba(255,255,255,0.85)' },
    editProfileBtn:  { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center', marginLeft: 8 },

    // Edit profile modal
    editAvatarPreview: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', marginBottom: 20, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
    editAvatarLetter:  { fontSize: 30, fontWeight: '800', color: '#fff' },
    editNameInput:     { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 20 },
    editNameText:      { flex: 1, fontSize: 16, fontWeight: '600', padding: 0 },
    cancelBtn:         { alignItems: 'center', paddingVertical: 14, marginTop: 8 },
    cancelBtnText:     { fontSize: 14, fontWeight: '600', color: theme.subtext },

    // XP card
    xpCard:         { ...card, padding: 20, marginBottom: 28 },
    xpLeft:         { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
    xpRight:        { position: 'absolute', top: 20, right: 20 },
    xpLevelBadge:   { width: 52, height: 52, borderRadius: 16, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center', shadowColor: '#10b981', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.35, shadowRadius: 8, elevation: 4 },
    xpLevelNum:     { fontSize: 22, fontWeight: '900', color: '#fff' },
    xpTitle:        { fontSize: 17, fontWeight: '800', color: theme.text },
    xpSub:          { fontSize: 12, color: theme.subtext, marginTop: 2 },
    xpProgressText: { fontSize: 11, fontWeight: '700', color: theme.subtext },
    xpBarBg:        { height: 8, backgroundColor: theme.mutedBg, borderRadius: 4, overflow: 'hidden', marginBottom: 10 },
    xpBarFill:      { height: '100%', backgroundColor: '#10b981', borderRadius: 4 },
    xpHint:         { fontSize: 11, color: theme.border, fontStyle: 'italic' },

    sectionTitle: { fontSize: 11, fontWeight: '700', color: theme.subtext, letterSpacing: 1, marginBottom: 10, marginTop: 4 },

    card:         { ...card, marginBottom: 24, overflow: 'hidden' },
    settingRow:   { flexDirection: 'row', alignItems: 'center', padding: 16 },
    menuRow:      { flexDirection: 'row', alignItems: 'center', padding: 16 },
    settingIcon:  { width: 38, height: 38, borderRadius: 11, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
    settingInfo:  { flex: 1 },
    settingTitle: { fontSize: 15, fontWeight: '600', color: theme.text },
    settingSubtitle: { fontSize: 12, color: theme.subtext, marginTop: 2 },
    divider:      { height: 1, backgroundColor: theme.border, marginLeft: 68 },

    // Location reminder
    updateHomeBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 16, marginBottom: 14, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: '#ecfeff', borderWidth: 1, borderColor: '#a5f3fc' },
    updateHomeBtnText: { fontSize: 12, fontWeight: '600', color: '#06b6d4' },

    // Notification time picker
    timeRow:          { paddingHorizontal: 16, paddingBottom: 14 },
    timeLabel:        { fontSize: 12, color: theme.subtext, fontWeight: '600', marginBottom: 10 },
    timeChips:        { flexDirection: 'row', gap: 8 },
    timeChip:         { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 20, backgroundColor: theme.mutedBg, borderWidth: 1.5, borderColor: 'transparent' },
    timeChipActive:   { backgroundColor: '#d1fae5', borderColor: '#10b981' },
    timeChipText:     { fontSize: 13, fontWeight: '600', color: theme.subtext },
    timeChipTextActive: { color: '#059669' },

    // Badges
    badgeHeader:       { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 },
    badgeHeaderText:   { fontSize: 13, fontWeight: '700', color: theme.subtext, marginBottom: 8 },
    badgeProgress:     { height: 4, backgroundColor: theme.mutedBg, borderRadius: 2, overflow: 'hidden' },
    badgeProgressFill: { height: '100%', backgroundColor: '#10b981', borderRadius: 2 },
    badgeGrid:         { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingBottom: 16 },
    badgeCell:         { width: '25%', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
    badgeIcon:         { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 6, position: 'relative' },
    lockOverlay:       { position: 'absolute', bottom: -2, right: -2, backgroundColor: theme.card, borderRadius: 8, padding: 2 },
    badgeName:         { fontSize: 11, fontWeight: '600', color: theme.text, textAlign: 'center', lineHeight: 14 },

    // Info modals
    modalOverlay:    { flex: 1, backgroundColor: theme.overlay, justifyContent: 'flex-end' },
    modalSheet:      { backgroundColor: theme.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 24, paddingBottom: 48, paddingTop: 12 },
    modalHandle:     { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: 24 },
    modalIconWrap:   { alignItems: 'center', marginBottom: 16 },
    modalIconCircle: { width: 68, height: 68, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
    modalTitle:      { fontSize: 22, fontWeight: '800', color: theme.text, textAlign: 'center', marginBottom: 6, letterSpacing: -0.4 },
    modalSub:        { fontSize: 14, color: theme.subtext, textAlign: 'center', marginBottom: 24, lineHeight: 20 },
    modalBadge:      { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, marginTop: 20, marginBottom: 8 },
    modalBadgeText:  { fontSize: 13, fontWeight: '700' },
    modalInfoRow:    { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border },
    modalInfoText:   { fontSize: 14, color: theme.text, fontWeight: '500' },
    modalCloseBtn:   { backgroundColor: '#10b981', borderRadius: 14, height: 50, justifyContent: 'center', alignItems: 'center', marginTop: 24, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8 },
    modalCloseBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
    faqRow:          { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border },
    faqQ:            { fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 4 },
    faqA:            { fontSize: 13, color: theme.subtext, lineHeight: 18 },

    // Help & Support
    helpSection:       { marginBottom: 18 },
    helpSectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: theme.border },
    helpSectionTitle:  { fontSize: 13, fontWeight: '700', color: theme.text, letterSpacing: 0.2 },
    helpStep:          { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 7 },
    helpStepNum:       { width: 20, height: 20, borderRadius: 10, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center', marginTop: 1, flexShrink: 0 },
    helpStepNumText:   { fontSize: 11, fontWeight: '800', color: '#fff' },
    helpStepText:      { flex: 1, fontSize: 13, color: theme.subtext, lineHeight: 19 },
    contactSupportBtn:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#3b82f6', borderRadius: 14, paddingVertical: 13, marginTop: 8 },
    contactSupportText: { fontSize: 14, fontWeight: '700', color: '#fff' },
    contactInput:       { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 12 },
    contactInputMulti:  { alignItems: 'flex-start', paddingTop: 12 },
    contactInputText:   { flex: 1, fontSize: 14, fontWeight: '500', padding: 0 },
    contactCharCount:   { fontSize: 11, color: theme.border, textAlign: 'right', marginTop: -8, marginBottom: 8 },
    starsRow:        { flexDirection: 'row', justifyContent: 'center', gap: 12, marginVertical: 8 },

    // Notification setup link (below notification toggle)
    notifSetupLink:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 16, marginBottom: 12, paddingVertical: 4 },
    notifSetupLinkText: { fontSize: 12, fontWeight: '600', color: theme.subtext },

    // Notification setup modal steps
    notifSetupStep:        { flexDirection: 'row', alignItems: 'center', borderRadius: 14, padding: 12, marginBottom: 10, backgroundColor: theme.mutedBg },
    notifSetupStepIcon:    { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 12, flexShrink: 0 },
    notifSetupStepInfo:    { flex: 1 },
    notifSetupStepTitle:   { fontSize: 13, fontWeight: '700', color: theme.text },
    notifSetupStepSub:     { fontSize: 11, color: theme.subtext, marginTop: 2, lineHeight: 15 },
    notifSetupStepBtn:     { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: '#f59e0b', marginLeft: 8 },
    notifSetupStepBtnText: { fontSize: 12, fontWeight: '700', color: '#fff' },

    // Sign out
    signOutBtn: {
      ...card,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      padding: 16, marginBottom: 24,
      borderWidth: 1.5, borderColor: '#fee2e2',
      gap: 8,
    },
    signOutText: { fontSize: 15, fontWeight: '700', color: '#ef4444' },

    footer:    { alignItems: 'center', paddingBottom: 8 },
    footerText:{ fontSize: 13, color: theme.subtext, fontWeight: '500' },
    footerSub: { fontSize: 11, color: theme.border, marginTop: 4 },
  });
}
