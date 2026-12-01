/**
 * notifications.js
 *
 * Per-discipline reminder engine for Discipline Tracker.
 *
 * Key design: STABLE NOTIFICATION IDs
 *   Every notification uses a deterministic ID derived from the habitId:
 *     habitflow-habit-{habitId}
 *   Scheduling with the same identifier replaces the existing alarm on both
 *   iOS (UNUserNotificationCenter) and Android (AlarmManager) — no duplicates
 *   possible, no need to store/retrieve random UUIDs.
 *
 * Reliability layers:
 *   1. Startup check     — App.js calls rescheduleAllHabitReminders() on every launch
 *   2. Watchdog          — AppState 'active' calls runWatchdog() (rate-limited, 1×/hr)
 *   3. Timezone guard    — Detects TZ change, force-reschedules all alarms
 *   4. Force reschedule  — Nuclear option: cancel + recreate every alarm from scratch
 *   5. Boot recovery     — expo-notifications native BOOT_COMPLETED receiver + startup check
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform, Alert, Linking } from 'react-native';

// ── Config ────────────────────────────────────────────────────────────────────

const APP_PACKAGE = Constants.expoConfig?.android?.package ?? 'com.myname.habittracker';

// Watchdog runs at most once per hour when app comes to foreground
const WATCHDOG_INTERVAL_MS = 60 * 60 * 1000;

// ── Stable notification ID helpers ────────────────────────────────────────────
// These are the ONLY IDs ever used for habit alarms.
// No AsyncStorage lookup needed — derive from habitId directly.

export function makeHabitNotifId(habitId) {
  return `habitflow-habit-${habitId}`;
}
const GLOBAL_STABLE_ID = 'habitflow-global-daily';

// ── AsyncStorage keys ─────────────────────────────────────────────────────────

const NOTIF_ENABLED_KEY    = '@habitflow_notif_enabled';
const NOTIF_HOUR_KEY       = '@habitflow_notif_hour';
const NOTIF_MINUTE_KEY     = '@habitflow_notif_minute';
const HABIT_REMINDERS_KEY  = '@habitflow_habit_reminders';
const TIMEZONE_KEY         = '@habitflow_saved_timezone';
const WATCHDOG_LAST_KEY    = '@habitflow_watchdog_last';
const EXACT_ALARM_KEY      = '@habitflow_exact_alarm_asked';
const BATT_OPT_KEY         = '@habitflow_batt_opt_asked';
const OEM_BATTERY_KEY      = '@habitflow_oem_battery_asked';

export const HABIT_CHANNEL_ID = 'habit-reminders';

// ── Expo Go guard ─────────────────────────────────────────────────────────────

const isExpoGo = Constants.executionEnvironment === 'storeClient';

let _N = null;
async function getN() {
  if (isExpoGo) return null;
  if (_N) return _N;
  try { _N = await import('expo-notifications'); return _N; }
  catch { return null; }
}

// ── Android notification channel ──────────────────────────────────────────────

async function ensureAndroidChannel(N) {
  if (Platform.OS !== 'android') return;
  try {
    await N.setNotificationChannelAsync(HABIT_CHANNEL_ID, {
      name:             'Discipline Reminders',
      importance:       N.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor:       '#16a34a',
      sound:            'default',
      enableVibrate:    true,
      enableLights:     true,
      showBadge:        false,
      bypassDnd:        false,
    });
  } catch (e) {
    console.warn('[Discipline Tracker] Channel creation failed:', e?.message || e);
  }
}

// ── Foreground handler ────────────────────────────────────────────────────────

export async function configureNotificationHandler() {
  const N = await getN();
  if (!N) return;
  N.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge:  false,
    }),
  });
  await ensureAndroidChannel(N);
}

// ── Permissions ───────────────────────────────────────────────────────────────

export async function requestPermissions() {
  const N = await getN();
  if (!N) return false;
  const { status: existing } = await N.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await N.requestPermissionsAsync();
  return status === 'granted';
}

// ── Global daily reminder (used by ProfileScreen) ─────────────────────────────
// Uses a stable ID so re-calling replaces the previous alarm — no duplicates.

export async function scheduleHabitReminder(hour = 20, minute = 0) {
  const N = await getN();
  if (!N) return;
  try {
    await N.scheduleNotificationAsync({
      identifier: GLOBAL_STABLE_ID,
      content: {
        title: 'Discipline Tracker Reminder',
        body:  'Time to check in on your disciplines! Keep your streak alive!',
        sound: 'default',
        ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
      },
      trigger: { type: 'daily', hour, minute, second: 0 },
    });
    await AsyncStorage.setItem(NOTIF_HOUR_KEY,   String(hour));
    await AsyncStorage.setItem(NOTIF_MINUTE_KEY, String(minute));
  } catch (e) {
    console.warn('[Discipline Tracker] Global reminder failed:', e?.message || e);
  }
}

export async function cancelAllReminders() {
  const N = await getN();
  if (!N) return;
  await N.cancelScheduledNotificationAsync(GLOBAL_STABLE_ID).catch(() => {});
}

export async function saveNotifEnabled(enabled) {
  await AsyncStorage.setItem(NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
}

export async function getNotifEnabled() {
  const val = await AsyncStorage.getItem(NOTIF_ENABLED_KEY);
  return val === 'true';
}

export async function getSavedReminderTime() {
  const h = await AsyncStorage.getItem(NOTIF_HOUR_KEY);
  const m = await AsyncStorage.getItem(NOTIF_MINUTE_KEY);
  return { hour: h ? parseInt(h, 10) : 20, minute: m ? parseInt(m, 10) : 0 };
}

// ── Per-habit reminders ───────────────────────────────────────────────────────

export async function loadHabitReminders() {
  try {
    const raw = await AsyncStorage.getItem(HABIT_REMINDERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

/**
 * setHabitReminder
 *
 * Schedules a daily repeating alarm for a habit.
 *
 * Uses a stable ID (habitflow-habit-{habitId}) so calling this again with
 * the same habitId replaces the existing alarm on both platforms — no
 * duplicate notifications can occur even if called multiple times.
 */
