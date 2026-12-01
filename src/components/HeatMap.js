import { useState, useMemo, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const WEEKS       = 13;   // 12 full past weeks + current/upcoming portion
const DAYS        = 7;
const CELL        = 14;
const GAP         = 3;
const DAY_LABELS  = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

// ─── Cell colour ─────────────────────────────────────────────────────────────
function getCellColor(pct, theme) {
  if (pct === 0)  return theme.mutedBg;
  if (pct < 25)   return '#bbf7d0';
  if (pct < 50)   return '#6ee7b7';
  if (pct < 75)   return '#34d399';
  if (pct < 100)  return '#10b981';
  return '#059669';
}

// ─── Grid builder — ends 5 days after today ──────────────────────────────────
function buildGrid(habits) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayDs = today.toISOString().split('T')[0];

  // Extend end 5 days ahead so upcoming squares are always visible
  const endDate = new Date(today);
  endDate.setDate(today.getDate() + 5);

  const startDate = new Date(endDate);
  startDate.setDate(endDate.getDate() - (WEEKS * DAYS - 1));

  // Align start to Monday
  const dow = startDate.getDay();
  const shift = dow === 0 ? 1 : (dow === 1 ? 0 : -(dow - 1));
  startDate.setDate(startDate.getDate() + shift);

  const grid = [];
  for (let w = 0; w < WEEKS; w++) {
    const week = [];
    for (let d = 0; d < DAYS; d++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + w * 7 + d);
      const ds       = date.toISOString().split('T')[0];
      const isFuture = ds > todayDs;
      const isToday  = ds === todayDs;

      let completed = 0;
      habits.forEach(h => { if (h.completions?.[ds]) completed++; });
      const pct = habits.length > 0 ? Math.round((completed / habits.length) * 100) : 0;

      week.push({ date, ds, completed, total: habits.length, pct, isFuture, isToday });
    }
    grid.push(week);
  }
  return grid;
}

function getMonthLabel(grid) {
  let lastMonth = -1;
  return grid.map(week => {
    const m = week[0].date.getMonth();
    if (m !== lastMonth) {
      lastMonth = m;
      return { label: week[0].date.toLocaleString('default', { month: 'short' }) };
    }
    return null;
  });
}

// ─── Motivational messages ────────────────────────────────────────────────────
const MSGS = {
  done:    ['Crushed it! 🏆', 'Perfect day! 🎉', 'You nailed it! 💪', 'Unstoppable! 🔥'],
  partial: ['Good progress! ⚡', 'Keep going! 💪', 'Almost there! 🌟', 'Solid effort! 👏'],
  zero:    ['Every day is a fresh start. 🌅', 'Tomorrow is a new chance! ✨', "Don't give up. 🌱"],
  future:  ['Set yourself up for success! 🚀', 'Your future self will thank you. ⭐', 'Stay consistent — the best is ahead. 💎'],
  today:   ['Make today count! ☀️', 'You got this! 💪', 'One discipline at a time! 🎯', "Today is your moment! 🔥"],
};
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

