/**
 * Per-habit comments / notes
 * Key: @habitflow_comments
 * Shape: { [habitId]: [{ id, text, date, createdAt }] }
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@habitflow_comments';

async function load() {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : {};
}

async function save(data) {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

/** Returns comments for a habit, newest first */
export async function getHabitComments(habitId) {
  const all = await load();
  return (all[habitId] || []).sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

/** Adds a new comment; returns the created comment object */
export async function addComment(habitId, text) {
  const all  = await load();
  const list = all[habitId] || [];
  const item = {
    id:        Date.now().toString(),
    text:      text.trim(),
    date:      new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString(),
  };
  list.unshift(item);
  all[habitId] = list;
  await save(all);
  return item;
}

/** Removes a comment by id */
export async function deleteComment(habitId, commentId) {
  const all = await load();
  if (!all[habitId]) return;
  all[habitId] = all[habitId].filter(c => c.id !== commentId);
  await save(all);
}

/** Returns all comments across every habit (for history views) */
export async function getAllComments() {
  return load();
}