export async function setHabitReminder(habitId, habitName, hour, minute) {
  const N        = await getN();
  const stableId = makeHabitNotifId(habitId);

  if (N) {
    const granted = await requestPermissions();
    if (granted) {
      try {
        await N.scheduleNotificationAsync({
          identifier: stableId,          // ← stable: replaces existing alarm
          content: {
            title: `${habitName} reminder`,
            body:  'Time to complete this discipline and keep your streak alive!',
            sound: 'default',
            data:  { habitId, type: 'habit_reminder' },
            ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
          },
          trigger: { type: 'daily', hour, minute, second: 0 },
        });
      } catch (e) {
        console.warn('[Discipline Tracker] Scheduling failed:', e?.message || e);
      }
    }
  }

  // Persist config so integrity check / reschedule can rebuild this alarm
  // if the OS cancels it (app update, reboot, OEM battery kill).
  const reminders = await loadHabitReminders();
  const updated   = {
    ...reminders,
    [habitId]: { hour, minute, notifId: stableId, name: habitName },
  };
  await AsyncStorage.setItem(HABIT_REMINDERS_KEY, JSON.stringify(updated));
}

export async function clearHabitReminder(habitId) {
  const N        = await getN();
  const stableId = makeHabitNotifId(habitId);
  if (N) await N.cancelScheduledNotificationAsync(stableId).catch(() => {});

  const reminders = await loadHabitReminders();
  const updated   = { ...reminders };
  delete updated[habitId];
  await AsyncStorage.setItem(HABIT_REMINDERS_KEY, JSON.stringify(updated));
}

// ── Integrity Check (startup + watchdog) ──────────────────────────────────────

