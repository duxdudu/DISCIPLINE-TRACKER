import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { Alert, View, Text, StyleSheet, ScrollView, Dimensions, Animated, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { useTheme } from '../context/ThemeContext';
import { useAuthGate } from '../context/AuthGate';
import { useHabits } from '../context/HabitsContext';
import { getMyDay, toggleMyDay } from '../utils/myDay';
import { hapticSelect, hapticSuccess } from '../utils/haptics';
import { loadHabitReminders, setHabitReminder } from '../utils/notifications';
import HabitFormModal, { DEFAULT_REMINDER } from '../components/HabitFormModal';
import TimeOfDayBackground from '../components/TimeOfDayBackground';
import { saveDateRange } from '../utils/dateRanges';

const WEEK_LABELS = ['Mo','Tu','We','Th','Fr','Sa','Su'];
const FREQ_STORAGE_KEY = '@habitflow_frequencies';
const CATEGORIES_STORAGE_KEY = '@habitflow_categories';

function currentWeekDates() {
  const today = new Date();
  const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    return d.toISOString().split('T')[0];
  });
}

function formatDay(dateKey, options) {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString('default', options);
}

function formatReminderTime(hour, minute) {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString('default', { hour: 'numeric', minute: '2-digit' });
}

function getHabitStreak(habit, skips, dateKey) {
  let streak = 0;
  const date = new Date(`${dateKey}T12:00:00Z`);
  const habitSkips = skips[habit.id] || [];

  while (true) {
    const key = date.toISOString().split('T')[0];
    if (habit.completions?.[key] !== true && !habitSkips.includes(key)) break;
    streak++;
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return streak;
}

function makeEntryAnims(n) {
  return Array.from({ length: n }, () => ({
    opacity:    new Animated.Value(0),
    translateY: new Animated.Value(20),
  }));
}

const SCREEN_W = Dimensions.get('window').width;
const CELL     = Math.floor((SCREEN_W - 40 - 24) / 15); // 15 cols visible

// ── Level system ──────────────────────────────────────────────────────────────
function getLevel(xp) {
  const levels = [
    { level: 1, name: 'Beginner',   min: 0,   max: 14,  color: '#94a3b8', icon: 'leaf-outline'       },
    { level: 2, name: 'Builder',    min: 15,  max: 39,  color: '#60a5fa', icon: 'hammer-outline'     },
    { level: 3, name: 'Consistent', min: 40,  max: 79,  color: '#34d399', icon: 'trending-up-outline' },
    { level: 4, name: 'Dedicated',  min: 80,  max: 149, color: '#10b981', icon: 'star-outline'       },
    { level: 5, name: 'Champion',   min: 150, max: 299, color: '#f59e0b', icon: 'trophy-outline'     },
    { level: 6, name: 'Legend',     min: 300, max: null, color: '#8b5cf6', icon: 'diamond-outline'   },
  ];
  return levels.find(l => xp >= l.min && (l.max === null || xp <= l.max)) || levels[5];
}

// Build last N weeks of heatmap data
function buildHeatmap(habits, weeks = 13) {
  const days   = weeks * 7;
  const today  = new Date();
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const ds    = d.toISOString().split('T')[0];
    const done  = habits.filter(h => h.completions?.[ds]).length;
    const total = habits.length;
    result.push({ date: ds, done, total, pct: total > 0 ? done / total : 0 });
  }
  return result;
}

function heatColor(pct, isDark) {
  if (pct === 0) return isDark ? '#4b5563' : '#e5e7eb';
  if (pct < 0.34) return isDark ? '#6ee7b7' : '#86efac';
  if (pct < 0.67) return '#22c55e';
  if (pct < 1)    return '#16a34a';
  return '#15803d';
}

// ── Level Card ────────────────────────────────────────────────────────────────
function LevelCard({ xp, theme, styles }) {
  const lvl     = getLevel(xp);
  const nextLvl = getLevel(lvl.level < 6 ? lvl.max + 1 : xp);
  const progress = lvl.max !== null
    ? Math.min((xp - lvl.min) / (lvl.max - lvl.min + 1), 1)
    : 1;

  return (
    <View style={styles.levelCard}>
      <View style={styles.levelLeft}>
        <View style={[styles.levelBadge, { backgroundColor: lvl.color + '22', borderColor: lvl.color }]}>
          <Ionicons name={lvl.icon} size={22} color={lvl.color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.levelTitle}>Level {lvl.level} · {lvl.name}</Text>
          <Text style={styles.levelSub}>
            {lvl.max !== null
              ? `${xp} XP · ${lvl.max - xp + 1} to next level`
              : `${xp} XP · Max level reached! 🏆`}
          </Text>
          <View style={styles.levelBarBg}>
            <View style={[styles.levelBarFill, { width: `${progress * 100}%`, backgroundColor: lvl.color }]} />
          </View>
        </View>
      </View>
    </View>
  );
}

