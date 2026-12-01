import AsyncStorage from '@react-native-async-storage/async-storage';
const KEY = '@habitflow_starred';

async function getRaw() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function loadStarred() {
  return getRaw();
}

export async function toggleStarred(habitId) {
  const current = await getRaw();
  const updated = current.includes(habitId)
    ? current.filter(id => id !== habitId)
    : [...current, habitId];
  await AsyncStorage.setItem(KEY, JSON.stringify(updated));
  return updated;
}
