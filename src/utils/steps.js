import AsyncStorage from '@react-native-async-storage/async-storage';
const KEY = '@habitflow_steps';

async function getAll() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

async function saveAll(data) {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

export async function getHabitSteps(habitId) {
  const all = await getAll();
  return all[habitId] || [];
}

export async function addStep(habitId, text) {
  const all = await getAll();
  const steps = all[habitId] || [];
  const step = { id: Date.now().toString(), text: text.trim(), done: false };
  const updated = { ...all, [habitId]: [...steps, step] };
  await saveAll(updated);
  return updated[habitId];
}

export async function toggleStep(habitId, stepId) {
  const all = await getAll();
  const steps = (all[habitId] || []).map(s =>
    s.id === stepId ? { ...s, done: !s.done } : s
  );
  await saveAll({ ...all, [habitId]: steps });
  return steps;
}

export async function deleteStep(habitId, stepId) {
  const all = await getAll();
  const steps = (all[habitId] || []).filter(s => s.id !== stepId);
  await saveAll({ ...all, [habitId]: steps });
  return steps;
}