// ─── Day Detail Modal ─────────────────────────────────────────────────────────
function DayModal({ cell, habits, skips, visible, onClose, theme }) {
  if (!cell || !visible) return null;

  const { isFuture, isToday, ds, date } = cell;

  // Date labels
  const dayName  = isToday ? 'Today' : date.toLocaleDateString('default', { weekday: 'long' });
  const fullDate = date.toLocaleDateString('default', { month: 'long', day: 'numeric', year: 'numeric' });

  // Per-habit status
  const habitRows = habits.map(h => {
    const done    = h.completions?.[ds] === true;
    const skipped = (skips[h.id] || []).includes(ds);
    return { ...h, done, skipped };
  });

  const doneCount    = habitRows.filter(h => h.done).length;
  const skippedCount = habitRows.filter(h => h.skipped).length;
  const pct          = habits.length > 0 ? Math.round((doneCount / habits.length) * 100) : 0;
  const ringColor    = pct === 100 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';

  // Motivation
  const msg = isFuture   ? pick(MSGS.future)
    : isToday && pct === 100 ? pick(MSGS.done)
    : isToday             ? pick(MSGS.today)
    : pct === 100         ? pick(MSGS.done)
    : pct > 0             ? pick(MSGS.partial)
    :                       pick(MSGS.zero);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={ms.overlay}>
        <View style={[ms.sheet, { backgroundColor: theme.card }]}>

          {/* Drag handle */}
          <View style={[ms.handle, { backgroundColor: theme.border }]} />

          {/* Header */}
          <View style={ms.header}>
            <View style={{ flex: 1 }}>
              <View style={ms.titleRow}>
                <Text style={[ms.dayName, { color: theme.text }]}>{dayName}</Text>
                {isToday && (
                  <View style={ms.badgeToday}>
                    <Text style={ms.badgeTodayText}>TODAY</Text>
                  </View>
                )}
                {isFuture && (
                  <View style={[ms.badgeToday, { backgroundColor: '#ede9fe' }]}>
                    <Text style={[ms.badgeTodayText, { color: '#7c3aed' }]}>UPCOMING</Text>
                  </View>
                )}
              </View>
              <Text style={[ms.fullDate, { color: theme.subtext }]}>{fullDate}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[ms.closeBtn, { backgroundColor: theme.mutedBg }]}>
              <Ionicons name="close" size={18} color={theme.subtext} />
            </TouchableOpacity>
          </View>

          {/* Progress ring (past / today only) */}
          {!isFuture && habits.length > 0 && (
            <View style={[ms.summaryRow, { borderColor: theme.border }]}>
              <View style={[ms.ring, { borderColor: ringColor }]}>
                <Text style={[ms.ringPct, { color: ringColor }]}>{pct}%</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[ms.summaryTitle, { color: theme.text }]}>
                  {doneCount} of {habits.length} disciplines done
                </Text>
                {skippedCount > 0 && (
                  <Text style={[ms.summaryDetail, { color: theme.subtext }]}>
                    {skippedCount} skipped
                  </Text>
                )}
                <Text style={[ms.summaryMsg, { color: theme.subtext }]}>{msg}</Text>
              </View>
            </View>
          )}

          {/* Future day callout */}
          {isFuture && (
            <View style={[ms.futureBox, {
              backgroundColor: theme.isDark ? '#0f172a' : '#f0f9ff',
              borderColor:     theme.isDark ? '#1e40af' : '#bae6fd',
            }]}>
              <Ionicons name="calendar-outline" size={20} color="#3b82f6" />
              <Text style={[ms.futureMsg, { color: theme.isDark ? '#93c5fd' : '#1d4ed8' }]}>{msg}</Text>
            </View>
          )}

          {/* Habit list */}
          <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
            {habits.length === 0 ? (
              <Text style={[ms.noHabits, { color: theme.subtext }]}>
                No disciplines tracked yet — add some in the Tracker tab!
              </Text>
            ) : (
              habitRows.map(h => {
                const status =
                  isFuture   ? 'future'
                  : h.done   ? 'done'
                  : h.skipped? 'skipped'
                  :            'missed';

                const cfg = {
                  done:    { icon: 'checkmark-circle',      color: '#10b981', label: 'Completed' },
                  skipped: { icon: 'arrow-forward-circle',  color: '#f59e0b', label: 'Skipped'   },
                  missed:  { icon: 'close-circle',          color: '#ef4444', label: 'Missed'    },
                  future:  { icon: 'time-outline',          color: '#94a3b8', label: 'Upcoming'  },
                }[status];

                return (
                  <View key={h.id} style={[ms.habitRow, { borderTopColor: theme.border }]}>
                    <View style={[ms.habitDot, { backgroundColor: h.color + '22' }]}>
                      <Ionicons name={h.icon} size={14} color={h.color} />
                    </View>
                    <Text style={[ms.habitName, { color: theme.text }]} numberOfLines={1}>
                      {h.name}
                    </Text>
                    <View style={ms.habitStatusWrap}>
                      <Text style={[ms.habitStatusText, { color: cfg.color }]}>{cfg.label}</Text>
                      <Ionicons name={cfg.icon} size={18} color={cfg.color} />
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ─── Main HeatMap ─────────────────────────────────────────────────────────────
export default function HeatMap({ habits }) {
  const { theme } = useTheme();
  const [skips,        setSkips]        = useState({});
  const [selectedCell, setSelectedCell] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('@habitflow_skips').then(raw => {
      if (raw) setSkips(JSON.parse(raw));
    }).catch(() => {});
  }, [habits]); // reload when habits change

  const grid        = useMemo(() => buildGrid(habits), [habits]);
  const monthLabels = useMemo(() => getMonthLabel(grid), [grid]);
  const todayDs     = new Date().toISOString().split('T')[0];

  const handleCellPress = (cell) => {
    setSelectedCell(cell);
    setModalVisible(true);
  };

  return (
    <View>
      {/* Month labels */}
      <View style={styles.monthRow}>
        <View style={{ width: 20 }} />
        {monthLabels.map((ml, wi) => (
          <View key={wi} style={[styles.monthCell, { width: CELL + GAP }]}>
            {ml && <Text style={[styles.monthLabel, { color: theme.subtext }]}>{ml.label}</Text>}
          </View>
        ))}
      </View>

      {/* Day labels + cells */}
      <View style={styles.gridRow}>
        <View style={styles.dayLabels}>
          {DAY_LABELS.map((d, i) => (
            <Text key={i} style={[styles.dayLabel, { height: CELL + GAP, color: theme.subtext }]}>
              {i % 2 === 0 ? d : ''}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {grid.map((week, wi) => (
            <View key={wi} style={styles.weekCol}>
              {week.map((cell, di) => {
                const isSelected = modalVisible && selectedCell?.ds === cell.ds;
                return (
                  <TouchableOpacity
                    key={di}
                    activeOpacity={0.7}
                    onPress={() => handleCellPress(cell)}
                    style={[
                      styles.cell,
                      {
                        width:           CELL,
                        height:          CELL,
                        marginBottom:    GAP,
                        marginRight:     GAP,
                        borderRadius:    cell.isToday ? 5 : 3,
                        opacity:         cell.isFuture ? 0.45 : 1,
                        backgroundColor: cell.isFuture
                          ? (theme.isDark ? '#1e293b' : '#e2e8f0')
                          : getCellColor(cell.pct, theme),
                        borderWidth:  cell.isToday ? 2.5 : (isSelected ? 1.5 : 0),
                        borderColor:  cell.isToday ? '#3b82f6' : '#059669',
                      },
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={styles.todayKey}>
          <View style={[styles.todayKeyCell, { borderColor: '#3b82f6' }]} />
          <Text style={[styles.legendLabel, { color: theme.subtext }]}>Today</Text>
        </View>
        <View style={styles.legend}>
          <Text style={[styles.legendLabel, { color: theme.subtext }]}>Less</Text>
          {[0, 25, 50, 75, 100].map((p, i) => (
            <View key={i} style={[styles.legendCell, { backgroundColor: getCellColor(p, theme) }]} />
          ))}
          <Text style={[styles.legendLabel, { color: theme.subtext }]}>More</Text>
        </View>
      </View>

      {/* Day detail modal */}
      <DayModal
        cell={selectedCell}
        habits={habits}
        skips={skips}
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        theme={theme}
      />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  monthRow:    { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 4 },
  monthCell:   { alignItems: 'flex-start' },
  monthLabel:  { fontSize: 9, fontWeight: '600' },
  gridRow:     { flexDirection: 'row' },
  dayLabels:   { width: 20 },
  dayLabel:    { fontSize: 9, fontWeight: '600', lineHeight: CELL + GAP, textAlignVertical: 'center' },
  grid:        { flexDirection: 'row' },
  weekCol:     { flexDirection: 'column' },
  cell:        {},
  legendRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  todayKey:    { flexDirection: 'row', alignItems: 'center', gap: 4 },
  todayKeyCell:{ width: 12, height: 12, borderRadius: 4, borderWidth: 2 },
  legend:      { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendCell:  { width: 12, height: 12, borderRadius: 2 },
  legendLabel: { fontSize: 10, fontWeight: '500' },
});

const ms = StyleSheet.create({
  overlay:  { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' },
  sheet:    { borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 38 },
  handle:   { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 18 },

  // Header
  header:        { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 18 },
  titleRow:      { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  dayName:       { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  fullDate:      { fontSize: 12, fontWeight: '500' },
  badgeToday:    { backgroundColor: '#d1fae5', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  badgeTodayText:{ fontSize: 10, fontWeight: '800', color: '#059669', letterSpacing: 0.5 },
  closeBtn:      { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },

  // Summary row
  summaryRow:   { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, marginBottom: 14 },
  ring:         { width: 64, height: 64, borderRadius: 32, borderWidth: 4.5, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  ringPct:      { fontSize: 17, fontWeight: '900', letterSpacing: -0.5 },
  summaryTitle: { fontSize: 15, fontWeight: '700', marginBottom: 3 },
  summaryDetail:{ fontSize: 12, fontWeight: '500', marginBottom: 3 },
  summaryMsg:   { fontSize: 12, fontStyle: 'italic', fontWeight: '500' },

  // Future callout
  futureBox:{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 14, borderWidth: 1, marginBottom: 14 },
  futureMsg:{ flex: 1, fontSize: 13, fontWeight: '600' },

  // Habit rows
  noHabits:       { fontSize: 14, textAlign: 'center', paddingVertical: 24, fontStyle: 'italic' },
  habitRow:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, gap: 10 },
  habitDot:       { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  habitName:      { flex: 1, fontSize: 14, fontWeight: '600' },
  habitStatusWrap:{ flexDirection: 'row', alignItems: 'center', gap: 5 },
  habitStatusText:{ fontSize: 11, fontWeight: '700' },
});