/**
 * rescheduleAllHabitReminders
 *
 * Compares the OS's live scheduled notifications against habit configs stored
 * in AsyncStorage. Any missing alarms are rescheduled with their stable ID.
 *
 * Called by:
 *   - App.js on every app start (handles app-update / boot alarm loss)
 *   - runWatchdog() on foreground resume (handles OEM kills)
 *
 * Stable IDs mean this function can never create duplicates — scheduling with
 * an existing ID replaces the old alarm rather than adding a second one.
 */
export async function rescheduleAllHabitReminders() {
  const N = await getN();
  if (!N) return;

  const reminders = await loadHabitReminders();
  const habitIds  = Object.keys(reminders);
  if (habitIds.length === 0) return;

  const { status } = await N.getPermissionsAsync();
  if (status !== 'granted') return;

  // Snapshot of what the OS currently has scheduled
  let liveIds = new Set();
  try {
    const scheduled = await N.getAllScheduledNotificationsAsync();
    liveIds = new Set(scheduled.map(n => n.identifier));
  } catch { /* if snapshot fails, reschedule everything below */ }

  const updated    = { ...reminders };
  let   anyChanged = false;

  for (const habitId of habitIds) {
    const r        = reminders[habitId];
    const stableId = makeHabitNotifId(habitId);

    if (liveIds.has(stableId)) continue; // Alarm is still alive — nothing to do

    // Alarm is missing: rebuild it
    try {
      await N.scheduleNotificationAsync({
        identifier: stableId,
        content: {
          title: r.name ? `${r.name} reminder` : 'Discipline Reminder',
          body:  'Time to complete this discipline and keep your streak alive!',
          sound: 'default',
          data:  { habitId, type: 'habit_reminder' },
          ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
        },
        trigger: { type: 'daily', hour: r.hour, minute: r.minute, second: 0 },
      });
      updated[habitId] = { ...r, notifId: stableId };
      anyChanged = true;
      console.log(
        `[Discipline Tracker] Rescheduled: ${r.name} at ${r.hour}:${String(r.minute).padStart(2, '0')}`
      );
    } catch (e) {
      console.warn('[Discipline Tracker] Reschedule failed for', habitId, e?.message);
    }
  }

  if (anyChanged) {
    await AsyncStorage.setItem(HABIT_REMINDERS_KEY, JSON.stringify(updated));
  }

  // Also repair the global daily alarm (used by ProfileScreen toggle).
  // It is NOT in HABIT_REMINDERS_KEY so the loop above never touches it.
  const globalEnabled = await getNotifEnabled();
  if (globalEnabled && !liveIds.has(GLOBAL_STABLE_ID)) {
    const { hour, minute } = await getSavedReminderTime();
    try {
      await N.scheduleNotificationAsync({
        identifier: GLOBAL_STABLE_ID,
        content: {
          title: 'Discipline Tracker Reminder',
          body:  'Time to check in on your disciplines! Keep your streak alive!',
          sound: 'default',
          ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
        },
        trigger: { type: 'daily', hour, minute, second: 0 },
      });
      console.log(`[Discipline Tracker] Global reminder rescheduled at ${hour}:${String(minute).padStart(2, '0')}`);
    } catch (e) {
      console.warn('[Discipline Tracker] Global reminder reschedule failed:', e?.message);
    }
  }
}

// ── Timezone Protection ───────────────────────────────────────────────────────

/**
 * handleTimezoneChange
 *
 * On Android, expo-notifications stores alarm times as absolute epoch timestamps
 * internally. When the device timezone changes, those timestamps map to a different
 * local time than the user set. Rescheduling recalculates the correct next fire time
 * using the new local timezone.
 *
 * iOS UNCalendarNotificationTrigger adjusts automatically, but we reschedule on
 * both platforms for consistency.
 *
 * Returns true if a timezone change was detected and alarms were rescheduled.
 */
