/**
 * notificationService.js
 *
 * Motivational + remote push layer for Discipline Tracker.
 *
 * Responsibilities:
 *  1. Register the device with Native Notify (remote push when app is closed)
 *  2. Schedule daily motivational reminders (local, expo-notifications)
 *  3. Streak reminder notification
 *  4. Integrity check for motivational / streak alarms
 *
 * Architecture:
 *  Native Notify → remote push when the app is fully closed + broadcast from dashboard
 *  expo-notifications → local scheduled notifications (works offline, no server needed)
 *
 * Stable IDs:
 *  Motivational: 'habitflow-motivational-1' … 'habitflow-motivational-7'
 *  Streak:       'habitflow-streak-daily'
 *
 *  Stable IDs mean rescheduling always replaces rather than duplicates.
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

// ─── Native Notify credentials ────────────────────────────────────────────────
export const NATIVE_NOTIFY_APP_ID    = 33510;
export const NATIVE_NOTIFY_APP_TOKEN = 'myH0ZP2tYulsmJi7JS8Wvd';

const NATIVE_NOTIFY_SUB_ID_KEY = '@habitflow_nn_sub_id';

// ─── Stable notification IDs ──────────────────────────────────────────────────

// Motivational: one per weekday so each day shows a different message
const motivationalId  = (weekday) => `habitflow-motivational-${weekday}`;
const STREAK_NOTIF_ID = 'habitflow-streak-daily';

// ─── AsyncStorage keys ────────────────────────────────────────────────────────

const MOTIVATIONAL_HOUR_KEY        = '@habitflow_motivational_hour';
const MOTIVATIONAL_MINUTE_KEY      = '@habitflow_motivational_minute';
const STREAK_HOUR_KEY              = '@habitflow_streak_hour';
const STREAK_MINUTE_KEY            = '@habitflow_streak_minute';
const LAST_OPEN_DATE_KEY           = '@habitflow_last_open_date';
const GUEST_ID_KEY                 = '@habitflow_guest_device_id';
const MOTIVATIONAL_WATCHDOG_KEY    = '@habitflow_motivational_watchdog_last';
const MOTIVATIONAL_WATCHDOG_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

// ─── Motivational message pool ────────────────────────────────────────────────

const MOTIVATIONAL_MESSAGES = [
  {
    title: "Don't break your streak! 🔥",
    body:  "You've been consistent — one more day keeps the fire alive!",
  },
  {
    title: "You're one step closer 🚀",
    body:  "Consistent routines lead to great outcomes. Keep going!",
  },
  {
    title: "Complete today's discipline! ✅",
    body:  "Stay consistent and build momentum every single day.",
  },
  {
    title: "Your future self is counting on you 💪",
    body:  "Just a few minutes today makes a big difference tomorrow.",
  },
  {
    title: "Discipline check-in time! ⏰",
    body:  "Your goals are waiting. Open the app and mark today complete!",
  },
  {
    title: "Consistency is your superpower ⚡",
    body:  "Small daily actions compound into massive results.",
  },
  {
    title: "Don't let yesterday's effort go to waste 🏆",
    body:  "You showed up before — show up again today!",
  },
  {
    title: "Evening reminder 🌙",
    body:  "Before the day ends, check your disciplines and stay on track.",
  },
  {
    title: "Your streak is on the line 🔥",
    body:  "You haven't logged your disciplines yet today. Open Discipline Tracker now!",
  },
  {
    title: "Champions stay consistent 🥇",
    body:  "Top performers never skip. Neither should you!",
  },
];

// ─── Expo Go guard ────────────────────────────────────────────────────────────

const isExpoGo = Constants.executionEnvironment === 'storeClient';

let _Notifications = null;
async function getNotifications() {
  if (isExpoGo) return null;
  if (_Notifications) return _Notifications;
  try {
    _Notifications = await import('expo-notifications');
    return _Notifications;
  } catch {
    return null;
  }
}

// ─── Android notification channel ────────────────────────────────────────────

const MOTIVATIONAL_CHANNEL_ID = 'motivational-reminders';

async function ensureMotivationalChannel(N) {
  if (Platform.OS !== 'android') return;
  try {
    await N.setNotificationChannelAsync(MOTIVATIONAL_CHANNEL_ID, {
      name:             'Motivational Reminders',
      importance:       N.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor:       '#16a34a',
      sound:            'default',
      enableVibrate:    true,
      enableLights:     true,
      showBadge:        false,
    });
  } catch (e) {
    console.warn('[NotiService] Channel creation failed:', e?.message);
  }
}

// ─── 1. Native Notify — device registration ───────────────────────────────────

export async function registerDeviceWithNativeNotify(userId) {
  if (isExpoGo) return;
  if (!userId) {
    console.warn('[NotiService] registerDeviceWithNativeNotify called without userId');
    return;
  }
  try {
    const { registerIndieID } = await import('native-notify');
    await registerIndieID(String(userId), NATIVE_NOTIFY_APP_ID, NATIVE_NOTIFY_APP_TOKEN);
    await AsyncStorage.setItem(NATIVE_NOTIFY_SUB_ID_KEY, String(userId));
    console.log('[NotiService] Registered with Native Notify. Sub ID:', userId);
  } catch (e) {
    console.warn('[NotiService] Native Notify registration failed:', e?.message || e);
  }
}

export async function unregisterDeviceFromNativeNotify() {
  try {
    const subId = await AsyncStorage.getItem(NATIVE_NOTIFY_SUB_ID_KEY);
    if (!subId) return;
    const { unregisterIndieDevice } = await import('native-notify');
    await unregisterIndieDevice(subId, NATIVE_NOTIFY_APP_ID, NATIVE_NOTIFY_APP_TOKEN);
    await AsyncStorage.removeItem(NATIVE_NOTIFY_SUB_ID_KEY);
    console.log('[NotiService] Unregistered from Native Notify');
  } catch (e) {
    console.warn('[NotiService] Native Notify unregister failed:', e?.message || e);
  }
}

// ─── 2. Permissions ───────────────────────────────────────────────────────────

export async function requestPushPermissions() {
  const N = await getNotifications();
  if (!N) return false;
  const { status: existing } = await N.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await N.requestPermissionsAsync();
  return status === 'granted';
}

// ─── 3. Motivational reminders ────────────────────────────────────────────────

/**
 * scheduleMotivationalReminders
 *
 * Schedules 7 weekly notifications — one per day of the week — each with a
 * different motivational message. Uses stable IDs (habitflow-motivational-1 … 7)
 * so re-scheduling replaces existing slots rather than creating duplicates.
 *
 * The user's preferred hour:minute is persisted so integrity checks can
 * reschedule at the same time after alarms are lost.
 */
