/**
 * Location-based habit reminders
 *
 * Uses expo-location geofencing (background) to send a notification
 * when the user arrives home (within 200 m of the saved home point).
 *
 * Requirements for production builds:
 *  - iOS: "Always" location permission (prompted via requestBackgroundPermissionsAsync)
 *  - Android: ACCESS_BACKGROUND_LOCATION permission (already added to app.json)
 *  - Does NOT work reliably in Expo Go on iOS — use a dev/production build.
 */

import * as Location    from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';

const GEOFENCE_TASK     = 'HABITFLOW_HOME_GEOFENCE';
const HOME_KEY          = '@habitflow_home_location';
const LOC_NOTIF_KEY     = '@habitflow_location_notif';
const LAST_NOTIF_DAY_KEY = '@habitflow_loc_notif_day';

// ── Background task — must be defined at module top level ─────────────────────

TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
  if (error) { console.error('[Geofence]', error.message); return; }

  const { eventType } = data;
  if (eventType === Location.GeofencingEventType.Enter) {
    try {
      // Only fire once per day
      const today = new Date().toISOString().split('T')[0];
      const lastDay = await AsyncStorage.getItem(LAST_NOTIF_DAY_KEY);
      if (lastDay === today) return;
      await AsyncStorage.setItem(LAST_NOTIF_DAY_KEY, today);

      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Welcome home! 🏠',
          body:  "You're back — time to check your disciplines for today 🌿",
          sound: true,
        },
        trigger: null, // fire immediately
      });
    } catch (e) { console.error('[Geofence notify]', e); }
  }
});

// ── Permission helpers ────────────────────────────────────────────────────────

export async function requestLocationPermission() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === 'granted';
}

export async function hasForegroundLocationPermission() {
  const { status } = await Location.getForegroundPermissionsAsync();
  return status === 'granted';
}

// ── Home location ─────────────────────────────────────────────────────────────

/** Grabs current GPS position and saves it as "home" */
export async function saveCurrentAsHome() {
  const { coords } = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  const home = { latitude: coords.latitude, longitude: coords.longitude };
  await AsyncStorage.setItem(HOME_KEY, JSON.stringify(home));
  return home;
}

export async function getHomeLocation() {
  const raw = await AsyncStorage.getItem(HOME_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function clearHomeLocation() {
  await AsyncStorage.removeItem(HOME_KEY);
}

// ── Geofence start / stop ─────────────────────────────────────────────────────

export async function startHomeGeofence(latitude, longitude) {
  await Location.startGeofencingAsync(GEOFENCE_TASK, [
    {
      identifier:    'home',
      latitude,
      longitude,
      radius:        200,          // metres
      notifyOnEnter: true,
      notifyOnExit:  false,
    },
  ]);
  await AsyncStorage.setItem(LOC_NOTIF_KEY, 'true');
}

export async function stopHomeGeofence() {
  try {
    const running = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK);
    if (running) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  } catch (_) {}
  await AsyncStorage.setItem(LOC_NOTIF_KEY, 'false');
}

export async function getLocationNotifEnabled() {
  try {
    const running = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK);
    return running;
  } catch (_) {
    const val = await AsyncStorage.getItem(LOC_NOTIF_KEY);
    return val === 'true';
  }
}