export async function handleTimezoneChange() {
  try {
    const currentTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const savedTz   = await AsyncStorage.getItem(TIMEZONE_KEY);
    await AsyncStorage.setItem(TIMEZONE_KEY, currentTz);

    if (savedTz && savedTz !== currentTz) {
      console.log(`[Discipline Tracker] TZ changed: ${savedTz} → ${currentTz} — force rescheduling`);
      await forceRescheduleAll();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * forceRescheduleAll
 *
 * Cancels and recreates every habit alarm from scratch using stored config.
 * Use after timezone changes or when the scheduler state is fully uncertain.
 * Safe to call at any time — stable IDs prevent any duplicates.
 */
export async function forceRescheduleAll() {
  const N = await getN();
  if (!N) return;

  const { status } = await N.getPermissionsAsync();
  if (status !== 'granted') return;

  const reminders = await loadHabitReminders();
  const habitIds  = Object.keys(reminders);
  if (habitIds.length === 0) return;

  const updated = { ...reminders };

  for (const habitId of habitIds) {
    const r        = reminders[habitId];
    const stableId = makeHabitNotifId(habitId);
    try {
      // Cancel first to force the OS to recalculate the next trigger time
      await N.cancelScheduledNotificationAsync(stableId).catch(() => {});
      await N.scheduleNotificationAsync({
        identifier: stableId,
        content: {
          title: r.name ? `${r.name} reminder` : 'Discipline Reminder',
          body:  'Time to complete this discipline and keep your streak alive!',
          sound: 'default',
          data:  { habitId, type: 'habit_reminder' },
          ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
        },
        trigger: { type: 'daily', hour: r.hour, minute: r.minute, second: 0 },
      });
      updated[habitId] = { ...r, notifId: stableId };
    } catch (e) {
      console.warn('[Discipline Tracker] forceRescheduleAll failed for', habitId, e?.message);
    }
  }

  await AsyncStorage.setItem(HABIT_REMINDERS_KEY, JSON.stringify(updated));
  console.log(`[Discipline Tracker] Force-rescheduled ${habitIds.length} alarms.`);
}

// ── Watchdog ──────────────────────────────────────────────────────────────────

/**
 * runWatchdog
 *
 * Rate-limited integrity sweep (maximum once per hour).
 * Call this from App.js's AppState 'active' listener so it fires
 * each time the app returns to the foreground.
 *
 * Actions performed:
 *  1. Integrity check — recreate any missing habit alarms
 *  2. Timezone check  — reschedule all alarms if device TZ changed
 */
export async function runWatchdog() {
  try {
    const lastRaw = await AsyncStorage.getItem(WATCHDOG_LAST_KEY);
    const now     = Date.now();

    // Rate limit: skip if the watchdog ran less than 1 hour ago
    if (lastRaw && now - parseInt(lastRaw, 10) < WATCHDOG_INTERVAL_MS) return;
    await AsyncStorage.setItem(WATCHDOG_LAST_KEY, String(now));

    await rescheduleAllHabitReminders();
    await handleTimezoneChange();

    console.log('[Discipline Tracker] Watchdog completed at', new Date(now).toLocaleTimeString());
  } catch (e) {
    console.warn('[Discipline Tracker] Watchdog error:', e?.message);
  }
}

// ── Android system permissions ────────────────────────────────────────────────

export async function shouldPromptExactAlarm() {
  if (Platform.OS !== 'android' || Platform.Version < 31) return false;
  const asked = await AsyncStorage.getItem(EXACT_ALARM_KEY);
  if (asked) return false;
  await AsyncStorage.setItem(EXACT_ALARM_KEY, 'true');
  return true;
}

export async function openExactAlarmSettings() {
  if (Platform.OS !== 'android') return;
  try {
    await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM');
  } catch {
    try { await Linking.openSettings(); } catch { /* ignore */ }
  }
}

export async function requestBatteryOptimizationExemptionOnce() {
  if (Platform.OS !== 'android') return;
  try {
    const asked = await AsyncStorage.getItem(BATT_OPT_KEY);
    if (asked) return;
    await AsyncStorage.setItem(BATT_OPT_KEY, 'true');
    await Linking.sendIntent(
      'android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      [{ key: 'android.provider.extra.PACKAGE_NAME', value: APP_PACKAGE }]
    );
  } catch {
    try { await Linking.openSettings(); } catch { /* ignore */ }
  }
}

// ── OEM battery guidance ──────────────────────────────────────────────────────

export async function showOemBatteryGuidance() {
  if (Platform.OS !== 'android') return;
  try {
    const asked = await AsyncStorage.getItem(OEM_BATTERY_KEY);
    if (asked) return;
    await AsyncStorage.setItem(OEM_BATTERY_KEY, 'true');

    const brand = (Platform.constants?.Brand ?? '').toLowerCase();

    let title   = 'Allow background alarms';
    let message = 'To make sure reminders fire on time, open Battery settings and set this app to "Unrestricted" or "No restrictions".';
    let intent  = 'android.settings.APP_BATTERY_USAGE_SETTINGS';

    if (brand.includes('xiaomi') || brand.includes('redmi') || brand.includes('poco')) {
      title   = 'Enable Auto-start (MIUI)';
      message = 'On Xiaomi/MIUI, go to Settings → Apps → Manage apps → Discipline Tracker → Other permissions → enable "Start in background". Also set Battery Saver to No restrictions.';
      intent  = 'android.settings.APPLICATION_DETAILS_SETTINGS';
    } else if (brand.includes('huawei') || brand.includes('honor')) {
      title   = 'Allow background launch (EMUI)';
      message = 'On Huawei, go to Settings → Battery → App Launch → Discipline Tracker → enable Auto-launch, Secondary launch, and Run in background.';
      intent  = 'android.settings.APPLICATION_DETAILS_SETTINGS';
    } else if (brand.includes('samsung')) {
      title   = 'Remove from Sleeping apps (Samsung)';
      message = 'On Samsung, go to Settings → Battery → Background usage limits → check "Sleeping apps" and remove Discipline Tracker if it is listed there.';
      intent  = 'android.settings.APPLICATION_DETAILS_SETTINGS';
    } else if (
      brand.includes('oneplus') || brand.includes('oppo') ||
      brand.includes('realme') || brand.includes('vivo')
    ) {
      title   = 'Allow background activity';
      message = 'Go to Settings → Battery → Battery Optimization → find Discipline Tracker and set it to "Don\'t optimize".';
      intent  = 'android.settings.APPLICATION_DETAILS_SETTINGS';
    }

    Alert.alert(title, message, [
      {
        text: 'Open Settings',
        onPress: async () => {
          try {
            await Linking.sendIntent(intent, [
              { key: 'android.provider.extra.APP_PACKAGE', value: APP_PACKAGE },
            ]);
          } catch {
            try { await Linking.openSettings(); } catch { /* ignore */ }
          }
        },
      },
      { text: 'Later', style: 'cancel' },
    ]);
  } catch { /* non-fatal */ }
}

// ── Test notification ─────────────────────────────────────────────────────────

export async function sendTestNotification() {
  const N = await getN();
  if (!N) return false;
  await ensureAndroidChannel(N);
  try {
    await N.scheduleNotificationAsync({
      identifier: 'habitflow-test',
      content: {
        title: 'Reminder is working!',
        body:  'Your discipline reminders are set up correctly.',
        sound: 'default',
        ...(Platform.OS === 'android' && { channelId: HABIT_CHANNEL_ID }),
      },
      trigger: { type: 'timeInterval', seconds: 5 },
    });
    return true;
  } catch (e) {
    console.warn('[Discipline Tracker] Test notification failed:', e?.message || e);
    return false;
  }
}
