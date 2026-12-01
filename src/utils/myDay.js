import AsyncStorage from '@react-native-async-storage/async-storage';
const KEY = '@habitflow_my_day';

export async function getMyDay() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function toggleMyDay(habitId) {
  const current = await getMyDay();
  const updated = current.includes(habitId)
    ? current.filter(id => id !== habitId)
    : [...current, habitId];
  await AsyncStorage.setItem(KEY, JSON.stringify(updated));
  return updated;
}
