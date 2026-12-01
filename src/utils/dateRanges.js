/**
 * Per-habit challenge date ranges
 * Key: @habitflow_dateranges
 * Shape: { [habitId]: { startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD' } }
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@habitflow_dateranges';

async function load() {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : {};
}

async function save(data) {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

export async function getDateRanges() {
  return load();
}

export async function saveDateRange(habitId, startDate, endDate) {
  const all = await load();
  all[habitId] = { startDate, endDate };
  await save(all);
}

export async function clearDateRange(habitId) {
  const all = await load();
  delete all[habitId];
  await save(all);
}

/** Returns days between two YYYY-MM-DD strings (inclusive) */
export function rangeDays(startDate, endDate) {
  const ms = new Date(endDate) - new Date(startDate);
  return Math.round(ms / 86400000) + 1;
}