export async function scheduleMotivationalReminders(hour = 19, minute = 0) {
  const N = await getNotifications();
  if (!N) return;

  await ensureMotivationalChannel(N);

  const granted = await requestPushPermissions();
  if (!granted) {
    console.warn('[NotiService] Permission not granted — skipping motivational schedule');
    return;
  }

  // Persist user's preferred time so integrity check can use the right hour/minute
  await AsyncStorage.setItem(MOTIVATIONAL_HOUR_KEY,   String(hour));
  await AsyncStorage.setItem(MOTIVATIONAL_MINUTE_KEY, String(minute));

  // WeekDay 1 = Sunday … 7 = Saturday (expo-notifications convention)
  for (let weekday = 1; weekday <= 7; weekday++) {
    const msg = MOTIVATIONAL_MESSAGES[(weekday - 1) % MOTIVATIONAL_MESSAGES.length];
    try {
      await N.scheduleNotificationAsync({
        identifier: motivationalId(weekday),   // ← stable: replaces existing slot
        content: {
          title: msg.title,
          body:  msg.body,
          sound: 'default',
          data:  { type: 'motivational' },
          ...(Platform.OS === 'android' && { channelId: MOTIVATIONAL_CHANNEL_ID }),
        },
        trigger: { type: 'weekly', weekday, hour, minute, second: 0 },
      });
    } catch (e) {
      console.warn(`[NotiService] Failed to schedule weekday ${weekday}:`, e?.message);
    }
  }

  console.log(`[NotiService] Motivational reminders set at ${hour}:${String(minute).padStart(2, '0')}`);
}

