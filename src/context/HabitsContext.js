import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { supabase } from '../config/supabase';

const HABITS_STORAGE_KEY = '@discipline_tracker_habits';
const FREQ_STORAGE_KEY = '@habitflow_frequencies';
const SKIPS_STORAGE_KEY = '@habitflow_skips';
const CATEGORIES_STORAGE_KEY = '@habitflow_categories';
const STARRED_STORAGE_KEY = '@habitflow_starred';

const HabitsContext = createContext({
  habits: [],
  frequencies: {},
  skips: {},
  categories: {},
  starred: [],
  loading: true,
  online: false,
  syncStatus: 'idle',
  syncError: '',
  pendingCount: 0,
  loadHabits: async () => {},
  createHabit: async () => {},
  saveHabit: async () => {},
  deleteHabit: async () => {},
  retrySync: async () => {},
  setSkips: () => {},
  setFrequencies: () => {},
  setCategories: () => {},
  setStarred: () => {},
});

function isNetworkAvailable(state) {
  return state.isConnected === true && state.isInternetReachable !== false;
}

function mergeRemoteHabits(remoteHabits, pending) {
  const rows = new Map(remoteHabits.map(habit => [habit.id, habit]));
  Object.entries(pending).forEach(([id, operation]) => {
    if (operation.type === 'delete') {
      rows.delete(id);
    } else {
      rows.set(id, operation.row);
    }
  });
  return Array.from(rows.values());
}