// ── Activity Heatmap ──────────────────────────────────────────────────────────
function ActivityHeatmap({ habits, theme, styles }) {
  const { isDark } = theme;
  const cells  = buildHeatmap(habits, 13);
  // Group into weeks (columns)
  const weeks  = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const monthLabels = [];
  weeks.forEach((week, wi) => {
    const first = week[0]?.date;
    if (first) {
      const d = new Date(first);
      if (d.getDate() <= 7) {
        monthLabels[wi] = d.toLocaleString('default', { month: 'short' });
      }
    }
  });

  return (
    <View style={styles.heatCard}>
      <View style={styles.heatHeader}>
        <Text style={styles.heatTitle}>Activity Heatmap</Text>
        <Text style={styles.heatSub}>Last 13 weeks</Text>
      </View>

      {/* Month labels */}
      <View style={styles.heatMonthRow}>
        {weeks.map((_, wi) => (
          <View key={wi} style={{ width: CELL + 3, alignItems: 'center' }}>
            {monthLabels[wi] ? (
              <Text style={styles.heatMonthLabel}>{monthLabels[wi]}</Text>
            ) : null}
          </View>
        ))}
      </View>

      {/* Grid */}
      <View style={styles.heatGrid}>
        {/* Day-of-week labels */}
        <View style={styles.heatDayCol}>
          {['M','W','F'].map((d, i) => (
            <Text key={i} style={[styles.heatDayLabel, { marginTop: i === 0 ? 0 : CELL * 2 + 6 }]}>{d}</Text>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {weeks.map((week, wi) => (
              <View key={wi} style={{ flexDirection: 'column', gap: 3 }}>
                {week.map((day, di) => (
                  <View
                    key={di}
                    style={[
                      styles.heatCell,
                      { width: CELL, height: CELL, backgroundColor: heatColor(day.pct, isDark) }
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>

      {/* Legend */}
      <View style={styles.heatLegend}>
        <Text style={styles.heatLegendLabel}>Less</Text>
        {[0, 0.2, 0.5, 0.75, 1].map((p, i) => (
          <View key={i} style={[styles.heatLegendCell, { backgroundColor: heatColor(p, isDark) }]} />
        ))}
        <Text style={styles.heatLegendLabel}>More</Text>
      </View>
    </View>
  );
}

// ── Streak Leaders Board ──────────────────────────────────────────────────────

function StreakBoard({ habits, skips, theme, styles }) {
  const habitStreaks = habits.map(h => {
    const habitSkips = skips[h.id] || [];
    let streak = 0;
    const d = new Date();
    while (true) {
      const ds = d.toISOString().split('T')[0];
      if (h.completions?.[ds] === true || habitSkips.includes(ds)) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else break;
    }
    return { ...h, streak };
  }).sort((a, b) => b.streak - a.streak).slice(0, 4);

  if (!habits.length) return null;

  const medals = ['🥇', '🥈', '🥉', '4️⃣'];
  const hasStreaks = habitStreaks.some(h => h.streak > 0);

  return (
    <View style={styles.streakBoardCard}>
      <View style={styles.streakBoardHeader}>
        <View>
          <Text style={styles.streakBoardTitle}>Streak Leaders 🏆</Text>
          <Text style={styles.streakBoardSub}>Your top-performing disciplines</Text>
        </View>
        <Ionicons name="flame" size={22} color="#f59e0b" />
      </View>

      {!hasStreaks ? (
        <Text style={[styles.streakBoardEmpty, { color: theme.subtext }]}>
          Complete habits daily to build streaks!
        </Text>
      ) : (
        habitStreaks.map((h, i) => (
          <View key={h.id} style={[styles.streakBoardRow, { borderTopColor: theme.border }]}>
            <Text style={styles.streakBoardMedal}>{medals[i]}</Text>
            <View style={[styles.streakBoardDot, { backgroundColor: h.color + '22' }]}>
              <Ionicons name={h.icon} size={14} color={h.color} />
            </View>
            <Text style={[styles.streakBoardName, { color: theme.text }]} numberOfLines={1}>
              {h.name}
            </Text>
            {h.streak > 0 ? (
              <View style={[styles.streakBoardBadge, { backgroundColor: h.color + '18' }]}>
                <Text style={styles.streakFire}>🔥</Text>
                <Text style={[styles.streakBoardCount, { color: h.color }]}>{h.streak}</Text>
              </View>
            ) : (
              <Text style={[styles.streakBoardZero, { color: theme.subtext }]}>0 days</Text>
            )}
          </View>
        ))
      )}
    </View>
  );
}

// ── Guest Banner ──────────────────────────────────────────────────────────────

function GuestBanner({ onSignIn, styles, theme }) {
  return (
    <View style={styles.guestBanner}>
      <View style={styles.guestBannerLeft}>
        <View style={styles.guestIconWrap}>
          <Ionicons name="person-circle-outline" size={32} color="#6366f1" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.guestBannerTitle}>You're in guest mode</Text>
          <Text style={[styles.guestBannerSub, { color: theme.subtext }]}>
            Sign in to save your habits across devices
          </Text>
        </View>
      </View>
      <TouchableOpacity style={styles.guestSignInBtn} onPress={onSignIn} activeOpacity={0.85}>
        <Text style={styles.guestSignInText}>Sign In</Text>
        <Ionicons name="arrow-forward" size={14} color="white" />
      </TouchableOpacity>
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function DashboardScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { openAuth } = useAuthGate();
  const {
    habits, skips, createHabit,
    frequencies, setFrequencies,
    categories, setCategories,
  } = useHabits();

  const [todayStr, setTodayStr]           = useState('');
  const [userName, setUserName]           = useState('');
  const [isGuestMode, setIsGuestMode]     = useState(false);
  const [selectedDate, setSelectedDate]   = useState(() => new Date().toISOString().split('T')[0]);
  const [showAddModal, setShowAddModal]   = useState(false);
  const [newName, setNewName]             = useState('');
  const [newIcon, setNewIcon]             = useState('sunny');
  const [newColor, setNewColor]           = useState('#f59e0b');
  const [freqType, setFreqType]           = useState('daily');
  const [customDays, setCustomDays]       = useState([1, 2, 3, 4, 5]);
  const [newCategory, setNewCategory]     = useState('all');
  const [newDateRange, setNewDateRange]   = useState(null);
  const [newReminder, setNewReminder]     = useState(DEFAULT_REMINDER);

  // My Day
  const [myDay, setMyDay] = useState([]);

  // Dashboard sections
  const anims = useRef(makeEntryAnims(10)).current;

  const [reminders, setReminders] = useState({});

  const resetAddModal = () => {
    setNewName('');
    setNewIcon('sunny');
    setNewColor('#f59e0b');
    setFreqType('daily');
    setCustomDays([1, 2, 3, 4, 5]);
    setNewCategory('all');
    setNewDateRange(null);
    setNewReminder(DEFAULT_REMINDER);
    setShowAddModal(false);
  };

  const toggleCustomDay = day => {
    setCustomDays(days => days.includes(day)
      ? days.filter(value => value !== day)
      : [...days, day]);
  };

  const addHabit = async () => {
    if (!newName.trim()) {
      Alert.alert('Error', 'Please enter a discipline name');
      return;
    }
    if (freqType === 'custom' && customDays.length === 0) {
      Alert.alert('Error', 'Please select at least one day');
      return;
    }

    try {
      const data = await createHabit({ name: newName, icon: newIcon, color: newColor });

      hapticSuccess();
      const updatedFrequencies = {
        ...frequencies,
        [data.id]: { type: freqType, days: freqType === 'custom' ? customDays : [] },
      };
      setFrequencies(updatedFrequencies);
      await AsyncStorage.setItem(FREQ_STORAGE_KEY, JSON.stringify(updatedFrequencies));

      if (newCategory !== 'all') {
        const updatedCategories = { ...categories, [data.id]: newCategory };
        setCategories(updatedCategories);
        await AsyncStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(updatedCategories));
      }
      if (newDateRange) {
        await saveDateRange(data.id, newDateRange.startDate, newDateRange.endDate);
      }
      if (newReminder.enabled) {
        try {
          await setHabitReminder(data.id, data.name, newReminder.hour, newReminder.minute);
        } catch { /* Notification scheduling failed; the habit is still saved. */ }
        setReminders(current => ({
          ...current,
          [data.id]: { hour: newReminder.hour, minute: newReminder.minute },
        }));
      }
      resetAddModal();
    } catch (error) {
      console.error('[Dashboard] add habit error:', error);
      Alert.alert('Error', 'Failed to add discipline');
    }
  };

  const runAnimation = () => {
    anims.forEach(a => { a.opacity.setValue(0); a.translateY.setValue(20); });
    Animated.stagger(80,
      anims.map(a =>
        Animated.parallel([
          Animated.timing(a.opacity,    { toValue: 1, duration: 350, useNativeDriver: true }),
          Animated.spring(a.translateY, { toValue: 0, friction: 9, tension: 65, useNativeDriver: true }),
        ])
      )
    ).start();
  };

  useFocusEffect(useCallback(() => {
    runAnimation();
    loadUserInfo();
    loadMyDay();
    loadHabitReminders().then(setReminders).catch(() => {});
  }, []));

  const loadMyDay = async () => {
    const ids = await getMyDay();
    setMyDay(ids);
  };

  const loadUserInfo = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      setIsGuestMode(!user);
      if (user?.email) {
        const local = user.user_metadata?.full_name ||
          user.email.split('@')[0].split(/[._]/)[0];
        setUserName(local.charAt(0).toUpperCase() + local.slice(1));
      }
    } catch (e) { console.error(e); }
    const today = new Date().toISOString().split('T')[0];
    setTodayStr(today);
    setSelectedDate(today);
  };

  const handleRemoveFromMyDay = async (habitId) => {
    hapticSelect();
    const updated = await toggleMyDay(habitId);
    setMyDay(updated);
  };

  const anim = (i) => ({
    opacity:   anims[i].opacity,
    transform: [{ translateY: anims[i].translateY }],
  });

  const totalToday = habits.length;
  const selectedDone = habits.filter(h => h.completions?.[selectedDate]).length;
  const weekDates = currentWeekDates();
  const dateTitle = formatDay(selectedDate, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const nextReminder = habits
    .filter(habit => reminders[habit.id])
    .map(habit => ({
      habit,
      ...reminders[habit.id],
      minutesUntil: minsUntil(
        reminders[habit.id].hour,
        reminders[habit.id].minute,
      ),
    }))
    .sort((a, b) => a.minutesUntil - b.minutesUntil)[0];

  // Best streak across all habits
  const bestStreak = habits.reduce((best, h) => {
    let streak = 0;
    const d = new Date();
    while (true) {
      const ds = d.toISOString().split('T')[0];
      if (h.completions?.[ds] === true || (skips[h.id] || []).includes(ds)) {
        streak++; d.setDate(d.getDate() - 1);
      } else break;
    }
    return Math.max(best, streak);
  }, 0);

  // Total completions this month
  const monthStart = new Date(); monthStart.setDate(1);
  const monthTotal = habits.reduce((sum, h) => {
    return sum + Object.keys(h.completions || {}).filter(d => d >= monthStart.toISOString().split('T')[0] && h.completions[d]).length;
  }, 0);

  // Total all-time XP (1 point per completion)
  const totalXp = habits.reduce((sum, h) =>
    sum + Object.values(h.completions || {}).filter(Boolean).length, 0);

  // My Day derived data
  const myDayHabits = habits.filter(h => myDay.includes(h.id));
  const myDayDone   = myDayHabits.filter(h => h.completions?.[todayStr]).length;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <TimeOfDayBackground theme={theme} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* Guest mode banner */}
        {isGuestMode && (
          <GuestBanner onSignIn={openAuth} styles={styles} theme={theme} />
        )}

        {/* Header */}
        <Animated.View style={anim(0)}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.headerTitle}>
                Good {getGreeting()}{userName ? `, ${userName}` : ''}
              </Text>
              <Text style={styles.headerDate}>{dateTitle}</Text>
            </View>
            <TouchableOpacity
              style={styles.profileAvatar}
              onPress={() => navigation.navigate('Profile')}
              accessibilityRole="button"
              accessibilityLabel="Open profile"
            >
              <Text style={styles.profileAvatarText}>
                {(userName || 'H').charAt(0).toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Select a day */}
        <Animated.View style={anim(1)}>
          <View style={styles.weekSelector}>
            {weekDates.map(dateKey => {
              const isSelected = selectedDate === dateKey;
              const isToday = todayStr === dateKey;
              return (
                <TouchableOpacity
                  key={dateKey}
                  style={styles.weekDay}
                  onPress={() => setSelectedDate(dateKey)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={formatDay(dateKey, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                  })}
                >
                  <Text style={[styles.weekDayLabel, isSelected && styles.weekDayLabelSelected]}>
                    {formatDay(dateKey, { weekday: 'short' }).slice(0, 2)}
                  </Text>
                  <View style={[styles.weekDayCircle, isSelected && styles.weekDayCircleSelected]}>
                    <Text style={[styles.weekDayNumber, isSelected && styles.weekDayNumberSelected]}>
                      {formatDay(dateKey, { day: 'numeric' })}
                    </Text>
                  </View>
                  {isToday && <View style={styles.weekTodayDot} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>

       {/* Quick stats */}
        <Animated.View style={anim(5)}>
          <View style={styles.statsRow}>
            <View style={[styles.statCard, { borderTopColor: '#10b981' }]}>
              <Text style={styles.statValue}>{totalToday}</Text>
              <Text style={styles.statLabel}>Total Disciplines</Text>
              <Ionicons name="list-outline" size={16} color="#10b981" style={styles.statIcon} />
            </View>
            <View style={[styles.statCard, { borderTopColor: '#f59e0b' }]}>
              <Text style={[styles.statValue, { color: '#f59e0b' }]}>{bestStreak}</Text>
              <Text style={styles.statLabel}>Best Streak 🔥</Text>
              <Ionicons name="flame-outline" size={16} color="#f59e0b" style={styles.statIcon} />
            </View>
            <View style={[styles.statCard, { borderTopColor: '#6366f1' }]}>
              <Text style={[styles.statValue, { color: '#6366f1' }]}>{monthTotal}</Text>
              <Text style={styles.statLabel}>This Month</Text>
              <Ionicons name="checkmark-done-outline" size={16} color="#6366f1" style={styles.statIcon} />
            </View>
          </View>

          <TouchableOpacity
            style={styles.statsLink}
            onPress={() => navigation.navigate('Stats')}
            activeOpacity={0.8}
          >
            <Ionicons name="stats-chart-outline" size={17} color={theme.primary} />
            <Text style={styles.statsLinkText}>View your progress</Text>
            <Ionicons name="arrow-forward" size={16} color={theme.primary} />
          </TouchableOpacity>
        </Animated.View>
        
        {/* Reminder prompt */}
        <Animated.View style={anim(2)}>
          <TouchableOpacity
            style={styles.reminderPrompt}
            onPress={() => navigation.navigate('Tracker')}
            activeOpacity={0.88}
          >
            <View style={styles.reminderCopy}>
              <View style={styles.reminderEyebrow}>
                <Ionicons name="notifications-outline" size={14} color={theme.isDark ? '#fed7aa' : '#9a3412'} />
                <Text style={styles.reminderEyebrowText}>
                  {nextReminder ? 'KEEP YOUR ROUTINE GOING' : 'A LITTLE NUDGE HELPS'}
                </Text>
              </View>
              <Text style={styles.reminderTitle}>
                {nextReminder ? 'Your next reminder' : 'Set a reminder'}
              </Text>
              <Text style={styles.reminderDescription}>
                {nextReminder
                  ? `${nextReminder.habit.name} is coming up`
                  : 'Never miss your routine. Set a time for any discipline.'}
              </Text>
              <View style={styles.reminderAction}>
                <Text style={styles.reminderActionText}>
                  {nextReminder ? 'Manage disciplines' : 'Set now'}
                </Text>
                <Ionicons name="arrow-forward" size={14} color="#fff" />
              </View>
            </View>
            <View style={styles.reminderArt}>
              {nextReminder ? (
                <>
                  <Text style={styles.reminderTime}>
                    {formatReminderTime(nextReminder.hour, nextReminder.minute)}
                  </Text>
                  <Text style={styles.reminderTimeCaption}>NEXT UP</Text>
                </>
              ) : (
                <Ionicons name="alarm-outline" size={56} color={theme.isDark ? '#fdba74' : '#c2410c'} />
              )}
            </View>
          </TouchableOpacity>
        </Animated.View>

        {/* Daily routine */}
        <Animated.View style={anim(3)}>
          <View style={styles.routineHeader}>
            <View>
              <Text style={styles.routineTitle}>Daily routine</Text>
              <Text style={styles.routineSubtitle}>{dateTitle}</Text>
            </View>
            <View style={styles.routineHeaderRight}>
              <Text style={styles.routineCount}>{selectedDone}/{totalToday}</Text>
              <TouchableOpacity onPress={() => navigation.navigate('Tracker')} activeOpacity={0.7}>
                <Text style={styles.seeAllText}>See all</Text>
              </TouchableOpacity>
            </View>
          </View>

          {habits.length === 0 ? (
            <View style={styles.routineEmpty}>
              <Ionicons name="leaf-outline" size={30} color={theme.primary} />
              <Text style={styles.routineEmptyTitle}>Start your daily routine</Text>
              <Text style={styles.routineEmptyText}>
                {isGuestMode
                  ? 'Sign in to save your disciplines and build a routine.'
                  : 'Add your first discipline and start building a routine.'}
              </Text>
              <TouchableOpacity
                style={styles.routineEmptyButton}
                onPress={isGuestMode ? openAuth : () => navigation.navigate('Tracker')}
                activeOpacity={0.85}
              >
                <Text style={styles.routineEmptyButtonText}>
                  {isGuestMode ? 'Sign in' : 'Add your first discipline'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.routineList}>
              {habits.map(habit => {
                const done = habit.completions?.[selectedDate] === true;
                const streak = getHabitStreak(habit, skips, selectedDate);
                const reminder = reminders[habit.id];
                return (
                  <TouchableOpacity
                    key={habit.id}
                    style={styles.routineItem}
                    onPress={() => navigation.navigate('Tracker')}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel={`${habit.name}, ${done ? 'completed' : 'not completed'}. Open tracker.`}
                  >
                    <View style={[styles.routineCheck, done && { backgroundColor: habit.color, borderColor: habit.color }]}>
                      {done && <Ionicons name="checkmark" size={13} color="#fff" />}
                    </View>
                    <View style={[styles.routineIcon, { backgroundColor: habit.color + '22' }]}>
                      <Ionicons name={habit.icon} size={19} color={habit.color} />
                    </View>
                    <View style={styles.routineInfo}>
                      <Text style={[styles.routineHabitName, done && styles.routineHabitDone]} numberOfLines={1}>
                        {habit.name}
                      </Text>
                      <Text style={styles.routineStreak}>
                        Streak {streak} {streak === 1 ? 'day' : 'days'}
                      </Text>
                    </View>
                    <View style={styles.routineTime}>
                      <Ionicons name="time-outline" size={14} color={theme.subtext} />
                      <Text style={styles.routineTimeText}>
                        {reminder
                          ? formatReminderTime(reminder.hour, reminder.minute)
                          : 'Anytime'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Animated.View>

        {/* My Day card */}
        {/* <Animated.View style={anim(4)}>
          <View style={styles.myDayCard}>
            <View style={styles.myDayHeader}>
              <Text style={styles.myDayEmoji}>
                {myDayDone === myDayHabits.length && myDayHabits.length > 0 ? '☀️' : '⛅'}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.myDayTitle}>My Day</Text>
                <Text style={styles.myDaySub}>
                  {myDayHabits.length === 0
                    ? 'Pin disciplines from their detail panel'
                    : `${myDayDone} of ${myDayHabits.length} done`}
                </Text>
              </View>
            </View>

            {myDayHabits.length === 0 ? (
              <Text style={styles.myDayHint}>
                Open any habit in Tracker → detail view → "Add to My Day"
              </Text>
            ) : (
              myDayHabits.map(habit => {
                const done = !!habit.completions?.[todayStr];
                return (
                  <View key={habit.id} style={styles.myDayRow}>
                    <View style={[styles.myDayDot, { backgroundColor: habit.color + '22' }]}>
                      <Ionicons name={habit.icon} size={14} color={habit.color} />
                    </View>
                    <Text style={[
                      styles.myDayName,
                      done && { textDecorationLine: 'line-through', color: theme.subtext },
                    ]} numberOfLines={1}>
                      {habit.name}
                    </Text>
                    {done
                      ? <Ionicons name="checkmark-circle" size={18} color={habit.color} />
                      : <View style={[styles.myDayCheck, { borderColor: theme.border }]} />
                    }
                    <TouchableOpacity onPress={() => handleRemoveFromMyDay(habit.id)} style={styles.myDayRemoveBtn}>
                      <Ionicons name="close" size={13} color={theme.subtext} />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}

            {myDayDone === myDayHabits.length && myDayHabits.length > 0 && (
              <View style={styles.myDayAllDone}>
                <Text style={styles.myDayAllDoneText}>My Day complete! Great job! 🎉</Text>
              </View>
            )}
          </View>
        </Animated.View> */}

        

        {/* Streak Leaders board */}
        <Animated.View style={anim(6)}>
          <StreakBoard
            habits={habits}
            skips={skips}
            theme={theme}
            styles={styles}
          />
        </Animated.View>

        {/* Level / XP Card */}
        <Animated.View style={anim(7)}>
          <LevelCard xp={totalXp} theme={theme} styles={styles} />
        </Animated.View>

        {/* Activity Heatmap */}
        <Animated.View style={anim(8)}>
          <ActivityHeatmap habits={habits} theme={theme} styles={styles} />
        </Animated.View>

        {/* Upcoming Reminders */}
        <Animated.View style={anim(9)}>
          <UpcomingReminders habits={habits} reminders={reminders} theme={theme} styles={styles} />
        </Animated.View>

        <View style={{ height: 20 }} />
      </ScrollView>
      <TouchableOpacity
        style={styles.floatingAdd}
        onPress={() => {
          hapticSelect();
          setShowAddModal(true);
        }}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel="Add a discipline"
      >
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>
      <HabitFormModal
        visible={showAddModal}
        onClose={resetAddModal}
        onSave={addHabit}
        title="New Discipline"
        saveLabel="Create Discipline"
        name={newName}
        onChangeName={setNewName}
        icon={newIcon}
        onChangeIcon={(name, color) => {
          setNewIcon(name);
          setNewColor(color);
        }}
        freqType={freqType}
        onChangeFreqType={setFreqType}
        customDays={customDays}
        onToggleCustomDay={toggleCustomDay}
        category={newCategory}
        onChangeCategory={setNewCategory}
        dateRange={newDateRange}
        onChangeDateRange={setNewDateRange}
        reminder={newReminder}
        onChangeReminder={setNewReminder}
        theme={theme}
      />
    </SafeAreaView>
  );
}

// ── Upcoming Reminders Card ───────────────────────────────────────────────────

function minsUntil(hour, minute) {
  const now    = new Date();
  const target = new Date();
  target.setHours(hour, minute, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return Math.round((target - now) / 60000);
}

function fmtCountdown(mins) {
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `in ${h}h ${m}m` : `in ${h}h`;
}

function UpcomingReminders({ habits, reminders, theme, styles }) {
  // Re-render every 60 s so countdowns stay live
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  const withReminder = habits
    .filter(h => reminders[h.id])
    .map(h => {
      const r = reminders[h.id];
      const mins = minsUntil(r.hour, r.minute);
      const timeStr = `${String(r.hour).padStart(2,'0')}:${String(r.minute).padStart(2,'0')}`;
      return { ...h, hour: r.hour, minute: r.minute, mins, timeStr };
    })
    .sort((a, b) => a.mins - b.mins);

  if (withReminder.length === 0) return null;

  const next = withReminder[0];

  return (
    <View style={styles.remCardOuter}>
      <View style={styles.remCardHeader}>
        <View style={styles.remCardHeaderLeft}>
          <Ionicons name="notifications" size={18} color="#10b981" />
          <View>
            <Text style={styles.remCardTitle}>Reminders Today</Text>
            <Text style={styles.remCardSub}>{withReminder.length} discipline{withReminder.length > 1 ? 's' : ''} scheduled</Text>
          </View>
        </View>
        <View style={styles.remNextBadge}>
          <Text style={styles.remNextLabel}>Next</Text>
          <Text style={styles.remNextTime}>{next.timeStr}</Text>
          <Text style={styles.remNextCountdown}>{fmtCountdown(next.mins)}</Text>
        </View>
      </View>

      {withReminder.map(h => (
        <View key={h.id} style={[styles.remRow, { borderTopColor: theme.border }]}>
          <View style={[styles.remDot, { backgroundColor: h.color + '22' }]}>
            <Ionicons name={h.icon} size={13} color={h.color} />
          </View>
          <Text style={styles.remName} numberOfLines={1}>{h.name}</Text>
          <View style={styles.remTimeWrap}>
            <Text style={styles.remTime}>{h.timeStr}</Text>
            <Text style={[styles.remCountdown, h.mins < 60 && { color: '#10b981', fontWeight: '700' }]}>
              {fmtCountdown(h.mins)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

function makeStyles(theme) {
  const card = {
    backgroundColor: theme.card,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.2 : 0.06,
    shadowRadius: 12,
    elevation: 3,
  };

  return StyleSheet.create({
    safe:   { flex: 1, backgroundColor: theme.bg },
    scroll: { paddingHorizontal: 20, paddingBottom: 96 },

    header:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 18, paddingBottom: 14 },
    headerCopy:      { flex: 1, paddingRight: 12 },
    headerTitle:     { fontSize: 22, lineHeight: 28, fontWeight: '800', color: theme.text, letterSpacing: -0.5 },
    headerDate:      { fontSize: 12, color: theme.subtext, fontWeight: '500', marginTop: 3 },
    profileAvatar:   { width: 46, height: 46, borderRadius: 23, backgroundColor: theme.isDark ? '#134e3a' : '#d1fae5', justifyContent: 'center', alignItems: 'center' },
    profileAvatarText: { fontSize: 19, fontWeight: '800', color: theme.isDark ? '#6ee7b7' : '#047857' },

    // Week selector
    weekSelector:         { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
    weekDay:              { flex: 1, alignItems: 'center', gap: 6 },
    weekDayLabel:         { fontSize: 11, fontWeight: '600', color: theme.subtext },
    weekDayLabelSelected:{ color: theme.text, fontWeight: '800' },
    weekDayCircle:        { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    weekDayCircleSelected:{ backgroundColor: theme.text, borderColor: theme.text },
    weekDayNumber:        { fontSize: 14, fontWeight: '700', color: theme.text },
    weekDayNumberSelected:{ color: theme.isDark ? theme.bg : '#fff' },
    weekTodayDot:         { position: 'absolute', bottom: -5, width: 4, height: 4, borderRadius: 2, backgroundColor: theme.primary },

    // Reminder prompt
    reminderPrompt:       { flexDirection: 'row', alignItems: 'center', minHeight: 144, backgroundColor: theme.isDark ? '#452a20' : '#ffdfc5', borderRadius: 22, padding: 18, marginBottom: 24, overflow: 'hidden' },
    reminderCopy:         { flex: 1, paddingRight: 8 },
    reminderEyebrow:      { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 7 },
    reminderEyebrowText:  { fontSize: 9, letterSpacing: 0.8, fontWeight: '800', color: theme.isDark ? '#fed7aa' : '#9a3412' },
    reminderTitle:        { fontSize: 18, fontWeight: '800', color: theme.isDark ? '#fff7ed' : '#431407', marginBottom: 4 },
    reminderDescription:  { fontSize: 12, lineHeight: 17, color: theme.isDark ? '#fed7aa' : '#7c2d12', marginBottom: 12 },
    reminderAction:       { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, backgroundColor: theme.isDark ? '#9a3412' : '#7c2d12', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 13 },
    reminderActionText:   { fontSize: 11, fontWeight: '700', color: '#fff' },
    reminderArt:          { width: 92, minHeight: 86, justifyContent: 'center', alignItems: 'center' },
    reminderTime:         { fontSize: 20, fontWeight: '800', color: theme.isDark ? '#ffedd5' : '#9a3412', textAlign: 'center' },
    reminderTimeCaption:  { fontSize: 9, fontWeight: '800', letterSpacing: 1, color: theme.isDark ? '#fed7aa' : '#c2410c', marginTop: 5 },

    // Daily routine
    routineHeader:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    routineTitle:          { fontSize: 18, fontWeight: '800', color: theme.text },
    routineSubtitle:       { fontSize: 11, color: theme.subtext, marginTop: 3 },
    routineHeaderRight:    { flexDirection: 'row', alignItems: 'center', gap: 12 },
    routineCount:          { fontSize: 12, fontWeight: '700', color: theme.subtext },
    seeAllText:            { fontSize: 12, fontWeight: '700', color: theme.primary },
    routineList:           { gap: 9 },
    routineItem:           { ...card, minHeight: 70, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 10, gap: 10 },
    routineCheck:          { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, borderColor: theme.border, justifyContent: 'center', alignItems: 'center' },
    routineIcon:           { width: 40, height: 40, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
    routineInfo:           { flex: 1, minWidth: 0 },
    routineHabitName:      { fontSize: 13, fontWeight: '700', color: theme.text },
    routineHabitDone:     { color: theme.subtext, textDecorationLine: 'line-through' },
    routineStreak:         { fontSize: 10, color: theme.subtext, marginTop: 4 },
    routineTime:           { minWidth: 52, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: theme.border, paddingLeft: 9, gap: 3 },
    routineTimeText:       { fontSize: 10, color: theme.subtext, fontWeight: '600' },
    routineEmpty:          { ...card, alignItems: 'center', backgroundColor: theme.card, borderRadius: 18, padding: 22 },
    routineEmptyTitle:     { fontSize: 15, fontWeight: '700', color: theme.text, marginTop: 8 },
    routineEmptyText:      { fontSize: 12, lineHeight: 18, color: theme.subtext, textAlign: 'center', marginTop: 5 },
    routineEmptyButton:    { marginTop: 14, borderRadius: 20, backgroundColor: theme.primary, paddingVertical: 9, paddingHorizontal: 16 },
    routineEmptyButtonText:{ fontSize: 12, color: '#fff', fontWeight: '700' },
    floatingAdd:           { position: 'absolute', right: 20, bottom: 18, width: 56, height: 56, borderRadius: 28, backgroundColor: theme.primary, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.22, shadowRadius: 8, elevation: 7 },

    // Quick Stats Row
    statsRow:    { flexDirection: 'row', gap: 10, marginBottom: 12 },
    statCard:    { flex: 1, ...card, padding: 14, alignItems: 'center', borderTopWidth: 3, borderTopColor: '#10b981' },
    statValue:   { fontSize: 24, fontWeight: '900', color: '#10b981', letterSpacing: -0.5 },
    statLabel:   { fontSize: 10, fontWeight: '600', color: theme.subtext, marginTop: 2, textAlign: 'center' },
    statIcon:    { marginTop: 6 },

    statsLink:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.card, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 13, marginBottom: 18 },
    statsLinkText: { flex: 1, marginLeft: 9, fontSize: 13, fontWeight: '700', color: theme.text },

    // My Day card
    myDayCard:       { ...card, padding: 20, marginBottom: 16 },
    myDayHeader:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
    myDayEmoji:      { fontSize: 26 },
    myDayTitle:      { fontSize: 17, fontWeight: '700', color: theme.text },
    myDaySub:        { fontSize: 12, color: theme.subtext, fontWeight: '500', marginTop: 2 },
    myDayHint:       { fontSize: 12, color: theme.subtext, textAlign: 'center', lineHeight: 18, fontStyle: 'italic', paddingVertical: 8 },
    myDayRow:        { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.border, gap: 10 },
    myDayDot:        { width: 28, height: 28, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
    myDayName:       { flex: 1, fontSize: 14, fontWeight: '600', color: theme.text },
    myDayCheck:      { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5 },
    myDayRemoveBtn:  { padding: 4 },
    myDayAllDone:    { marginTop: 10, backgroundColor: '#d1fae5', borderRadius: 10, padding: 10, alignItems: 'center' },
    myDayAllDoneText:{ fontSize: 13, fontWeight: '700', color: '#065f46' },

    // Guest mode banner
    guestBanner:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.isDark ? '#1e1b4b' : '#eef2ff', borderRadius: 16, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: theme.isDark ? '#4338ca' : '#c7d2fe' },
    guestBannerLeft:  { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 10 },
    guestIconWrap:    { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.isDark ? '#312e81' : '#e0e7ff', justifyContent: 'center', alignItems: 'center' },
    guestBannerTitle: { fontSize: 13, fontWeight: '700', color: theme.isDark ? '#a5b4fc' : '#4338ca', marginBottom: 2 },
    guestBannerSub:   { fontSize: 11, fontWeight: '500', lineHeight: 16 },
    guestSignInBtn:   { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#6366f1', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 50, flexShrink: 0 },
    guestSignInText:  { fontSize: 12, fontWeight: '700', color: 'white' },

    // Level card
    levelCard:    { ...card, padding: 18, marginBottom: 16 },
    levelLeft:    { flexDirection: 'row', alignItems: 'center', gap: 14 },
    levelBadge:   { width: 52, height: 52, borderRadius: 16, borderWidth: 2, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
    levelTitle:   { fontSize: 15, fontWeight: '700', color: theme.text, marginBottom: 3 },
    levelSub:     { fontSize: 11, color: theme.subtext, fontWeight: '500', marginBottom: 8 },
    levelBarBg:   { height: 6, backgroundColor: theme.mutedBg, borderRadius: 3, overflow: 'hidden' },
    levelBarFill: { height: '100%', borderRadius: 3 },

    // Activity heatmap
    heatCard:        { ...card, padding: 18, marginBottom: 16 },
    heatHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    heatTitle:       { fontSize: 17, fontWeight: '700', color: theme.text },
    heatSub:         { fontSize: 12, color: theme.subtext, fontWeight: '500' },
    heatMonthRow:    { flexDirection: 'row', marginLeft: 20, marginBottom: 4 },
    heatMonthLabel:  { fontSize: 9, color: theme.subtext, fontWeight: '600' },
    heatGrid:        { flexDirection: 'row', gap: 4 },
    heatDayCol:      { justifyContent: 'flex-start', paddingTop: 2, marginRight: 2 },
    heatDayLabel:    { fontSize: 9, color: theme.subtext, fontWeight: '600', lineHeight: CELL },
    heatCell:        { borderRadius: 2, borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.08)' },
    heatLegend:      { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, justifyContent: 'flex-end' },
    heatLegendLabel: { fontSize: 10, color: theme.subtext, fontWeight: '500' },
    heatLegendCell:  { width: 10, height: 10, borderRadius: 2 },

    // Streak board
    streakBoardCard:   { ...card, padding: 20, marginBottom: 16 },
    streakBoardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
    streakBoardTitle:  { fontSize: 17, fontWeight: '700', color: theme.text },
    streakBoardSub:    { fontSize: 12, color: theme.subtext, marginTop: 3, fontWeight: '500' },
    streakBoardRow:    { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, gap: 10 },
    streakBoardMedal:  { fontSize: 18, width: 26 },
    streakBoardDot:    { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
    streakBoardName:   { flex: 1, fontSize: 14, fontWeight: '600' },
    streakBoardBadge:  { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
    streakFire:        { fontSize: 12 },
    streakBoardCount:  { fontSize: 14, fontWeight: '800' },
    streakBoardZero:   { fontSize: 12, fontWeight: '500' },
    streakBoardEmpty:  { fontSize: 13, textAlign: 'center', paddingVertical: 8, fontStyle: 'italic' },

    // Upcoming reminders card
    remCardOuter:      { ...card, padding: 18, marginBottom: 16 },
    remCardHeader:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    remCardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    remCardTitle:      { fontSize: 15, fontWeight: '700', color: theme.text },
    remCardSub:        { fontSize: 11, color: theme.subtext, marginTop: 1 },
    remNextBadge:      { alignItems: 'flex-end', backgroundColor: '#d1fae5', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
    remNextLabel:      { fontSize: 9, fontWeight: '700', color: '#059669', textTransform: 'uppercase', letterSpacing: 0.5 },
    remNextTime:       { fontSize: 18, fontWeight: '800', color: '#065f46', lineHeight: 22 },
    remNextCountdown:  { fontSize: 10, fontWeight: '600', color: '#10b981' },
    remRow:            { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, gap: 10 },
    remDot:            { width: 28, height: 28, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
    remName:           { flex: 1, fontSize: 13, fontWeight: '600', color: theme.text },
    remTimeWrap:       { alignItems: 'flex-end' },
    remTime:           { fontSize: 13, fontWeight: '700', color: theme.text },
    remCountdown:      { fontSize: 10, color: theme.subtext, fontWeight: '500' },
  });
}