export async function cancelMotivationalReminders() {
  const N = await getNotifications();
  if (!N) return;
  // Cancel all 7 stable slots
  for (let weekday = 1; weekday <= 7; weekday++) {
    await N.cancelScheduledNotificationAsync(motivationalId(weekday)).catch(() => {});
  }
}

// ─── 4. Streak reminder ───────────────────────────────────────────────────────

export async function scheduleStreakReminder(hour = 20, minute = 0) {
  const N = await getNotifications();
  if (!N) return;

  await ensureMotivationalChannel(N);

  const granted = await requestPushPermissions();
  if (!granted) return;

  await AsyncStorage.setItem(STREAK_HOUR_KEY,   String(hour));
  await AsyncStorage.setItem(STREAK_MINUTE_KEY, String(minute));

  try {
    await N.scheduleNotificationAsync({
      identifier: STREAK_NOTIF_ID,             // ← stable: replaces existing alarm
      content: {
        title: "Don't break your streak! 🔥",
        body:  "You haven't checked in today. Open Discipline Tracker and keep your streak alive!",
        sound: 'default',
        data:  { type: 'streak_reminder' },
        ...(Platform.OS === 'android' && { channelId: MOTIVATIONAL_CHANNEL_ID }),
      },
      trigger: { type: 'daily', hour, minute, second: 0 },
    });
    console.log(`[NotiService] Streak reminder set at ${hour}:${String(minute).padStart(2, '0')}`);
  } catch (e) {
    console.warn('[NotiService] Streak reminder failed:', e?.message);
  }
}

export async function cancelStreakReminder() {
  const N = await getNotifications();
  if (!N) return;
  await N.cancelScheduledNotificationAsync(STREAK_NOTIF_ID).catch(() => {});
}

// ─── 5. Motivational + streak integrity check ─────────────────────────────────

/**
 * checkMotivationalIntegrity
 *
 * Verifies that all 7 motivational weekly slots and the streak daily alarm
 * are still present in the OS scheduler. Recreates any that are missing.
 *
 * Called by:
 *   - initializeNotificationService() on startup
 *   - App.js AppState 'active' watchdog
 *
 * Uses stable IDs — calling scheduleNotificationAsync with an existing ID
 * replaces rather than duplicates, so this is always safe to call.
 */
