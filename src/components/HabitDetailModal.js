import { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, Modal, TouchableOpacity, StyleSheet,
  ScrollView, Alert, Animated, KeyboardAvoidingView, Platform, Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getHabitSessions } from '../utils/pomodoroStorage';
import { getHabitComments, addComment, deleteComment } from '../utils/comments';
import { getHabitSteps, addStep, toggleStep, deleteStep } from '../utils/steps';
import { getMyDay, toggleMyDay } from '../utils/myDay';
import { hapticLight, hapticSuccess, hapticError, hapticSelect } from '../utils/haptics';
import TextInput from './AppTextInput';

const { width: SCREEN_W } = Dimensions.get('window');

// ── Motivation messages ────────────────────────────────────────────────────────

const MOTIVATIONS_DONE = [
  "Amazing work! You're building incredible discipline! 🔥",
  "You crushed it today! Keep that momentum going! 🚀",
  "Consistency is your superpower. Great job! ⭐",
  "Every check mark brings you closer to your best self! 💪",
  "You showed up — and that's what matters most! 🌟",
];
const MOTIVATIONS_SKIP = [
  "Rest is part of the journey. Come back stronger! 💙",
  "Taking a mindful break is still progress! 🌿",
  "It's okay to skip sometimes. Tomorrow is a fresh start! 🌅",
  "Be kind to yourself — then get right back on track! 🤗",
];
const MOTIVATIONS_MISSED = [
  "Every new day is a chance to get back on track! 🌱",
  "Missing one day doesn't define you. Starting again does! 💪",
  "Your future self is counting on you. Let's go! 🎯",
  "Progress, not perfection. You can absolutely do this! ✨",
  "The best time to restart is right now! 🚀",
];
const MOTIVATIONS_TODAY = [
  "Today is your day — complete this discipline! 🌟",
  "You still have time! Make today count! ⏰",
  "Don't let today slip away — complete this discipline! 💪",
];
const MOTIVATIONS_FUTURE = [
  "This day is your opportunity to shine! ✨",
  "Plan now, succeed then. You've got this! 🎯",
  "Every new day is a blank page. Make it count! 📝",
];

function pickMotivation(messages, ds) {
  const hash = ds.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return messages[hash % messages.length];
}

// ── helpers ───────────────────────────────────────────────────────────────────

function getHabitRate30(habit) {
  if (!habit?.completions) return 0;
  let done = 0;
  for (let i = 0; i < 30; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    if (habit.completions[d.toISOString().split('T')[0]]) done++;
  }
  return Math.round((done / 30) * 100);
}

function getTotalCompletions(habit) {
  if (!habit?.completions) return 0;
  return Object.values(habit.completions).filter(v => v === true).length;
}

