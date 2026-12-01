import { useState, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Modal, Alert, Animated, Dimensions, Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ConfettiCannon from 'react-native-confetti-cannon';
import { useTheme } from '../context/ThemeContext';
import { hapticLight, hapticSuccess, hapticWarning, hapticSelect } from '../utils/haptics';
import { loadHabitReminders, setHabitReminder, clearHabitReminder } from '../utils/notifications';
import PomodoroModal from '../components/PomodoroModal';
import HabitDetailModal from '../components/HabitDetailModal';
import HabitFormModal, { CATEGORIES, DEFAULT_REMINDER } from '../components/HabitFormModal';
import ConfirmModal from '../components/ConfirmModal';
import { useHabits } from '../context/HabitsContext';
import { getSessionCounts } from '../utils/pomodoroStorage';
import { getDateRanges, saveDateRange, clearDateRange } from '../utils/dateRanges';
import TextInput from '../components/AppTextInput';

const { width: SCREEN_W } = Dimensions.get('window');

const FREQ_STORAGE_KEY      = '@habitflow_frequencies';
const SKIPS_STORAGE_KEY     = '@habitflow_skips';
const CATEGORIES_STORAGE_KEY = '@habitflow_categories';
const STARRED_STORAGE_KEY   = '@habitflow_starred';

const DAY_SHORT  = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const SORT_OPTIONS = [
  { key: 'default',    label: 'Default order' },
  { key: 'name',       label: 'Name (A–Z)' },
  { key: 'streak',     label: 'Longest streak' },
  { key: 'completion', label: 'Incomplete first' },
];


// ── Pure helpers ──────────────────────────────────────────────────────────────

function isHabitScheduled(habitId, date, frequencies) {
  const freq = frequencies[habitId];
  if (!freq || freq.type === 'daily') return true;
  const dow = date.getDay();
  if (freq.type === 'weekdays') return dow >= 1 && dow <= 5;
  if (freq.type === 'weekends') return dow === 0 || dow === 6;
  if (freq.type === 'custom')   return (freq.days || []).includes(dow);
  return true;
}

function getHabitStreak(habit, skips) {
  const habitSkips = skips[habit.id] || [];
  let streak = 0;
  const d = new Date();
  while (true) {
    const ds = d.toISOString().split('T')[0];
    const done    = habit.completions?.[ds] === true;
    const skipped = habitSkips.includes(ds);
    if (done || skipped) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TrackerScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  // ── Shared habits state from context (syncs across all screens) ────────────
  const {
    habits, saveHabit, createHabit,
    frequencies, setFrequencies,
    skips, setSkips,
    categories, setCategories,
    starred, setStarred,
    loadHabits,
    deleteHabit: contextDeleteHabit,
  } = useHabits();

  // Add modal
  const [showModal, setShowModal]   = useState(false);
  const [newName, setNewName]       = useState('');
  const [newIcon, setNewIcon]       = useState('sunny');
  const [newColor, setNewColor]     = useState('#f59e0b');
  const [freqType, setFreqType]     = useState('daily');
  const [customDays, setCustomDays] = useState([1, 2, 3, 4, 5]);
  const [newCategory, setNewCategory]   = useState('all');
  const [newDateRange, setNewDateRange] = useState(null); // null | { startDate, endDate }

  // Edit modal
  const [editHabit, setEditHabit]           = useState(null);
  const [showEditModal, setShowEditModal]   = useState(false);
  const [editName, setEditName]             = useState('');
  const [editIcon, setEditIcon]             = useState('sunny');
  const [editColor, setEditColor]           = useState('#f59e0b');
  const [editFreqType, setEditFreqType]     = useState('daily');
  const [editCustomDays, setEditCustomDays] = useState([1, 2, 3, 4, 5]);
  const [editCategory, setEditCategory]     = useState('all');
  const [editDateRange, setEditDateRange]   = useState(null);

  // Date ranges
  const [dateRanges, setDateRanges] = useState({});

  // Reminders
  const [reminders,    setReminders]    = useState({});
  const [newReminder,  setNewReminder]  = useState(DEFAULT_REMINDER);
  const [editReminder, setEditReminder] = useState(DEFAULT_REMINDER);

  // Pomodoro
  const [showPomodoro, setShowPomodoro] = useState(false);
  const [focusHabit, setFocusHabit]     = useState(null);

  // Habit detail panel
  const [selectedHabit, setSelectedHabit] = useState(null);

  // Session counts per habit
  const [sessionCounts, setSessionCounts] = useState({});

  // ── To-Do features ──────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery]       = useState('');
  const [sortMode, setSortMode]             = useState('default');
  const [showSortModal, setShowSortModal]   = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');

  // Per-habit success toast
  const [successVisible, setSuccessVisible] = useState(false);
  const successScale   = useRef(new Animated.Value(0)).current;
  const successOpacity = useRef(new Animated.Value(0)).current;
  const successTimer   = useRef(null);

  const showSuccessToast = () => {
    if (successTimer.current) clearTimeout(successTimer.current);
    successScale.setValue(0);
    successOpacity.setValue(0);
    setSuccessVisible(true);
    Animated.parallel([
      Animated.spring(successScale,   { toValue: 1, friction: 5, tension: 100, useNativeDriver: true }),
      Animated.timing(successOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
    successTimer.current = setTimeout(() => {
      Animated.timing(successOpacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => {
        setSuccessVisible(false);
      });
    }, 1400);
  };

  // Celebration banner
  const bannerY     = useRef(new Animated.Value(-120)).current;
  const bannerShown = useRef(false);

  // Confetti
  const confettiRef = useRef(null);

  // Swipeable refs for auto-close
  const swipeRefs = useRef({});

  const weekDates = useMemo(() => getWeekDates(), []);

  useFocusEffect(useCallback(() => {
    loadSessionCounts();
    loadDateRanges();
    loadRemindersState();
  }, []));

  // ── Data loading ───────────────────────────────────────────────────────────

  const loadSessionCounts = async () => {
    try {
      const ids = habits.map(h => h.id);
      if (ids.length === 0) return;
      const counts = await getSessionCounts(ids);
      setSessionCounts(counts);
    } catch (e) { console.error(e); }
  };

  const loadDateRanges = async () => {
    try {
      const dr = await getDateRanges();
      setDateRanges(dr);
    } catch (e) { console.error(e); }
  };

  const loadRemindersState = async () => {
    try {
      const r = await loadHabitReminders();
      setReminders(r);
    } catch (e) { console.error(e); }
  };

  const saveFrequency = async (habitId, type, days, currentFreqs = frequencies) => {
    try {
      const updated = { ...currentFreqs, [habitId]: { type, days } };
      setFrequencies(updated);
      await AsyncStorage.setItem(FREQ_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) { console.error(e); }
  };

  const saveCategory = async (habitId, cat, currentCats = categories) => {
    try {
      const updated = { ...currentCats, [habitId]: cat };
      setCategories(updated);
      await AsyncStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) { console.error(e); }
  };

  // ── Celebration ────────────────────────────────────────────────────────────

  const showCelebration = () => {
    if (bannerShown.current) return;
    bannerShown.current = true;
    hapticSuccess();
    confettiRef.current?.start();
    Animated.sequence([
      Animated.spring(bannerY, { toValue: 0, friction: 7, tension: 80, useNativeDriver: true }),
      Animated.delay(2800),
      Animated.timing(bannerY, { toValue: -120, duration: 400, useNativeDriver: true }),
    ]).start(() => { bannerShown.current = false; });
  };

  const checkAllDone = (updatedHabits) => {
    if (!updatedHabits.length) return;
    const today = new Date().toISOString().split('T')[0];
    const allDone = updatedHabits.every(h => h.completions?.[today] === true);
    if (allDone) showCelebration();
  };

  // ── Add habit ──────────────────────────────────────────────────────────────

  const addHabit = async () => {
    if (!newName.trim()) { Alert.alert('Error', 'Please enter a discipline name'); return; }
    if (freqType === 'custom' && customDays.length === 0) {
      Alert.alert('Error', 'Please select at least one day'); return;
    }
    try {
      const data = await createHabit({ name: newName, icon: newIcon, color: newColor });
      hapticSuccess();
      await saveFrequency(data.id, freqType, freqType === 'custom' ? customDays : []);
      if (newCategory !== 'all') await saveCategory(data.id, newCategory);
      if (newDateRange) {
        await saveDateRange(data.id, newDateRange.startDate, newDateRange.endDate);
        setDateRanges(prev => ({ ...prev, [data.id]: newDateRange }));
      }
      if (newReminder.enabled) {
        try {
          await setHabitReminder(data.id, data.name, newReminder.hour, newReminder.minute);
        } catch { /* notification scheduling failed — habit is still saved */ }
        // Always update badge state so the time shows on the card
        setReminders(prev => ({ ...prev, [data.id]: { hour: newReminder.hour, minute: newReminder.minute } }));
      }
      resetAddModal();
    } catch (e) { Alert.alert('Error', 'Failed to add discipline'); }
  };

  const resetAddModal = () => {
    setNewName(''); setNewIcon('sunny'); setNewColor('#f59e0b');
    setFreqType('daily'); setCustomDays([1, 2, 3, 4, 5]);
    setNewCategory('all'); setNewDateRange(null);
    setNewReminder(DEFAULT_REMINDER);
    setShowModal(false);
  };

  // ── Edit habit ─────────────────────────────────────────────────────────────

  const openEditModal = (habit) => {
    const freq = frequencies[habit.id];
    const rem  = reminders[habit.id];
    setEditHabit(habit);
    setEditName(habit.name);
    setEditIcon(habit.icon);
    setEditColor(habit.color);
    setEditFreqType(freq?.type || 'daily');
    setEditCustomDays(freq?.days || [1, 2, 3, 4, 5]);
    setEditCategory(categories[habit.id] || 'all');
    setEditDateRange(dateRanges[habit.id] || null);
    setEditReminder(rem ? { enabled: true, hour: rem.hour, minute: rem.minute } : DEFAULT_REMINDER);
    setShowEditModal(true);
  };

  const saveEdit = async () => {
    if (!editName.trim()) { Alert.alert('Error', 'Please enter a discipline name'); return; }
    if (editFreqType === 'custom' && editCustomDays.length === 0) {
      Alert.alert('Error', 'Please select at least one day'); return;
    }
    try {
      const updates = { name: editName.trim(), icon: editIcon, color: editColor };
      await saveHabit({ ...editHabit, ...updates });
      hapticSuccess();
      await saveFrequency(editHabit.id, editFreqType,
        editFreqType === 'custom' ? editCustomDays : []);
      await saveCategory(editHabit.id, editCategory);
      if (editDateRange) {
        await saveDateRange(editHabit.id, editDateRange.startDate, editDateRange.endDate);
        setDateRanges(prev => ({ ...prev, [editHabit.id]: editDateRange }));
      } else {
        await clearDateRange(editHabit.id);
        setDateRanges(prev => { const n = { ...prev }; delete n[editHabit.id]; return n; });
      }
      try {
        if (editReminder.enabled) {
          await setHabitReminder(editHabit.id, editName.trim(), editReminder.hour, editReminder.minute);
        } else {
          await clearHabitReminder(editHabit.id);
        }
      } catch { /* notification scheduling failed — habit is still saved */ }
      // Always update badge state so the card reflects current reminder setting
      if (editReminder.enabled) {
        setReminders(prev => ({ ...prev, [editHabit.id]: { hour: editReminder.hour, minute: editReminder.minute } }));
      } else {
        setReminders(prev => { const n = { ...prev }; delete n[editHabit.id]; return n; });
      }
      setShowEditModal(false);
      setEditHabit(null);
    } catch (e) { Alert.alert('Error', 'Failed to update discipline'); }
  };

  // ── Toggle complete ────────────────────────────────────────────────────────

  const toggleHabit = async (habitId, date) => {
    if (!isHabitScheduled(habitId, date, frequencies)) return;
    const ds    = date.toISOString().split('T')[0];
    const habit = habits.find(h => h.id === habitId);
    if (!habit) return;
    const comps = { ...habit.completions };
    const completing = comps[ds] !== true;
    completing ? (comps[ds] = true) : delete comps[ds];

    if (completing) {
      hapticLight();
      const updatedSkips = { ...skips };
      if (updatedSkips[habitId]) {
        updatedSkips[habitId] = updatedSkips[habitId].filter(d => d !== ds);
        setSkips(updatedSkips);
        await AsyncStorage.setItem(SKIPS_STORAGE_KEY, JSON.stringify(updatedSkips));
      }
    }

    try {
      const updated = habits.map(h => h.id === habitId ? { ...h, completions: comps } : h);
      await saveHabit({ ...habit, completions: comps });
      if (completing) {
        showSuccessToast();
        checkAllDone(updated);
      }
    } catch (e) { console.error(e); }
  };

  // ── Skip habit ─────────────────────────────────────────────────────────────

  const skipHabit = async (habitId, date) => {
    const ds = date.toISOString().split('T')[0];
    const habit = habits.find(h => h.id === habitId);
    if (!habit) return;

    if (habit.completions?.[ds] === true) {
      Alert.alert('Already complete', 'Tap the checkmark to undo first.');
      return;
    }

    hapticWarning();
    const habitSkips = skips[habitId] || [];
    const alreadySkipped = habitSkips.includes(ds);
    const updatedHabitSkips = alreadySkipped
      ? habitSkips.filter(d => d !== ds)
      : [...habitSkips, ds];

    const updatedSkips = { ...skips, [habitId]: updatedHabitSkips };
    setSkips(updatedSkips);
    await AsyncStorage.setItem(SKIPS_STORAGE_KEY, JSON.stringify(updatedSkips));
  };

  // ── Delete habit ───────────────────────────────────────────────────────────

  const doDeleteHabit = async (habitId) => {
    await contextDeleteHabit(habitId);
    await clearHabitReminder(habitId);
    setReminders(prev => { const n = { ...prev }; delete n[habitId]; return n; });
  };

  const deleteHabit = (habitId) => {
    hapticLight();
    setConfirmDeleteId(habitId);
  };

  // ── Star / Important ───────────────────────────────────────────────────────

  const handleToggleStar = async (habitId) => {
    hapticSelect();
    const updated = starred.includes(habitId)
      ? starred.filter(id => id !== habitId)
      : [...starred, habitId];
    setStarred(updated);
    await AsyncStorage.setItem(STARRED_STORAGE_KEY, JSON.stringify(updated));
  };

  // ── Helpers ────────────────────────────────────────────────────────────────

  const toggleCustomDay     = (dow) => { hapticSelect(); setCustomDays(p => p.includes(dow) ? p.filter(d => d !== dow) : [...p, dow]); };
  const toggleEditCustomDay = (dow) => { hapticSelect(); setEditCustomDays(p => p.includes(dow) ? p.filter(d => d !== dow) : [...p, dow]); };

  const freqLabel = (habitId) => {
    const freq = frequencies[habitId];
    if (!freq || freq.type === 'daily')    return null;
    if (freq.type === 'weekdays')          return 'Weekdays';
    if (freq.type === 'weekends')          return 'Weekends';
    if (freq.type === 'custom') {
      return (freq.days || []).sort().map(d => DAY_SHORT[d]).join(' · ');
    }
    return null;
  };

  const catLabel = (habitId) => {
    const cat = categories[habitId];
    if (!cat || cat === 'all') return null;
    const found = CATEGORIES.find(c => c.key === cat);
    return found ? `${found.emoji} ${found.label}` : null;
  };

  // ── Filtered & sorted habits ───────────────────────────────────────────────

  const filteredHabits = useMemo(() => {
    let list = [...habits];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(h => h.name.toLowerCase().includes(q));
    }

    if (activeCategory !== 'all') {
      list = list.filter(h => (categories[h.id] || 'all') === activeCategory);
    }

    if (sortMode === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === 'streak') {
      list.sort((a, b) => getHabitStreak(b, skips) - getHabitStreak(a, skips));
    } else if (sortMode === 'completion') {
      const today = new Date().toISOString().split('T')[0];
      list.sort((a, b) =>
        (a.completions?.[today] ? 1 : 0) - (b.completions?.[today] ? 1 : 0)
      );
    }

    // Starred float to top
    list.sort((a, b) =>
      (starred.includes(a.id) ? 0 : 1) - (starred.includes(b.id) ? 0 : 1)
    );

    return list;
  }, [habits, searchQuery, activeCategory, categories, sortMode, starred, skips]);

  // ── Swipe action renderers ─────────────────────────────────────────────────

  const renderCompleteAction = (habit) => {
    const today = new Date();
    const ds = today.toISOString().split('T')[0];
    const alreadyDone = habit.completions?.[ds] === true;
    return (
      <TouchableOpacity
        style={[styles.swipeAction, styles.swipeComplete]}
        onPress={() => {
          toggleHabit(habit.id, today);
          swipeRefs.current[habit.id]?.close();
        }}
        activeOpacity={0.85}
      >
        <Ionicons name={alreadyDone ? 'close-circle' : 'checkmark-circle'} size={26} color="#fff" />
        <Text style={styles.swipeLabel}>{alreadyDone ? 'Undo' : 'Done'}</Text>
      </TouchableOpacity>
    );
  };

  const renderSkipAction = (habit) => {
    const today = new Date();
    const ds = today.toISOString().split('T')[0];
    const alreadySkipped = (skips[habit.id] || []).includes(ds);
    return (
      <TouchableOpacity
        style={[styles.swipeAction, styles.swipeSkip]}
        onPress={() => {
          skipHabit(habit.id, today);
          swipeRefs.current[habit.id]?.close();
        }}
        activeOpacity={0.85}
      >
        <Ionicons name={alreadySkipped ? 'refresh' : 'remove-circle'} size={26} color="#fff" />
        <Text style={styles.swipeLabel}>{alreadySkipped ? 'Unskip' : 'Skip'}</Text>
      </TouchableOpacity>
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>

      {/* Confetti */}
      <ConfettiCannon
        ref={confettiRef}
        count={180}
        origin={{ x: SCREEN_W / 2, y: -20 }}
        autoStart={false}
        fadeOut
        fallSpeed={3000}
        explosionSpeed={350}
      />

      {/* Celebration Banner */}
      <Animated.View style={[styles.banner, { paddingTop: insets.top + 10, transform: [{ translateY: bannerY }] }]}>
        <Text style={styles.bannerEmoji}>🎉</Text>
        <Text style={styles.bannerText}>All disciplines complete! Amazing work!</Text>
      </Animated.View>

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Tracker</Text>
          <Text style={styles.headerSub}>Build consistency</Text>
        </View>
        <View style={styles.headerBtns}>
          <TouchableOpacity
            style={styles.focusBtn}
            onPress={() => { hapticLight(); setFocusHabit(null); setShowPomodoro(true); }}
          >
            <Ionicons name="timer-outline" size={18} color="#10b981" />
            <Text style={styles.focusBtnText}>Focus</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addBtn} onPress={() => { hapticLight(); setShowModal(true); }}>
            <Ionicons name="add" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search + Sort row */}
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: theme.inputBg, borderColor: theme.border }]}>
          <Ionicons name="search-outline" size={16} color={theme.subtext} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Search disciplines…"
            placeholderTextColor={theme.border}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={theme.subtext} />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={[styles.sortBtn, sortMode !== 'default' && styles.sortBtnActive]}
          onPress={() => setShowSortModal(true)}
        >
          <Ionicons name="funnel-outline" size={18} color={sortMode !== 'default' ? '#10b981' : theme.subtext} />
        </TouchableOpacity>
      </View>

      {/* Category filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catScroll}
        contentContainerStyle={styles.catContent}
      >
        {CATEGORIES.map(cat => (
          <TouchableOpacity
            key={cat.key}
            style={[styles.catChip, activeCategory === cat.key && styles.catChipActive]}
            onPress={() => { hapticSelect(); setActiveCategory(cat.key); }}
          >
            <Text style={styles.catEmoji}>{cat.emoji}</Text>
            <Text style={[styles.catChipText, activeCategory === cat.key && styles.catChipTextActive]}>
              {cat.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Swipe hint */}
      {habits.length > 0 && (
        <Text style={styles.swipeHint}>← swipe to skip · swipe to complete →</Text>
      )}

      {/* Habits list */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>

        {habits.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="add-circle-outline" size={52} color={theme.isDark ? '#134e3a' : '#d1fae5'} />
            <Text style={styles.emptyText}>Tap + to add your first discipline</Text>
          </View>
        )}

        {filteredHabits.length === 0 && habits.length > 0 && (
          <View style={styles.empty}>
            <Ionicons name="search-outline" size={42} color={theme.isDark ? '#134e3a' : '#d1fae5'} />
            <Text style={styles.emptyText}>No disciplines match your filter</Text>
          </View>
        )}

        {filteredHabits.map(habit => {
          const label     = freqLabel(habit.id);
          const catTag    = catLabel(habit.id);
          const streak    = getHabitStreak(habit, skips);
          const isStarred = starred.includes(habit.id);
          return (
            <Swipeable
              key={habit.id}
              ref={ref => { swipeRefs.current[habit.id] = ref; }}
              renderLeftActions={Platform.OS !== 'web' ? () => renderCompleteAction(habit) : undefined}
              renderRightActions={Platform.OS !== 'web' ? () => renderSkipAction(habit) : undefined}
              friction={2}
              overshootLeft={false}
              overshootRight={false}
              containerStyle={styles.swipeContainer}
              enabled={Platform.OS !== 'web'}
            >
              <View style={[styles.habitCard, isStarred && styles.habitCardStarred]}>

                {/* Row 1: icon + name + star + streak + focus + edit + delete */}
                <View style={styles.cardRow1}>
                  {/* Tappable left area → open Habit Detail */}
                  <TouchableOpacity
                    style={styles.habitSelectArea}
                    onPress={() => { hapticLight(); setSelectedHabit(habit); }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.iconDot, { backgroundColor: habit.color + '22' }]}>
                      <Ionicons name={habit.icon} size={16} color={habit.color} />
                    </View>
                    <View style={styles.nameBlock}>
                      <Text style={styles.habitName}>{habit.name}</Text>
                      <View style={styles.tagRow}>
                        {label && <Text style={styles.freqBadge}>{label}</Text>}
                        {catTag && (
                          <View style={[styles.catPill, { backgroundColor: habit.color + '22' }]}>
                            <Text style={[styles.catPillText, { color: habit.color }]}>{catTag}</Text>
                          </View>
                        )}
                        {reminders[habit.id] && (
                          <View style={styles.remindBadge}>
                            <Ionicons name="notifications" size={10} color="#10b981" />
                            <Text style={styles.remindBadgeText}>
                              {String(reminders[habit.id].hour).padStart(2, '0')}:{String(reminders[habit.id].minute).padStart(2, '0')}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </TouchableOpacity>

                  {/* Star / Important */}
                  <TouchableOpacity style={styles.iconBtn} onPress={() => handleToggleStar(habit.id)}>
                    <Ionicons
                      name={isStarred ? 'star' : 'star-outline'}
                      size={15}
                      color={isStarred ? '#f59e0b' : theme.subtext}
                    />
                  </TouchableOpacity>

                  {/* Note / comment shortcut */}
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => { hapticLight(); setSelectedHabit(habit); }}
                  >
                    <Ionicons name="chatbubble-outline" size={14} color={theme.subtext} />
                  </TouchableOpacity>

                  {streak >= 2 && (
                    <View style={[styles.streakBadge, { backgroundColor: habit.color + '18' }]}>
                      <Text style={styles.streakFire}>🔥</Text>
                      <Text style={[styles.streakNum, { color: habit.color }]}>{streak}</Text>
                    </View>
                  )}

                  {/* Per-habit focus button with session count */}
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => {
                      hapticLight();
                      setFocusHabit(habit);
                      setShowPomodoro(true);
                    }}
                  >
                    <Ionicons name="timer-outline" size={14} color={habit.color} />
                    {(sessionCounts[habit.id] || 0) > 0 && (
                      <View style={[styles.sessionCountBadge, { backgroundColor: habit.color }]}>
                        <Text style={styles.sessionCountText}>{sessionCounts[habit.id]}</Text>
                      </View>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.iconBtn} onPress={() => openEditModal(habit)}>
                    <Ionicons name="pencil-outline" size={14} color={theme.subtext} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.iconBtn} onPress={() => deleteHabit(habit.id)}>
                    <Ionicons name="trash-outline" size={14} color={theme.subtext} />
                  </TouchableOpacity>
                </View>

                {/* Divider */}
                <View style={styles.cardDivider} />

                {/* Row 2: 7 day checkboxes */}
                <View style={styles.cardRow2}>
                  {weekDates.map((date, i) => {
                    const ds        = date.toISOString().split('T')[0];
                    const done      = habit.completions?.[ds] === true;
                    const skipped   = (skips[habit.id] || []).includes(ds);
                    const isToday   = date.toDateString() === new Date().toDateString();
                    const scheduled = isHabitScheduled(habit.id, date, frequencies);
                    return (
                      <View key={i} style={styles.checkCol}>
                        <Text style={[styles.checkDayLbl, isToday && { color: habit.color }]}>
                          {['Mo','Tu','We','Th','Fr','Sa','Su'][i]}
                        </Text>
                        <Text style={[styles.checkDateLbl, isToday && { color: habit.color, fontWeight: '800' }]}>
                          {date.getDate()}
                        </Text>
                        <CheckCell
                          done={done}
                          skipped={skipped}
                          scheduled={scheduled}
                          isToday={isToday}
                          color={habit.color}
                          onPress={() => toggleHabit(habit.id, date)}
                          onLongPress={() => isToday && scheduled && skipHabit(habit.id, date)}
                          styles={styles}
                        />
                      </View>
                    );
                  })}
                </View>

                {/* Skip hint */}
                <Text style={styles.skipHint}>Long-press today to skip</Text>

                {/* Challenge date range progress */}
                {(() => {
                  const dr = dateRanges[habit.id];
                  if (!dr) return null;
                  const today = new Date().toISOString().split('T')[0];
                  const startMs = new Date(dr.startDate).getTime();
                  const endMs   = new Date(dr.endDate).getTime();
                  const nowMs   = new Date(today).getTime();
                  const total   = Math.round((endMs - startMs) / 86400000) + 1;
                  const elapsed = Math.round((nowMs - startMs) / 86400000) + 1;
                  const dayNum  = Math.max(1, Math.min(elapsed, total));
                  const pct     = Math.min(100, Math.round((Math.max(0, elapsed) / total) * 100));
                  const isOver  = nowMs > endMs;
                  const notStarted = nowMs < startMs;
                  const msg = isOver         ? '🎉 Challenge complete!'
                            : pct >= 75      ? '🔥 Almost there!'
                            : pct >= 50      ? '⚡ Halfway through!'
                            : pct >= 25      ? '💪 Keep going!'
                            : notStarted     ? `📅 Starts ${dr.startDate}`
                            :                  '🌱 Just getting started!';
                  return (
                    <View style={[styles.drWrap, { borderTopColor: theme.border }]}>
                      <View style={styles.drRow}>
                        <Text style={[styles.drLabel, { color: theme.subtext }]}>
                          {notStarted ? msg : `${msg}  Day ${dayNum} of ${total}`}
                        </Text>
                        <Text style={[styles.drPct, { color: habit.color }]}>{pct}%</Text>
                      </View>
                      <View style={[styles.drBarBg, { backgroundColor: habit.color + '22' }]}>
                        <View style={[styles.drBarFill, { width: `${pct}%`, backgroundColor: isOver ? '#10b981' : habit.color }]} />
                      </View>
                      <Text style={[styles.drEnd, { color: theme.subtext }]}>
                        {isOver ? `Ended ${dr.endDate}` : `Ends ${dr.endDate}`}
                      </Text>
                    </View>
                  );
                })()}
              </View>
            </Swipeable>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── Add Habit Modal ─────────────────────────────────────────────────── */}
      <HabitFormModal
        visible={showModal}
        onClose={resetAddModal}
        onSave={addHabit}
        title="New Discipline"
        saveLabel="Create Discipline"
        name={newName}            onChangeName={setNewName}
        icon={newIcon}            onChangeIcon={(n, c) => { setNewIcon(n); setNewColor(c); }}
        freqType={freqType}       onChangeFreqType={setFreqType}
        customDays={customDays}   onToggleCustomDay={toggleCustomDay}
        category={newCategory}    onChangeCategory={setNewCategory}
        dateRange={newDateRange}  onChangeDateRange={setNewDateRange}
        reminder={newReminder}    onChangeReminder={setNewReminder}
        theme={theme}
      />

      {/* ── Edit Habit Modal ────────────────────────────────────────────────── */}
      <HabitFormModal
        visible={showEditModal}
        onClose={() => { setShowEditModal(false); setEditHabit(null); }}
        onSave={saveEdit}
        title="Edit Discipline"
        saveLabel="Save Changes"
        name={editName}              onChangeName={setEditName}
        icon={editIcon}              onChangeIcon={(n, c) => { setEditIcon(n); setEditColor(c); }}
        freqType={editFreqType}      onChangeFreqType={setEditFreqType}
        customDays={editCustomDays}  onToggleCustomDay={toggleEditCustomDay}
        category={editCategory}      onChangeCategory={setEditCategory}
        dateRange={editDateRange}    onChangeDateRange={setEditDateRange}
        reminder={editReminder}      onChangeReminder={setEditReminder}
        theme={theme}
      />

      {/* ── Pomodoro Modal ──────────────────────────────────────────────────── */}
      <PomodoroModal
        visible={showPomodoro}
        onClose={() => { setShowPomodoro(false); setFocusHabit(null); }}
        theme={theme}
        habitId={focusHabit?.id}
        habitName={focusHabit?.name}
        habitColor={focusHabit?.color}
        onSessionComplete={(hId) => {
          setSessionCounts(prev => ({ ...prev, [hId]: (prev[hId] || 0) + 1 }));
        }}
      />

      {/* ── Habit Detail Modal ──────────────────────────────────────────────── */}
      <HabitDetailModal
        visible={selectedHabit !== null}
        habit={selectedHabit}
        skips={skips}
        onClose={() => setSelectedHabit(null)}
        onStartFocus={() => {
          setFocusHabit(selectedHabit);
          setSelectedHabit(null);
          setShowPomodoro(true);
        }}
        theme={theme}
      />

      {/* ── Delete Confirmation Modal ───────────────────────────────────────── */}
      <ConfirmModal
        visible={confirmDeleteId !== null}
        title="Delete Discipline"
        message="This discipline and all its history will be permanently deleted. This cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        danger
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          doDeleteHabit(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      {/* ── Per-habit Success Toast ─────────────────────────────────────────── */}
      {successVisible && (
        <View style={styles.successOverlay} pointerEvents="none">
          <Animated.View style={[styles.successToast, { opacity: successOpacity, transform: [{ scale: successScale }] }]}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark" size={32} color="#fff" />
            </View>
            <Text style={styles.successText}>Well done!</Text>
          </Animated.View>
        </View>
      )}

      {/* ── Sort Modal ──────────────────────────────────────────────────────── */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSortModal(false)}
      >
        <TouchableOpacity
          style={styles.sortOverlay}
          activeOpacity={1}
          onPress={() => setShowSortModal(false)}
        >
          <View style={[styles.sortSheet, { backgroundColor: theme.card }]}>
            <View style={[styles.handle, { alignSelf: 'center', marginBottom: 16 }]} />
            <Text style={[styles.sortTitle, { color: theme.text }]}>Sort disciplines</Text>
            {SORT_OPTIONS.map(opt => (
              <TouchableOpacity
                key={opt.key}
                style={[styles.sortRow, { borderBottomColor: theme.border }]}
                onPress={() => { hapticSelect(); setSortMode(opt.key); setShowSortModal(false); }}
              >
                <Text style={[
                  styles.sortRowText,
                  { color: theme.text },
                  sortMode === opt.key && { color: '#10b981', fontWeight: '700' },
                ]}>
                  {opt.label}
                </Text>
                {sortMode === opt.key && <Ionicons name="checkmark" size={18} color="#10b981" />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

    </SafeAreaView>
  );
}


function CheckCell({ done, skipped, scheduled, isToday, color, onPress, onLongPress, styles }) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePress = () => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.6, duration: 70, useNativeDriver: true }),
      Animated.spring(scale,  { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  const cellStyle = [
    styles.check,
    done    && { backgroundColor: color, borderColor: color },
    skipped && { backgroundColor: 'transparent', borderColor: color, borderStyle: 'dashed' },
    isToday && !done && !skipped && scheduled && { borderColor: color },
    !scheduled && styles.checkDisabled,
    { transform: [{ scale }] },
  ];

  return (
    <TouchableOpacity
      onPress={handlePress}
      onLongPress={onLongPress}
      disabled={!scheduled}
      activeOpacity={1}
      delayLongPress={400}
    >
      <Animated.View style={cellStyle}>
        {done    && <Ionicons name="checkmark" size={13} color="#fff" />}
        {skipped && <Ionicons name="remove"    size={13} color={color} />}
        {!scheduled && !done && !skipped && <View style={styles.checkDash} />}
      </Animated.View>
    </TouchableOpacity>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getWeekDates() {
  const today  = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function makeStyles(theme) {
  const card = {
    backgroundColor: theme.card,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.2 : 0.06,
    shadowRadius: 10,
    elevation: 3,
  };

  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.bg },

    banner:      { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 99, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#10b981', paddingVertical: 14, paddingHorizontal: 20, gap: 10, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 12, elevation: 10 },
    bannerEmoji: { fontSize: 22 },
    bannerText:  { fontSize: 15, fontWeight: '700', color: '#fff', letterSpacing: 0.2 },

    header:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
    headerTitle: { fontSize: 28, fontWeight: '700', color: theme.text, letterSpacing: -0.5 },
    headerSub:   { fontSize: 13, color: theme.subtext, fontWeight: '500', marginTop: 2 },
    headerBtns:  { flexDirection: 'row', alignItems: 'center', gap: 10 },

    focusBtn:     { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: '#d1fae5', borderWidth: 1.5, borderColor: '#10b981' },
    focusBtnText: { fontSize: 13, fontWeight: '700', color: '#10b981' },
    addBtn:       { width: 44, height: 44, borderRadius: 22, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center', shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },

    // Search + sort
    searchRow:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8, gap: 8 },
    searchBox:     { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
    searchInput:   { flex: 1, fontSize: 14, fontWeight: '500', padding: 0 },
    sortBtn:       { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.mutedBg, justifyContent: 'center', alignItems: 'center' },
    sortBtnActive: { backgroundColor: '#d1fae5' },

    // Category chips
    catScroll:         { marginBottom: 4, flexShrink: 0 },
    catContent:        { paddingHorizontal: 16, gap: 8, paddingVertical: 6 },
    catChip:           { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.mutedBg },
    catChipActive:     { backgroundColor: '#d1fae5' },
    catEmoji:          { fontSize: 13 },
    catChipText:       { fontSize: 12, fontWeight: '600', color: theme.subtext },
    catChipTextActive: { color: '#059669' },

    swipeHint: { textAlign: 'center', fontSize: 10, color: theme.border, paddingBottom: 8, fontStyle: 'italic' },

    list:      { paddingHorizontal: 16, paddingTop: 4 },
    empty:     { alignItems: 'center', paddingTop: 64, gap: 14 },
    emptyText: { fontSize: 15, color: theme.subtext, fontWeight: '500' },

    swipeContainer: { marginBottom: 12, borderRadius: 18, overflow: 'hidden' },
    swipeAction:    { width: 80, justifyContent: 'center', alignItems: 'center', gap: 4 },
    swipeComplete:  { backgroundColor: '#10b981' },
    swipeSkip:      { backgroundColor: '#f59e0b' },
    swipeLabel:     { fontSize: 11, fontWeight: '700', color: '#fff' },

    habitCard:        { ...card, marginBottom: 0, paddingTop: 14, paddingBottom: 10, paddingHorizontal: 14 },
    habitCardStarred: { borderLeftWidth: 3, borderLeftColor: '#f59e0b' },

    cardRow1:        { flexDirection: 'row', alignItems: 'center' },
    habitSelectArea: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 4 },
    iconDot:         { width: 34, height: 34, borderRadius: 11, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
    nameBlock:       { flex: 1 },
    habitName:       { fontSize: 14, fontWeight: '700', color: theme.text },
    tagRow:          { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 2 },
    freqBadge:       { fontSize: 10, color: theme.subtext, fontWeight: '500' },
    catPill:         { borderRadius: 7, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 4 },
    catPillText:     { fontSize: 9, fontWeight: '800' },
    streakBadge:     { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3, marginRight: 4, gap: 2 },
    streakFire:      { fontSize: 11 },
    streakNum:       { fontSize: 11, fontWeight: '800' },
    iconBtn:         { padding: 6, position: 'relative' },
    sessionCountBadge: { position: 'absolute', top: 0, right: 0, width: 13, height: 13, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
    sessionCountText:  { fontSize: 8, fontWeight: '800', color: '#fff' },

    cardDivider: { height: 1, backgroundColor: theme.border, marginVertical: 10, opacity: 0.5 },

    cardRow2:     { flexDirection: 'row', justifyContent: 'space-between' },
    checkCol:     { flex: 1, alignItems: 'center', gap: 4 },
    checkDayLbl:  { fontSize: 9, fontWeight: '700', color: theme.subtext, textTransform: 'uppercase' },
    checkDateLbl: { fontSize: 11, fontWeight: '600', color: theme.text },
    check:        { width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: theme.border, justifyContent: 'center', alignItems: 'center' },
    checkDisabled:{ opacity: 0.22, backgroundColor: theme.mutedBg },
    checkDash:    { width: 8, height: 2, backgroundColor: theme.subtext, borderRadius: 1 },

    skipHint: { fontSize: 9, color: theme.border, textAlign: 'center', marginTop: 6, fontStyle: 'italic' },

    // Challenge date range
    drWrap:    { marginTop: 8, paddingTop: 8, borderTopWidth: 1 },
    drRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    drLabel:   { fontSize: 10, fontWeight: '600', flex: 1 },
    drPct:     { fontSize: 11, fontWeight: '800', marginLeft: 8 },
    drBarBg:   { height: 4, borderRadius: 2, overflow: 'hidden', marginBottom: 4 },
    drBarFill: { height: '100%', borderRadius: 2 },
    drEnd:     { fontSize: 9, fontStyle: 'italic' },

    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },

    // Per-habit success toast
    successOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', zIndex: 999 },
    successToast:  { alignItems: 'center', gap: 10, backgroundColor: 'white', borderRadius: 24, paddingVertical: 32, paddingHorizontal: 48, shadowColor: '#16a34a', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 24, elevation: 16 },
    successCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#16a34a', justifyContent: 'center', alignItems: 'center', shadowColor: '#16a34a', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
    successText:   { fontSize: 17, fontWeight: '700', color: '#16a34a', letterSpacing: 0.2 },

    // Sort modal
    sortOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
    sortSheet:   { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 48 },
    sortTitle:   { fontSize: 17, fontWeight: '700', marginBottom: 8 },
    sortRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1 },
    sortRowText: { fontSize: 15, fontWeight: '500' },

    // Reminder badge on habit card
    remindBadge:     { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 6, backgroundColor: '#d1fae5', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2 },
    remindBadgeText: { fontSize: 9, fontWeight: '700', color: '#059669' },

  });
}