export async function checkMotivationalIntegrity() {
  const N = await getNotifications();
  if (!N) return;

  // Rate-limit: skip if already ran within the last hour (same pattern as runWatchdog)
  const lastRaw = await AsyncStorage.getItem(MOTIVATIONAL_WATCHDOG_KEY);
  const now     = Date.now();
  if (lastRaw && now - parseInt(lastRaw, 10) < MOTIVATIONAL_WATCHDOG_INTERVAL_MS) return;
  await AsyncStorage.setItem(MOTIVATIONAL_WATCHDOG_KEY, String(now));

  const { status } = await N.getPermissionsAsync();
  if (status !== 'granted') return;

  // Snapshot of live scheduled notification IDs
  let liveIds = new Set();
  try {
    const scheduled = await N.getAllScheduledNotificationsAsync();
    liveIds = new Set(scheduled.map(n => n.identifier));
  } catch { /* reschedule everything if snapshot fails */ }

  // Load saved times so we reschedule at the user's preferred time
  const mHour   = parseInt(await AsyncStorage.getItem(MOTIVATIONAL_HOUR_KEY)   ?? '19', 10);
  const mMinute = parseInt(await AsyncStorage.getItem(MOTIVATIONAL_MINUTE_KEY) ?? '0',  10);
  const sHour   = parseInt(await AsyncStorage.getItem(STREAK_HOUR_KEY)         ?? '20', 10);
  const sMinute = parseInt(await AsyncStorage.getItem(STREAK_MINUTE_KEY)       ?? '0',  10);

  // Check motivational slots (7 per week)
  let anyMotivationalMissing = false;
  for (let weekday = 1; weekday <= 7; weekday++) {
    if (!liveIds.has(motivationalId(weekday))) {
      anyMotivationalMissing = true;
      break;
    }
  }

  if (anyMotivationalMissing) {
    console.log('[NotiService] Motivational reminders missing — rescheduling');
    await scheduleMotivationalReminders(mHour, mMinute);
  }

  // Check streak reminder
  if (!liveIds.has(STREAK_NOTIF_ID)) {
    console.log('[NotiService] Streak reminder missing — rescheduling');
    await scheduleStreakReminder(sHour, sMinute);
  }
}

// ─── 6. Foreground handler ────────────────────────────────────────────────────

export async function configureNotificationHandler() {
  const N = await getNotifications();
  if (!N) return;

  N.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge:  false,
    }),
  });

  await ensureMotivationalChannel(N);
  console.log('[NotiService] Notification handler configured');
}

// ─── 7. Notification listeners ────────────────────────────────────────────────

export async function addNotificationResponseListener(callback) {
  const N = await getNotifications();
  if (!N) return { remove: () => {} };
  return N.addNotificationResponseReceivedListener(callback);
}

export async function addNotificationReceivedListener(callback) {
  const N = await getNotifications();
  if (!N) return { remove: () => {} };
  return N.addNotificationReceivedListener(callback);
}

// ─── 8. App open tracking ─────────────────────────────────────────────────────

export async function recordAppOpen() {
  const today = new Date().toISOString().slice(0, 10);
  await AsyncStorage.setItem(LAST_OPEN_DATE_KEY, today);
}

// ─── 9. Full initialization (call once on app startup) ────────────────────────

/**
 * initializeNotificationService
 *
 * Runs the full startup sequence in the correct order:
 *  1. Configure foreground display handler
 *  2. Request permissions
 *  3. Register device with Native Notify (remote push)
 *  4. Run motivational + streak integrity check (schedules if missing/lost)
 *  5. Record app open date
 */
export async function initializeNotificationService(userId) {
  try {
    // Step 1: foreground handler
    await configureNotificationHandler();

    // Step 2: permissions
    const granted = await requestPushPermissions();
    if (!granted) {
      console.log('[NotiService] Permissions not granted — remote push disabled');
      return;
    }

    // Step 3: Native Notify registration
    const subId = userId ?? await getOrCreateGuestId();
    await registerDeviceWithNativeNotify(subId);

    // Step 4: motivational + streak integrity check
    // Schedules from scratch on first launch; repairs any alarms lost due to
    // app update, device reboot (on OEM-restricted devices), or OS cleanup.
    await checkMotivationalIntegrity();

    // Step 5: record today
    await recordAppOpen();

    console.log('[NotiService] Initialized. User:', subId);
  } catch (e) {
    console.warn('[NotiService] Initialization error:', e?.message || e);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getOrCreateGuestId() {
  const existing = await AsyncStorage.getItem(GUEST_ID_KEY);
  if (existing) return existing;
  const id = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  await AsyncStorage.setItem(GUEST_ID_KEY, id);
  return id;
}

export async function getRegisteredSubId() {
  return AsyncStorage.getItem(NATIVE_NOTIFY_SUB_ID_KEY);
}