function getStreakFromHabit(habit, skips) {
  const habitSkips = skips?.[habit.id] || [];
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

function formatDate(ds) {
  const d = new Date(ds + 'T00:00:00');
  return d.toLocaleDateString('default', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('default', { hour: '2-digit', minute: '2-digit' });
}

/** Build a merged timeline of completions, skips, notes, pomodoro for last 60 days */
function buildTimeline(habit, skips, comments, pomodoroSessions) {
  const habitSkips     = skips?.[habit.id] || [];
  const habitComments  = comments || [];
  const pomodoros      = pomodoroSessions || [];
  const entries = [];
  const today = new Date();

  for (let i = 0; i < 60; i++) {
    const d  = new Date(today);
    d.setDate(today.getDate() - i);
    const ds = d.toISOString().split('T')[0];

    if (habit.completions?.[ds] === true) {
      entries.push({ type: 'complete', ds, date: new Date(d) });
    }
    if (habitSkips.includes(ds)) {
      entries.push({ type: 'skip', ds, date: new Date(d) });
    }
    // pomodoro sessions on this day
    const dayPomodoros = pomodoros.filter(s => s.date === ds);
    if (dayPomodoros.length > 0) {
      entries.push({ type: 'focus', ds, date: new Date(d), count: dayPomodoros.length });
    }
  }

  // Merge comments (not day-bounded)
  habitComments.forEach(c => {
    entries.push({ type: 'note', ds: c.date, date: new Date(c.date + 'T00:00:00'), text: c.text, id: c.id, createdAt: c.createdAt });
  });

  // Sort newest first
  entries.sort((a, b) => {
    const dateA = a.createdAt ? new Date(a.createdAt) : a.date;
    const dateB = b.createdAt ? new Date(b.createdAt) : b.date;
    return dateB - dateA;
  });

  return entries;
}

// ── Timeline item ─────────────────────────────────────────────────────────────

function TimelineItem({ entry, habit, onDeleteNote, theme, styles }) {
  const icons = {
    complete: { name: 'checkmark-circle', color: '#10b981', bg: '#d1fae5', label: 'Completed' },
    skip:     { name: 'remove-circle',    color: '#f59e0b', bg: '#fef3c7', label: 'Skipped' },
    focus:    { name: 'timer',            color: '#8b5cf6', bg: '#ede9fe', label: `${entry.count} focus session${entry.count > 1 ? 's' : ''}` },
    note:     { name: 'chatbubble',       color: '#3b82f6', bg: '#dbeafe', label: 'Note' },
  };
  const cfg = icons[entry.type] || icons.note;

  return (
    <View style={styles.timelineItem}>
      <View style={[styles.timelineDot, { backgroundColor: cfg.bg }]}>
        <Ionicons name={cfg.name} size={14} color={cfg.color} />
      </View>
      <View style={styles.timelineContent}>
        <View style={styles.timelineTopRow}>
          <Text style={[styles.timelineType, { color: cfg.color }]}>{cfg.label}</Text>
          <Text style={styles.timelineDate}>{formatDate(entry.ds)}</Text>
        </View>
        {entry.type === 'note' && (
          <View style={styles.noteRow}>
            <Text style={styles.noteText}>{entry.text}</Text>
            <TouchableOpacity
              onPress={() => {
                hapticError();
                Alert.alert('Delete Note', 'Remove this note?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => onDeleteNote(entry.id) },
                ]);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={14} color={theme.border} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

// ── Activity Map ──────────────────────────────────────────────────────────────

function ActivityMap({ habit, skips, pomodoroSessions, comments, theme, styles, onDayPress }) {
  const today     = new Date();
  const year      = today.getFullYear();
  const month     = today.getMonth();
  const monthName = today.toLocaleDateString('default', { month: 'long', year: 'numeric' });
  const lastDay   = new Date(year, month + 1, 0).getDate();
  const firstDow  = new Date(year, month, 1).getDay(); // 0 = Sunday

  // Build cells: leading null pads + one entry per day
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= lastDay; d++) {
    const date = new Date(year, month, d);
    const ds   = date.toISOString().split('T')[0];
    cells.push({
      d, ds, date,
      done:         habit.completions?.[ds] === true,
      skipped:      (skips?.[habit.id] || []).includes(ds),
      isToday:      date.toDateString() === today.toDateString(),
      isFuture:     date > today && date.toDateString() !== today.toDateString(),
      dayPomodoros: (pomodoroSessions || []).filter(s => s.date === ds),
      dayNotes:     (comments || []).filter(c => c.date === ds),
    });
  }

  const cellSize = Math.floor((SCREEN_W - 80) / 7);

  return (
    <View>
      <Text style={[styles.mapMonth, { color: theme.subtext }]}>{monthName}</Text>

      {/* Day-of-week header */}
      <View style={styles.mapDowRow}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text key={i} style={[styles.mapDow, { color: theme.subtext, width: cellSize }]}>{d}</Text>
        ))}
      </View>

      {/* Grid */}
      <View style={styles.mapGrid}>
        {cells.map((cell, i) => {
          if (!cell) return (
            <View key={`pad${i}`} style={{ width: cellSize, height: cellSize, margin: 1.5 }} />
          );

          let bg = theme.mutedBg, bc = theme.border, tc = theme.subtext, bw = 1;
          if (cell.done)          { bg = habit.color;        bc = habit.color; tc = '#fff'; }
          else if (cell.skipped)  { bg = '#fef3c7';          bc = '#f59e0b';   tc = '#d97706'; }
          else if (cell.isToday)  { bg = habit.color + '1a'; }   // tinted "now" indicator
          else if (cell.isFuture) { bg = 'transparent'; bw = 0.5; }

          return (
            <TouchableOpacity
              key={cell.ds}
              onPress={() => onDayPress(cell)}
              activeOpacity={0.75}
              style={{
                width: cellSize, height: cellSize, margin: 1.5,
                borderRadius: 7,
                backgroundColor: bg,
                borderWidth:  cell.isToday ? 2.5 : bw,
                borderColor:  cell.isToday ? habit.color : bc,
                justifyContent: 'center', alignItems: 'center',
                opacity: cell.isFuture ? 0.35 : 1,
              }}
            >
              <Text style={{
                fontSize:   cell.isToday ? 11 : 9,
                fontWeight: cell.isToday ? '900' : '600',
                color:      cell.done ? '#fff' : (cell.isToday ? habit.color : tc),
              }}>
                {cell.d}
              </Text>
              {/* purple dot = has focus session but not yet marked done */}
              {cell.dayPomodoros.length > 0 && !cell.done && (
                <View style={{
                  position: 'absolute', top: 2, right: 2,
                  width: 4, height: 4, borderRadius: 2,
                  backgroundColor: '#8b5cf6',
                }} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Legend */}
      <View style={styles.mapLegend}>
        {[
          { color: habit.color,  label: 'Done' },
          { color: '#fef3c7', bc: '#f59e0b', label: 'Skipped' },
          { color: theme.mutedBg, bc: theme.border, label: 'Missed' },
        ].map(({ color, bc, label }) => (
          <View key={label} style={styles.mapLegendItem}>
            <View style={[styles.mapLegendDot, { backgroundColor: color, borderWidth: bc ? 1 : 0, borderColor: bc }]} />
            <Text style={[styles.mapLegendLabel, { color: theme.subtext }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── Day Detail Overlay (absolute, inside the main Modal – avoids nested Modal issues on Android) ──

function DayDetailOverlay({ visible, cell, habit, theme, styles, onClose }) {
  if (!visible || !cell) return null;

  const { ds, done, skipped, isToday, isFuture, dayPomodoros, dayNotes } = cell;
  const dateLabel = new Date(ds + 'T00:00:00').toLocaleDateString('default', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  let status, statusColor, statusIcon, motivation;
  if (done) {
    status = 'Completed ✓'; statusColor = '#10b981'; statusIcon = 'checkmark-circle';
    motivation = pickMotivation(MOTIVATIONS_DONE, ds);
  } else if (skipped) {
    status = 'Skipped'; statusColor = '#f59e0b'; statusIcon = 'remove-circle';
    motivation = pickMotivation(MOTIVATIONS_SKIP, ds);
  } else if (isFuture) {
    status = 'Upcoming'; statusColor = '#3b82f6'; statusIcon = 'calendar-outline';
    motivation = pickMotivation(MOTIVATIONS_FUTURE, ds);
  } else if (isToday) {
    status = 'Not yet today!'; statusColor = '#3b82f6'; statusIcon = 'time-outline';
    motivation = pickMotivation(MOTIVATIONS_TODAY, ds);
  } else {
    status = 'Missed'; statusColor = '#ef4444'; statusIcon = 'close-circle-outline';
    motivation = pickMotivation(MOTIVATIONS_MISSED, ds);
  }

  return (
    /* Absolute overlay covers the entire outer modal */
    <TouchableOpacity
      style={styles.dayOverlay}
      activeOpacity={1}
      onPress={onClose}
    >
      {/* Stop tap propagation on the card itself */}
      <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.dayCardWrap}>
        <View style={[styles.dayCard, { backgroundColor: theme.card }]}>

          {/* Habit name bar */}
          <View style={[styles.dayHabitBar, { backgroundColor: habit.color + '18' }]}>
            <Ionicons name={habit.icon} size={16} color={habit.color} />
            <Text style={[styles.dayHabitName, { color: habit.color }]} numberOfLines={1}>
              {habit.name}
            </Text>
          </View>

          {/* Date */}
          <Text style={[styles.dayDateText, { color: theme.text }]}>{dateLabel}</Text>

          {/* Status badge */}
          <View style={[styles.dayStatusRow, { backgroundColor: statusColor + '15' }]}>
            <Ionicons name={statusIcon} size={20} color={statusColor} />
            <Text style={[styles.dayStatusLabel, { color: statusColor }]}>{status}</Text>
          </View>

          {/* Extra stats */}
          {(dayPomodoros.length > 0 || dayNotes.length > 0) && (
            <View style={styles.dayStatsRow}>
              {dayPomodoros.length > 0 && (
                <View style={[styles.dayStatChip, { backgroundColor: theme.mutedBg }]}>
                  <Ionicons name="timer" size={12} color="#8b5cf6" />
                  <Text style={[styles.dayStatChipText, { color: theme.text }]}>
                    {dayPomodoros.length} session{dayPomodoros.length > 1 ? 's' : ''}
                  </Text>
                </View>
              )}
              {dayNotes.length > 0 && (
                <View style={[styles.dayStatChip, { backgroundColor: theme.mutedBg }]}>
                  <Ionicons name="chatbubble" size={12} color="#3b82f6" />
                  <Text style={[styles.dayStatChipText, { color: theme.text }]}>
                    {dayNotes.length} note{dayNotes.length > 1 ? 's' : ''}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Motivational message */}
          <View style={[styles.motivationBox, {
            borderColor: habit.color + '40',
            backgroundColor: habit.color + '08',
          }]}>
            <Text style={styles.motivationEmoji}>💪</Text>
            <Text style={[styles.motivationText, { color: theme.text }]}>{motivation}</Text>
          </View>

          <TouchableOpacity
            style={[styles.dayCloseBtn, { backgroundColor: habit.color }]}
            onPress={onClose}
          >
            <Text style={styles.dayCloseBtnText}>Got it!</Text>
          </TouchableOpacity>

        </View>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function HabitDetailModal({
  visible,
  habit,
  skips,
  onClose,
  onStartFocus,
  theme,
}) {
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [pomodoroSessions, setPomodoroSessions] = useState([]);
  const [comments, setComments]                 = useState([]);
  const [noteText, setNoteText]                 = useState('');
  const [saving, setSaving]                     = useState(false);

  // Activity map day-detail popup
  const [selectedDay, setSelectedDay]       = useState(null);
  const [showDayDetail, setShowDayDetail]   = useState(false);

  // Steps / Subtasks
  const [steps, setSteps]     = useState([]);
  const [stepText, setStepText] = useState('');

  // My Day
  const [inMyDay, setInMyDay] = useState(false);

  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible && habit) {
      loadData();
      Animated.spring(slideAnim, { toValue: 1, friction: 8, tension: 70, useNativeDriver: true }).start();
    } else {
      slideAnim.setValue(0);
    }
  }, [visible, habit?.id]);

  const loadData = async () => {
    if (!habit) return;
    try {
      const [sessions, cmts, habitSteps, myDayIds] = await Promise.all([
        getHabitSessions(habit.id),
        getHabitComments(habit.id),
        getHabitSteps(habit.id),
        getMyDay(),
      ]);
      setPomodoroSessions(sessions);
      setComments(cmts);
      setSteps(habitSteps);
      setInMyDay(myDayIds.includes(habit.id));
    } catch (e) { console.error(e); }
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      hapticSuccess();
      const item = await addComment(habit.id, noteText.trim());
      setComments(prev => [item, ...prev]);
      setNoteText('');
    } catch (e) { console.error(e); }
    setSaving(false);
  };

  const handleDeleteNote = async (commentId) => {
    try {
      hapticLight();
      await deleteComment(habit.id, commentId);
      setComments(prev => prev.filter(c => c.id !== commentId));
    } catch (e) { console.error(e); }
  };

  // ── Steps handlers ──────────────────────────────────────────────────────────

  const handleAddStep = async () => {
    if (!stepText.trim()) return;
    try {
      hapticSuccess();
      const updated = await addStep(habit.id, stepText.trim());
      setSteps(updated);
      setStepText('');
    } catch (e) { console.error(e); }
  };

  const handleToggleStep = async (stepId) => {
    try {
      hapticLight();
      const updated = await toggleStep(habit.id, stepId);
      setSteps(updated);
    } catch (e) { console.error(e); }
  };

  const handleDeleteStep = async (stepId) => {
    try {
      hapticLight();
      const updated = await deleteStep(habit.id, stepId);
      setSteps(updated);
    } catch (e) { console.error(e); }
  };

  // ── Activity map handler ─────────────────────────────────────────────────────

  const handleDayPress = (cell) => {
    hapticLight();
    setSelectedDay(cell);
    setShowDayDetail(true);
  };

  // ── My Day handler ──────────────────────────────────────────────────────────

  const handleToggleMyDay = async () => {
    hapticSelect();
    const updated = await toggleMyDay(habit.id);
    setInMyDay(updated.includes(habit.id));
  };

  if (!habit) return null;

  const streak       = getStreakFromHabit(habit, skips);
  const rate30       = getHabitRate30(habit);
  const totalDone    = getTotalCompletions(habit);
  const sessionCount = pomodoroSessions.length;
  const timeline     = buildTimeline(habit, skips, comments, pomodoroSessions);

  const today     = new Date().toISOString().split('T')[0];
  const doneToday = habit.completions?.[today] === true;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kvWrap}
        >
          <View style={[styles.sheet, { backgroundColor: theme.card }]}>

            {/* Handle */}
            <View style={[styles.handle, { backgroundColor: theme.border }]} />

            {/* Habit header */}
            <View style={[styles.habitHeader, { borderBottomColor: theme.border }]}>
              <View style={[styles.habitIconBig, { backgroundColor: habit.color + '22' }]}>
                <Ionicons name={habit.icon} size={28} color={habit.color} />
              </View>
              <View style={styles.habitHeaderText}>
                <Text style={[styles.habitNameBig, { color: theme.text }]}>{habit.name}</Text>
                {doneToday
                  ? <Text style={styles.doneTag}>✓ Done today</Text>
                  : <Text style={[styles.pendingTag, { color: theme.subtext }]}>Not done today</Text>
                }
              </View>
              {streak >= 2 && (
                <View style={[styles.streakPill, { backgroundColor: habit.color + '18' }]}>
                  <Text style={styles.streakFire}>🔥</Text>
                  <Text style={[styles.streakNum, { color: habit.color }]}>{streak}</Text>
                </View>
              )}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close-circle" size={26} color={theme.border} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scroll}
            >

              {/* Quick stats */}
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Ionicons name="checkmark-circle" size={18} color="#10b981" style={styles.statIcon} />
                  <Text style={[styles.statVal, { color: theme.text }]}>{totalDone}</Text>
                  <Text style={[styles.statKey, { color: theme.subtext }]}>total</Text>
                </View>
                <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
                <View style={styles.statBox}>
                  <Ionicons name="calendar" size={18} color="#3b82f6" style={styles.statIcon} />
                  <Text style={[styles.statVal, { color: theme.text }]}>{rate30}%</Text>
                  <Text style={[styles.statKey, { color: theme.subtext }]}>30-day</Text>
                </View>
                <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
                <View style={styles.statBox}>
                  <Ionicons name="flame" size={18} color="#f59e0b" style={styles.statIcon} />
                  <Text style={[styles.statVal, { color: theme.text }]}>{streak}</Text>
                  <Text style={[styles.statKey, { color: theme.subtext }]}>streak</Text>
                </View>
                <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
                <View style={styles.statBox}>
                  <Ionicons name="timer" size={18} color="#8b5cf6" style={styles.statIcon} />
                  <Text style={[styles.statVal, { color: theme.text }]}>{sessionCount}</Text>
                  <Text style={[styles.statKey, { color: theme.subtext }]}>focus</Text>
                </View>
              </View>

              {/* 30-day rate bar */}
              <View style={styles.rateBarSection}>
                <View style={styles.rateBarRow}>
                  <Text style={[styles.rateBarLabel, { color: theme.subtext }]}>30-day completion</Text>
                  <Text style={[styles.rateBarPct, { color: habit.color }]}>{rate30}%</Text>
                </View>
                <View style={[styles.rateBarBg, { backgroundColor: theme.mutedBg }]}>
                  <View style={[styles.rateBarFill, { width: `${rate30}%`, backgroundColor: habit.color }]} />
                </View>
              </View>

              {/* CTA row: My Day + Focus */}
              <View style={styles.ctaRow}>
                <TouchableOpacity
                  style={[
                    styles.ctaBtn,
                    { backgroundColor: inMyDay ? '#fef3c7' : theme.mutedBg, borderColor: inMyDay ? '#f59e0b' : 'transparent' },
                  ]}
                  onPress={handleToggleMyDay}
                  activeOpacity={0.8}
                >
                  <Ionicons name={inMyDay ? 'sunny' : 'sunny-outline'} size={16} color={inMyDay ? '#f59e0b' : theme.subtext} />
                  <Text style={[styles.ctaBtnText, { color: inMyDay ? '#d97706' : theme.subtext }]}>
                    {inMyDay ? 'In My Day' : 'My Day'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.ctaBtnPrimary, { backgroundColor: habit.color }]}
                  onPress={() => { hapticLight(); onStartFocus(); }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="timer-outline" size={16} color="#fff" />
                  <Text style={styles.ctaBtnPrimaryText}>Focus</Text>
                  {sessionCount > 0 && (
                    <View style={styles.focusBadge}>
                      <Text style={styles.focusBadgeText}>{sessionCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              {/* Steps / Subtasks */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Steps
                  {steps.length > 0 && (
                    <Text style={[styles.sectionSub, { color: theme.subtext }]}>
                      {' '}· {steps.filter(s => s.done).length}/{steps.length} done
                    </Text>
                  )}
                </Text>

                {steps.map(step => (
                  <View key={step.id} style={[styles.stepRow, { borderBottomColor: theme.border }]}>
                    <TouchableOpacity onPress={() => handleToggleStep(step.id)} style={styles.stepCheckWrap}>
                      <View style={[
                        styles.stepCheck,
                        { borderColor: step.done ? habit.color : theme.border },
                        step.done && { backgroundColor: habit.color },
                      ]}>
                        {step.done && <Ionicons name="checkmark" size={11} color="#fff" />}
                      </View>
                    </TouchableOpacity>
                    <Text style={[
                      styles.stepText,
                      { color: theme.text },
                      step.done && { textDecorationLine: 'line-through', color: theme.subtext },
                    ]}>
                      {step.text}
                    </Text>
                    <TouchableOpacity onPress={() => handleDeleteStep(step.id)} style={styles.stepDelete}>
                      <Ionicons name="close" size={14} color={theme.border} />
                    </TouchableOpacity>
                  </View>
                ))}

                <View style={[styles.addStepRow, { backgroundColor: theme.inputBg, borderColor: theme.border }]}>
                  <TextInput
                    style={[styles.addStepInput, { color: theme.text }]}
                    placeholder="Add a step…"
                    placeholderTextColor={theme.border}
                    value={stepText}
                    onChangeText={setStepText}
                    onSubmitEditing={handleAddStep}
                    returnKeyType="done"
                  />
                  <TouchableOpacity onPress={handleAddStep} disabled={!stepText.trim()}>
                    <Ionicons
                      name="add-circle"
                      size={22}
                      color={stepText.trim() ? habit.color : theme.border}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Notes */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Notes</Text>
                <View style={[styles.noteInput, { backgroundColor: theme.inputBg, borderColor: theme.border }]}>
                  <TextInput
                    style={[styles.noteInputText, { color: theme.text }]}
                    placeholder="Add a note about this discipline…"
                    placeholderTextColor={theme.border}
                    value={noteText}
                    onChangeText={setNoteText}
                    multiline
                    maxLength={280}
                  />
                  <TouchableOpacity
                    style={[styles.noteSendBtn, { backgroundColor: noteText.trim() ? habit.color : theme.mutedBg }]}
                    onPress={handleAddNote}
                    disabled={saving || !noteText.trim()}
                  >
                    <Ionicons name="send" size={14} color={noteText.trim() ? '#fff' : theme.border} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Activity Map */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Activity Map
                  <Text style={[styles.sectionSub, { color: theme.subtext }]}> · tap any day</Text>
                </Text>
                <ActivityMap
                  habit={habit}
                  skips={skips}
                  pomodoroSessions={pomodoroSessions}
                  comments={comments}
                  theme={theme}
                  styles={styles}
                  onDayPress={handleDayPress}
                />
              </View>

              {/* Activity History */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Activity History
                  <Text style={[styles.sectionSub, { color: theme.subtext }]}> · last 60 days</Text>
                </Text>

                {timeline.length === 0 ? (
                  <View style={[styles.emptyHistory, { backgroundColor: theme.mutedBg }]}>
                    <Ionicons name="time-outline" size={28} color={theme.border} />
                    <Text style={[styles.emptyHistoryText, { color: theme.subtext }]}>
                      No activity yet — start completing this discipline!
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.timeline, { borderLeftColor: theme.border }]}>
                    {timeline.map((entry, i) => (
                      <TimelineItem
                        key={`${entry.type}-${entry.ds}-${i}`}
                        entry={entry}
                        habit={habit}
                        onDeleteNote={handleDeleteNote}
                        theme={theme}
                        styles={styles}
                      />
                    ))}
                  </View>
                )}
              </View>

              <View style={{ height: 20 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        {/* Day detail overlay — inside the outer view so it covers the sheet without a nested Modal */}
        <DayDetailOverlay
          visible={showDayDetail}
          cell={selectedDay}
          habit={habit}
          theme={theme}
          styles={styles}
          onClose={() => { setShowDayDetail(false); setSelectedDay(null); }}
        />
      </View>
    </Modal>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

function makeStyles(theme) {
  return StyleSheet.create({
    overlay:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    kvWrap:   { flex: 1, justifyContent: 'flex-end' },
    sheet:    { borderTopLeftRadius: 32, borderTopRightRadius: 32, maxHeight: '92%' },
    handle:   { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginVertical: 14 },
    scroll:   { paddingHorizontal: 20, paddingBottom: 40 },

    // Habit header
    habitHeader:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 1, gap: 12, marginBottom: 16 },
    habitIconBig:    { width: 52, height: 52, borderRadius: 16, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
    habitHeaderText: { flex: 1 },
    habitNameBig:    { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
    doneTag:         { fontSize: 12, color: '#10b981', fontWeight: '700', marginTop: 3 },
    pendingTag:      { fontSize: 12, fontWeight: '500', marginTop: 3 },
    streakPill:      { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
    streakFire:      { fontSize: 13 },
    streakNum:       { fontSize: 13, fontWeight: '800' },
    closeBtn:        { padding: 4 },

    // Stats
    statsRow:    { flexDirection: 'row', backgroundColor: theme.mutedBg, borderRadius: 16, padding: 16, marginBottom: 14 },
    statBox:     { flex: 1, alignItems: 'center' },
    statIcon:    { marginBottom: 4 },
    statVal:     { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
    statKey:     { fontSize: 10, fontWeight: '600', marginTop: 2 },
    statDivider: { width: 1, marginHorizontal: 4 },

    // Rate bar
    rateBarSection: { marginBottom: 20 },
    rateBarRow:     { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    rateBarLabel:   { fontSize: 12, fontWeight: '600' },
    rateBarPct:     { fontSize: 12, fontWeight: '800' },
    rateBarBg:      { height: 8, borderRadius: 4, overflow: 'hidden' },
    rateBarFill:    { height: '100%', borderRadius: 4 },

    // CTA row
    ctaRow:          { flexDirection: 'row', gap: 10, marginBottom: 24 },
    ctaBtn:          { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingVertical: 12, gap: 7, borderWidth: 1.5 },
    ctaBtnText:      { fontSize: 13, fontWeight: '700' },
    ctaBtnPrimary:   { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingVertical: 12, gap: 7, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 6 },
    ctaBtnPrimaryText: { fontSize: 13, fontWeight: '700', color: '#fff' },
    focusBadge:      { backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
    focusBadgeText:  { fontSize: 11, fontWeight: '800', color: '#fff' },

    // Steps
    stepRow:         { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, gap: 10 },
    stepCheckWrap:   { padding: 2 },
    stepCheck:       { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
    stepText:        { flex: 1, fontSize: 14, lineHeight: 20 },
    stepDelete:      { padding: 4 },
    addStepRow:      { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 8, gap: 8, marginTop: 10 },
    addStepInput:    { flex: 1, fontSize: 14, padding: 0 },

    // Notes
    section:      { marginBottom: 20 },
    sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 12 },
    sectionSub:   { fontSize: 12, fontWeight: '500' },
    noteInput:    { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 10, gap: 10 },
    noteInputText:{ flex: 1, fontSize: 14, lineHeight: 20, maxHeight: 80 },
    noteSendBtn:  { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },

    // Timeline
    timeline:       { borderLeftWidth: 2, paddingLeft: 16, gap: 0 },
    timelineItem:   { flexDirection: 'row', gap: 12, paddingVertical: 10 },
    timelineDot:    { width: 28, height: 28, borderRadius: 9, justifyContent: 'center', alignItems: 'center', marginLeft: -22, flexShrink: 0 },
    timelineContent:{ flex: 1 },
    timelineTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    timelineType:   { fontSize: 12, fontWeight: '700' },
    timelineDate:   { fontSize: 11, color: theme.subtext },
    noteRow:        { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 4 },
    noteText:       { flex: 1, fontSize: 13, color: theme.text, lineHeight: 18 },
    emptyHistory:   { alignItems: 'center', borderRadius: 16, padding: 24, gap: 10 },
    emptyHistoryText:{ fontSize: 13, color: theme.subtext, textAlign: 'center', lineHeight: 18 },

    // Activity map
    mapMonth:      { fontSize: 12, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
    mapDowRow:     { flexDirection: 'row', marginBottom: 4 },
    mapDow:        { textAlign: 'center', fontSize: 9, fontWeight: '700' },
    mapGrid:       { flexDirection: 'row', flexWrap: 'wrap' },
    mapLegend:     { flexDirection: 'row', justifyContent: 'center', gap: 14, marginTop: 10 },
    mapLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    mapLegendDot:  { width: 10, height: 10, borderRadius: 3 },
    mapLegendLabel:{ fontSize: 10, fontWeight: '600' },

    // Day detail overlay (absolute, inside outer modal view)
    dayOverlay:      { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24, zIndex: 99 },
    dayCardWrap:     { width: '100%' },
    dayCard:         { borderRadius: 24, padding: 22, gap: 12 },
    dayHabitBar:     { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    dayHabitName:    { fontSize: 13, fontWeight: '700', flex: 1 },
    dayDateText:     { fontSize: 17, fontWeight: '800', letterSpacing: -0.3, textAlign: 'center' },
    dayStatusRow:    { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
    dayStatusLabel:  { fontSize: 15, fontWeight: '700' },
    dayStatsRow:     { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
    dayStatChip:     { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
    dayStatChipText: { fontSize: 11, fontWeight: '600' },
    motivationBox:   { borderRadius: 14, padding: 14, borderWidth: 1, gap: 6, alignItems: 'center' },
    motivationEmoji: { fontSize: 22 },
    motivationText:  { fontSize: 13, fontWeight: '500', textAlign: 'center', lineHeight: 20 },
    dayCloseBtn:     { borderRadius: 14, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
    dayCloseBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  });
}
