/**
 * Pomodoro session storage
 * Key: @habitflow_pomodoro
 * Shape: { [habitId]: [{ id, date, completedAt }] }
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@habitflow_pomodoro';

export async function getAllSessions() {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : {};
}

export async function getHabitSessions(habitId) {
  const all = await getAllSessions();
  return all[habitId] || [];
}

export async function getHabitSessionCount(habitId) {
  const sessions = await getHabitSessions(habitId);
  return sessions.length;
}

/** Add a completed 25-min work session for a habit (or 'generic' if no habitId) */
export async function addPomodoroSession(habitId = 'generic') {
  const all = await getAllSessions();
  const sessions = all[habitId] || [];
  sessions.push({
    id:          Date.now().toString(),
    date:        new Date().toISOString().split('T')[0],
    completedAt: new Date().toISOString(),
  });
  all[habitId] = sessions;
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
  return sessions.length;
}

/** Returns { [habitId]: count } for all habits in the provided id list */
export async function getSessionCounts(habitIds) {
  const all = await getAllSessions();
  const result = {};
  habitIds.forEach(id => { result[id] = (all[id] || []).length; });
  return result;
}