export function HabitsProvider({ children, userId }) {
  const storageKey = `${HABITS_STORAGE_KEY}:${userId || 'guest'}`;
  const [habits, setHabits] = useState([]);
  const [frequencies, setFrequencies] = useState({});
  const [skips, setSkips] = useState({});
  const [categories, setCategories] = useState({});
  const [starred, setStarred] = useState([]);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [syncError, setSyncError] = useState('');
  const [pendingCount, setPendingCount] = useState(0);

  const stateRef = useRef({ habits: [], pending: {} });
  const writeChainRef = useRef(Promise.resolve());
  const onlineRef = useRef(false);
  const syncingRef = useRef(false);
  const revisionRef = useRef(0);
  const retryTimerRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const loadGenerationRef = useRef(0);
  const refreshRemoteRef = useRef(null);
  const syncPendingRef = useRef(null);

  const commitState = useCallback((nextState) => {
    stateRef.current = nextState;
    setHabits(nextState.habits);
    setPendingCount(Object.keys(nextState.pending).length);

    const write = writeChainRef.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem(storageKey, JSON.stringify(nextState)));
    writeChainRef.current = write;
    return write;
  }, [storageKey]);

  const loadAll = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    setLoading(true);
    stateRef.current = { habits: [], pending: {} };
    setHabits([]);
    setPendingCount(0);

    try {
      const [rawState, rawFreq, rawSkips, rawCats, rawStarred] = await Promise.all([
        AsyncStorage.getItem(storageKey),
        AsyncStorage.getItem(FREQ_STORAGE_KEY),
        AsyncStorage.getItem(SKIPS_STORAGE_KEY),
        AsyncStorage.getItem(CATEGORIES_STORAGE_KEY),
        AsyncStorage.getItem(STARRED_STORAGE_KEY),
      ]);
      if (generation !== loadGenerationRef.current) return;

      let cachedState = { habits: [], pending: {} };
      if (rawState) {
        const parsed = JSON.parse(rawState);
        cachedState = {
          habits: Array.isArray(parsed.habits) ? parsed.habits : [],
          pending: parsed.pending && typeof parsed.pending === 'object' ? parsed.pending : {},
        };
      }
      stateRef.current = cachedState;
      setHabits(cachedState.habits);
      setPendingCount(Object.keys(cachedState.pending).length);
      if (rawFreq) setFrequencies(JSON.parse(rawFreq));
      if (rawSkips) setSkips(JSON.parse(rawSkips));
      if (rawCats) setCategories(JSON.parse(rawCats));
      if (rawStarred) setStarred(JSON.parse(rawStarred));
    } catch (error) {
      console.error('[HabitsContext] local load error:', error);
    } finally {
      if (generation === loadGenerationRef.current) setLoading(false);
    }

    if (generation === loadGenerationRef.current && userId && onlineRef.current) {
      refreshRemoteRef.current?.();
    }
  }, [commitState, storageKey, userId]);

  const refreshRemote = useCallback(async () => {
    if (!userId || !onlineRef.current) return;
    try {
      const { data, error } = await supabase
        .from('habits')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      const current = stateRef.current;
      await commitState({
        habits: mergeRemoteHabits(data || [], current.pending),
        pending: current.pending,
      });
      if (Object.keys(current.pending).length) syncPendingRef.current?.();
    } catch (error) {
      console.error('[HabitsContext] remote load error:', error);
    }
  }, [commitState, userId]);
  refreshRemoteRef.current = refreshRemote;

  const scheduleRetry = useCallback(() => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    const delay = Math.min(2000 * (2 ** retryAttemptRef.current), 60000);
    retryAttemptRef.current += 1;
    retryTimerRef.current = setTimeout(() => {
      syncPendingRef.current?.();
    }, delay + Math.random() * Math.min(delay * 0.25, 10000));
  }, []);

  const syncPending = useCallback(async () => {
    if (!userId || syncingRef.current || !onlineRef.current) return;
    const operations = Object.entries(stateRef.current.pending);
    if (!operations.length) {
      setSyncStatus('idle');
      setSyncError('');
      return;
    }

    syncingRef.current = true;
    setSyncStatus('syncing');
    setSyncError('');
    let failed = false;
    try {
      for (const [id, operation] of operations) {
        if (operation.type === 'delete') {
          const { error } = await supabase
            .from('habits')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);
          if (error) throw error;
        } else {
          const { data: remote, error: readError } = await supabase
            .from('habits')
            .select('completions')
            .eq('id', id)
            .eq('user_id', userId)
            .maybeSingle();
          if (readError) throw readError;

          const completions = { ...(remote?.completions || operation.row.completions || {}) };
          Object.entries(operation.completionChanges || {}).forEach(([date, value]) => {
            if (value === null) delete completions[date];
            else completions[date] = value;
          });
          const { error } = await supabase
            .from('habits')
            .upsert({ ...operation.row, completions }, { onConflict: 'id' });
          if (error) throw error;
        }

        const current = stateRef.current;
        if (current.pending[id]?.revision === operation.revision) {
          const nextPending = { ...current.pending };
          delete nextPending[id];
          await commitState({ habits: current.habits, pending: nextPending });
        }
      }

      retryAttemptRef.current = 0;
      setSyncStatus('idle');
      setSyncError('');
    } catch (error) {
      failed = true;
      console.error('[HabitsContext] sync error:', error);
      setSyncStatus('error');
      setSyncError(error?.message || 'Could not sync saved changes.');
      if (onlineRef.current && Object.keys(stateRef.current.pending).length) scheduleRetry();
    } finally {
      syncingRef.current = false;
      if (!failed && onlineRef.current && Object.keys(stateRef.current.pending).length) {
        syncPendingRef.current?.();
      }
    }
  }, [commitState, scheduleRetry, userId]);
  syncPendingRef.current = syncPending;

  const saveHabit = useCallback(async (habit) => {
    const current = stateRef.current;
    const previous = current.habits.find(item => item.id === habit.id);
    const nextHabits = previous
      ? current.habits.map(item => item.id === habit.id ? habit : item)
      : [...current.habits, habit];
    let pending = current.pending;

    if (userId && userId !== 'demo-user') {
      const previousOperation = pending[habit.id];
      const completionChanges = { ...(previousOperation?.completionChanges || {}) };
      if (previous) {
        const dates = new Set([
          ...Object.keys(previous.completions || {}),
          ...Object.keys(habit.completions || {}),
        ]);
        dates.forEach(date => {
          const before = previous.completions?.[date] === true;
          const after = habit.completions?.[date] === true;
          if (before !== after) completionChanges[date] = after ? true : null;
        });
      }
      pending = {
        ...pending,
        [habit.id]: {
          type: 'upsert',
          row: habit,
          completionChanges,
          revision: ++revisionRef.current,
        },
      };
    }

    await commitState({ habits: nextHabits, pending });
    if (userId && onlineRef.current) syncPendingRef.current?.();
    return habit;
  }, [commitState, userId]);

  const createHabit = useCallback(async ({ name, icon, color }) => {
    const habit = {
      id: Crypto.randomUUID(),
      name: name.trim(),
      icon,
      color,
      user_id: userId || 'demo-user',
      completions: {},
      created_at: new Date().toISOString(),
    };
    return saveHabit(habit);
  }, [saveHabit, userId]);

  const deleteHabit = useCallback(async (habitId) => {
    const current = stateRef.current;
    const pending = { ...current.pending };
    if (userId && userId !== 'demo-user') {
      pending[habitId] = {
        type: 'delete',
        revision: ++revisionRef.current,
      };
    }
    await commitState({
      habits: current.habits.filter(habit => habit.id !== habitId),
      pending,
    });

    setFrequencies(previous => {
      const next = { ...previous };
      delete next[habitId];
      AsyncStorage.setItem(FREQ_STORAGE_KEY, JSON.stringify(next)).catch(error => {
        console.error('[HabitsContext] frequency cleanup error:', error);
      });
      return next;
    });
    setSkips(previous => {
      const next = { ...previous };
      delete next[habitId];
      AsyncStorage.setItem(SKIPS_STORAGE_KEY, JSON.stringify(next)).catch(error => {
        console.error('[HabitsContext] skip cleanup error:', error);
      });
      return next;
    });
    setCategories(previous => {
      const next = { ...previous };
      delete next[habitId];
      AsyncStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(next)).catch(error => {
        console.error('[HabitsContext] category cleanup error:', error);
      });
      return next;
    });
    setStarred(previous => {
      const next = previous.filter(id => id !== habitId);
      AsyncStorage.setItem(STARRED_STORAGE_KEY, JSON.stringify(next)).catch(error => {
        console.error('[HabitsContext] starred cleanup error:', error);
      });
      return next;
    });
    if (userId && onlineRef.current) syncPendingRef.current?.();
  }, [commitState, userId]);

  const retrySync = useCallback(async () => {
    retryAttemptRef.current = 0;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    syncPendingRef.current?.();
  }, []);

  useEffect(() => {
    loadAll();
    Network.getNetworkStateAsync()
      .then(state => {
        const available = isNetworkAvailable(state);
        onlineRef.current = available;
        setOnline(available);
        if (available) refreshRemoteRef.current?.();
      })
      .catch(error => console.error('[HabitsContext] network status error:', error));

    const networkSubscription = Network.addNetworkStateListener(state => {
      const available = isNetworkAvailable(state);
      onlineRef.current = available;
      setOnline(available);
      if (available) refreshRemoteRef.current?.();
    });
    const appStateSubscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        if (onlineRef.current) refreshRemoteRef.current?.();
        syncPendingRef.current?.();
      }
    });

    return () => {
      loadGenerationRef.current += 1;
      networkSubscription.remove();
      appStateSubscription.remove();
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [loadAll]);

  useEffect(() => {
    if (!online) {
      setSyncStatus('offline');
      return;
    }
    if (pendingCount) syncPendingRef.current?.();
    else {
      setSyncStatus('idle');
      setSyncError('');
    }
  }, [online, pendingCount]);

  return (
    <HabitsContext.Provider value={{
      habits,
      frequencies,
      setFrequencies,
      skips,
      setSkips,
      categories,
      setCategories,
      starred,
      setStarred,
      loading,
      online,
      syncStatus,
      syncError,
      pendingCount,
      loadHabits: loadAll,
      createHabit,
      saveHabit,
      deleteHabit,
      retrySync,
    }}>
      {children}
    </HabitsContext.Provider>
  );
}

export function useHabits() {
  return useContext(HabitsContext);
}
