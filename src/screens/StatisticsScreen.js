import { useState, useCallback, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Dimensions, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../config/supabase';
import { useTheme } from '../context/ThemeContext';
import { useHabits } from '../context/HabitsContext';
import HeatMap from '../components/HeatMap';
import { loadHabitReminders } from '../utils/notifications';

const W = Dimensions.get('window').width;
const WEEK_LABELS = ['Mo','Tu','We','Th','Fr','Sa','Su'];

// Returns the 7 date strings (YYYY-MM-DD) for Mon–Sun of the current calendar week
function currentWeekDates() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d.toISOString().split('T')[0];
  });
}

// Creates N independent {opacity, translateY} Animated pairs
function makeEntryAnims(n) {
  return Array.from({ length: n }, () => ({
    opacity:     new Animated.Value(0),
    translateY:  new Animated.Value(24),
  }));
}

// ── Custom weekly bar chart with today highlighted ─────────────────────────────

function WeeklyChart({ weeklyActivity, weekLabels, todayIndex, theme }) {
  const BAR_MAX_H = 100;

  // Color per bar based on percentage
  const barColor = (pct, isToday, isFuture) => {
    if (isFuture || pct === 0) return theme.mutedBg;
    if (pct >= 80) return '#10b981';
    if (pct >= 50) return '#34d399';
    if (pct >= 25) return '#6ee7b7';
    return '#a7f3d0';
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingTop: 8, paddingHorizontal: 4, gap: 4 }}>
      {weeklyActivity.map((pct, i) => {
        const isToday  = i === todayIndex;
        const isPast   = i < todayIndex;
        const isFuture = i > todayIndex;
        const barH     = pct > 0 ? Math.max((pct / 100) * BAR_MAX_H, 6) : 0;
        const color    = isToday ? '#10b981' : barColor(pct, false, isFuture);

        return (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>

            {/* % value above bar */}
            <View style={{ height: 18, justifyContent: 'flex-end', marginBottom: 3 }}>
              {(pct > 0 || isToday) && (
                <Text style={{
                  fontSize: isToday ? 10 : 9,
                  fontWeight: '800',
                  color: isToday ? '#10b981' : theme.subtext,
                }}>
                  {pct > 0 ? `${pct}%` : isToday ? '0%' : ''}
                </Text>
              )}
            </View>

            {/* Bar */}
            <View style={{
              width: '80%',
              height: Math.max(barH, isToday ? 4 : 2),
              borderRadius: 8,
              backgroundColor: color,
              opacity: isFuture ? 0.2 : isToday ? 1 : 0.75,
              borderWidth: isToday ? 1.5 : 0,
              borderColor: '#059669',
            }} />

            {/* Day label */}
            <Text style={{
              fontSize: 11,
              fontWeight: isToday ? '900' : '600',
              color: isToday ? '#10b981' : theme.subtext,
              marginTop: 6,
            }}>
              {weekLabels[i]}
            </Text>

            {/* TODAY tag */}
            {isToday && (
              <View style={{
                backgroundColor: '#10b981',
                borderRadius: 5,
                paddingHorizontal: 4, paddingVertical: 2,
                marginTop: 3,
              }}>
                <Text style={{ fontSize: 7, fontWeight: '900', color: '#fff', letterSpacing: 0.4 }}>
                  NOW
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export default function StatisticsScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { habits } = useHabits();

  const [completionRate, setCompletionRate] = useState(0);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [bestStreak, setBestStreak]       = useState(0);
  const [totalCompleted, setTotalCompleted] = useState(0);
  const [weeklyActivity, setWeeklyActivity] = useState([0,0,0,0,0,0,0]);
  const [weekLabels, setWeekLabels]       = useState(['Mo','Tu','We','Th','Fr','Sa','Su']);
  const [insights, setInsights]           = useState(null);
  const [reminders, setReminders]         = useState({});

  // 7 animated sections
  const anims = useRef(makeEntryAnims(7)).current;

  const runAnimation = () => {
    anims.forEach(a => { a.opacity.setValue(0); a.translateY.setValue(24); });
    Animated.stagger(90,
      anims.map(a =>
        Animated.parallel([
          Animated.timing(a.opacity,    { toValue: 1, duration: 380, useNativeDriver: true }),
          Animated.spring(a.translateY, { toValue: 0, friction: 9, tension: 65, useNativeDriver: true }),
        ])
      )
    ).start();
  };

  useFocusEffect(useCallback(() => {
    runAnimation();
    calcStats(habits);
    loadHabitReminders().then(setReminders).catch(() => {});
  }, [habits]));

  const calcStats = (h) => {
    if (!h.length) return;

    let total = 0;
    h.forEach(x => { if (x.completions) total += Object.keys(x.completions).length; });
    setTotalCompleted(total);

    // Use Mon–Sun of the current calendar week
    const dates = currentWeekDates();
    const todayStr = new Date().toISOString().split('T')[0];

    // Labels are always Mo–Su (fixed, matches Mon-first week)
    setWeekLabels(WEEK_LABELS);

    // Completion rate: only count days that have already happened this week
    let done7 = 0;
    const pastDates = dates.filter(d => d <= todayStr);
    pastDates.forEach(d => { h.forEach(x => { if (x.completions?.[d]) done7++; }); });
    const possible = h.length * pastDates.length;
    setCompletionRate(possible > 0 ? Math.round((done7 / possible) * 100) : 0);

    // Current streak
    let streak = 0;
    const check = new Date();
    while (true) {
      const ds = check.toISOString().split('T')[0];
      if (h.every(x => x.completions?.[ds])) { streak++; check.setDate(check.getDate() - 1); }
      else break;
    }
    setCurrentStreak(streak);

    // Best streak (scan 365 days)
    let best = 0, run = 0;
    const scan = new Date();
    for (let i = 0; i < 365; i++) {
      const ds = scan.toISOString().split('T')[0];
      if (h.every(x => x.completions?.[ds])) { run++; if (run > best) best = run; }
      else run = 0;
      scan.setDate(scan.getDate() - 1);
    }
    setBestStreak(best);

    // Weekly activity: % per day — future days show 0
    setWeeklyActivity(dates.map(d => {
      if (d > todayStr) return 0;
      const count = h.filter(x => x.completions?.[d]).length;
      return h.length > 0 ? Math.round((count / h.length) * 100) : 0;
    }));

    // ── Behavior Insights (last 90 days) ──────────────────────────────────
    const DOW_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const dowCount  = Array(7).fill(0);   // completions per day-of-week
    const dowTotal  = Array(7).fill(0);   // scheduled appearances per day-of-week

    const scanDate = new Date();
    for (let i = 89; i >= 0; i--) {
      const sd  = new Date(); sd.setDate(sd.getDate() - i);
      const ds  = sd.toISOString().split('T')[0];
      const dow = sd.getDay();
      h.forEach(x => {
        dowTotal[dow]++;
        if (x.completions?.[ds] === true) dowCount[dow]++;
      });
    }

    const dowPct = dowTotal.map((t, i) => (t > 0 ? Math.round((dowCount[i] / t) * 100) : 0));
    const maxPct = Math.max(...dowPct);
    const minPct = Math.min(...dowPct.filter((_, i) => dowTotal[i] > 0));
    const bestDow = dowPct.indexOf(maxPct);
    const worstDow = dowPct.findIndex(p => p === minPct && dowTotal[dowPct.indexOf(p)] > 0);

    // Most consistent habit (highest 30-day rate)
    const ratedHabits = h.map(x => {
      let done = 0;
      for (let i = 29; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        if (x.completions?.[d.toISOString().split('T')[0]] === true) done++;
      }
      return { name: x.name, icon: x.icon, color: x.color, pct: Math.round((done / 30) * 100) };
    });
    const champ = ratedHabits.sort((a, b) => b.pct - a.pct)[0] || null;

    // Drop-off: habit with biggest fall between last 14 days vs prior 14 days
    const dropoff = h.map(x => {
      let recent = 0, prior = 0;
      for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        if (x.completions?.[d.toISOString().split('T')[0]] === true) recent++;
      }
      for (let i = 14; i < 28; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        if (x.completions?.[d.toISOString().split('T')[0]] === true) prior++;
      }
      return { name: x.name, icon: x.icon, color: x.color, delta: recent - prior };
    }).sort((a, b) => a.delta - b.delta)[0];

    setInsights({
      bestDay:  { name: DOW_NAMES[bestDow],  pct: maxPct },
      worstDay: { name: DOW_NAMES[worstDow >= 0 ? worstDow : bestDow], pct: minPct },
      champ,
      dropoff:  dropoff?.delta < 0 ? dropoff : null,
    });
  };

  const habitRate = (habit) => {
    if (!habit.completions) return 0;
    let done = 0;
    for (let i = 29; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      if (habit.completions[d.toISOString().split('T')[0]]) done++;
    }
    return Math.round((done / 30) * 100);
  };

  // Today's index in Mon–Sun array (Mon=0 … Sun=6)
  const todayIndex = (new Date().getDay() + 6) % 7;

  const STAT_CARDS = [
    { icon: 'checkmark-circle', bg: '#d1fae5', color: '#10b981', value: `${completionRate}%`, label: 'Rate' },
    { icon: 'flame',            bg: '#fef3c7', color: '#f59e0b', value: currentStreak,        label: 'Streak' },
    { icon: 'trophy',           bg: '#dbeafe', color: '#3b82f6', value: bestStreak,           label: 'Best' },
    { icon: 'calendar',         bg: '#ede9fe', color: '#8b5cf6', value: totalCompleted,       label: 'Total' },
  ];

  const anim = (i) => ({
    opacity:   anims[i].opacity,
    transform: [{ translateY: anims[i].translateY }],
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* Header */}
        <Animated.View style={anim(0)}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Statistics</Text>
            <Text style={styles.headerSub}>Your progress insights</Text>
          </View>
        </Animated.View>

        {/* Stat cards — single horizontal row of 4 */}
        <Animated.View style={[styles.statRow, anim(1)]}>
          {STAT_CARDS.map((s, i) => (
            <View key={i} style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: s.bg }]}>
                <Ionicons name={s.icon} size={18} color={s.color} />
              </View>
              <Text style={styles.statValue} adjustsFontSizeToFit numberOfLines={1}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </Animated.View>

        {/* Weekly chart */}
        <Animated.View style={anim(2)}>
          <View style={styles.chartCard}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>This Week</Text>
              <View style={styles.cardHeaderRight}>
                <View style={styles.liveIndicator} />
                <Text style={styles.cardSub}>Real-time · daily %</Text>
              </View>
            </View>
            <WeeklyChart
              weeklyActivity={weeklyActivity}
              weekLabels={weekLabels}
              todayIndex={todayIndex}
              theme={theme}
            />
          </View>
        </Animated.View>

        {/* Calendar heat map */}
        <Animated.View style={anim(3)}>
          <View style={styles.heatCard}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Activity Map</Text>
              <Text style={styles.cardSub}>Past weeks · tap any day</Text>
            </View>
            <HeatMap habits={habits} />
          </View>
        </Animated.View>

        {/* Habit performance */}
        <Animated.View style={anim(4)}>
          <View style={styles.perfCard}>
            <Text style={styles.cardTitle}>Discipline Performance</Text>
            <Text style={[styles.cardSub, { marginBottom: 20 }]}>Last 30 days</Text>

            {habits.length === 0 && (
              <Text style={styles.emptyText}>No disciplines yet — add some in the Tracker tab!</Text>
            )}

            {habits.map(habit => {
              const pct = habitRate(habit);
              return (
                <View key={habit.id} style={styles.perfRow}>
                  <View style={styles.perfLeft}>
                    <View style={[styles.perfDot, { backgroundColor: habit.color + '22' }]}>
                      <Ionicons name={habit.icon} size={14} color={habit.color} />
                    </View>
                    <Text style={styles.perfName}>{habit.name}</Text>
                  </View>
                  <View style={styles.perfBarWrap}>
                    <View style={styles.perfBarBg}>
                      <View style={[styles.perfBarFill, { width: `${pct}%`, backgroundColor: habit.color }]} />
                    </View>
                    <Text style={styles.perfPct}>{pct}%</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </Animated.View>

        {/* Behavior Insights */}
        {insights && (
          <Animated.View style={anim(5)}>
            <View style={[styles.perfCard, { marginTop: 16 }]}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Behavior Insights</Text>
                <Text style={styles.cardSub}>Last 90 days</Text>
              </View>

              {/* Best / Worst day */}
              <View style={styles.insightRow}>
                <View style={[styles.insightChip, { backgroundColor: '#d1fae5' }]}>
                  <Ionicons name="trending-up" size={16} color="#10b981" />
                  <View style={styles.insightChipText}>
                    <Text style={[styles.insightLabel, { color: '#059669' }]}>Best day</Text>
                    <Text style={[styles.insightValue, { color: '#065f46' }]}>
                      {insights.bestDay.name} · {insights.bestDay.pct}%
                    </Text>
                  </View>
                </View>
                <View style={[styles.insightChip, { backgroundColor: '#fee2e2' }]}>
                  <Ionicons name="trending-down" size={16} color="#ef4444" />
                  <View style={styles.insightChipText}>
                    <Text style={[styles.insightLabel, { color: '#dc2626' }]}>Hardest day</Text>
                    <Text style={[styles.insightValue, { color: '#991b1b' }]}>
                      {insights.worstDay.name} · {insights.worstDay.pct}%
                    </Text>
                  </View>
                </View>
              </View>

              {/* Most consistent habit */}
              {insights.champ && (
                <View style={styles.insightHabitRow}>
                  <View style={[styles.insightDot, { backgroundColor: insights.champ.color + '22' }]}>
                    <Ionicons name={insights.champ.icon} size={14} color={insights.champ.color} />
                  </View>
                  <View style={styles.insightHabitText}>
                    <Text style={styles.insightHabitName}>{insights.champ.name}</Text>
                    <Text style={styles.insightHabitSub}>Most consistent · {insights.champ.pct}% last 30 days</Text>
                  </View>
                  <Ionicons name="medal" size={20} color="#f59e0b" />
                </View>
              )}

              {/* Drop-off warning */}
              {insights.dropoff && (
                <View style={[styles.insightHabitRow, { backgroundColor: '#fff7ed', borderRadius: 12, padding: 12, marginTop: 2 }]}>
                  <View style={[styles.insightDot, { backgroundColor: insights.dropoff.color + '22' }]}>
                    <Ionicons name={insights.dropoff.icon} size={14} color={insights.dropoff.color} />
                  </View>
                  <View style={styles.insightHabitText}>
                    <Text style={[styles.insightHabitName, { color: '#92400e' }]}>{insights.dropoff.name}</Text>
                    <Text style={[styles.insightHabitSub, { color: '#b45309' }]}>
                      Needs attention — {Math.abs(insights.dropoff.delta)} fewer completions this week
                    </Text>
                  </View>
                  <Ionicons name="warning-outline" size={20} color="#f59e0b" />
                </View>
              )}
            </View>
          </Animated.View>
        )}

        {/* Reminders Overview */}
        <Animated.View style={anim(6)}>
          {(() => {
            const withRem = habits.filter(h => reminders[h.id]);
            const coverage = habits.length > 0 ? Math.round((withRem.length / habits.length) * 100) : 0;
            const sorted = withRem
              .map(h => ({ ...h, r: reminders[h.id] }))
              .sort((a, b) => a.r.hour * 60 + a.r.minute - (b.r.hour * 60 + b.r.minute));
            return (
              <View style={[styles.perfCard, { marginTop: 16 }]}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>Reminders Overview</Text>
                  <Ionicons name="notifications" size={18} color="#10b981" />
                </View>

                {/* Coverage stat */}
                <View style={styles.remStatRow}>
                  <View style={styles.remStatBox}>
                    <Text style={styles.remStatNum}>{withRem.length}</Text>
                    <Text style={styles.remStatLabel}>With reminder</Text>
                  </View>
                  <View style={styles.remStatBox}>
                    <Text style={[styles.remStatNum, { color: habits.length - withRem.length > 0 ? '#f59e0b' : '#10b981' }]}>
                      {habits.length - withRem.length}
                    </Text>
                    <Text style={styles.remStatLabel}>No reminder</Text>
                  </View>
                  <View style={styles.remStatBox}>
                    <Text style={[styles.remStatNum, { color: '#10b981' }]}>{coverage}%</Text>
                    <Text style={styles.remStatLabel}>Coverage</Text>
                  </View>
                </View>

                {/* Coverage bar */}
                <View style={[styles.perfBarBg, { marginBottom: 16 }]}>
                  <View style={[styles.perfBarFill, { width: `${coverage}%`, backgroundColor: '#10b981' }]} />
                </View>

                {/* Habit list */}
                {habits.length === 0 && (
                  <Text style={styles.emptyText}>Add disciplines in the Tracker tab first.</Text>
                )}
                {habits.length > 0 && withRem.length === 0 && (
                  <Text style={styles.emptyText}>No reminders set yet. Open a discipline in Tracker → Edit to add one.</Text>
                )}
                {sorted.map(h => {
                  const timeStr = `${String(h.r.hour).padStart(2,'0')}:${String(h.r.minute).padStart(2,'0')}`;
                  return (
                    <View key={h.id} style={styles.perfRow}>
                      <View style={styles.perfLeft}>
                        <View style={[styles.perfDot, { backgroundColor: h.color + '22' }]}>
                          <Ionicons name={h.icon} size={14} color={h.color} />
                        </View>
                        <Text style={styles.perfName} numberOfLines={1}>{h.name}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="notifications" size={12} color="#10b981" />
                        <Text style={[styles.perfPct, { color: '#059669' }]}>{timeStr}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })()}
        </Animated.View>

        <View style={{ height: 20 }} />
      </ScrollView>
    </SafeAreaView>
  );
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
    scroll: { paddingHorizontal: 20, paddingBottom: 40 },

    header:      { paddingTop: 20, paddingBottom: 24 },
    headerTitle: { fontSize: 28, fontWeight: '700', color: theme.text, letterSpacing: -0.5 },
    headerSub:   { fontSize: 13, color: theme.subtext, fontWeight: '500', marginTop: 4 },

    // 4-column single row
    statRow:   { flexDirection: 'row', gap: 8, marginBottom: 16 },
    statCard:  { ...card, flex: 1, paddingVertical: 14, paddingHorizontal: 6, alignItems: 'center' },
    statIcon:  { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
    statValue: { fontSize: 18, fontWeight: '800', color: theme.text, marginBottom: 3, letterSpacing: -0.3 },
    statLabel: { fontSize: 11, color: theme.subtext, fontWeight: '600', textAlign: 'center' },

    chartCard:   { ...card, padding: 20, marginBottom: 16 },
    heatCard:    { ...card, padding: 20, marginBottom: 16 },
    perfCard:    { ...card, padding: 20 },
    cardHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    cardHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveIndicator:   { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' },
    cardTitle:       { fontSize: 17, fontWeight: '700', color: theme.text },
    cardSub:         { fontSize: 12, color: theme.subtext },
    emptyText:   { fontSize: 14, color: theme.subtext, textAlign: 'center', paddingVertical: 16 },

    // Behavior insights
    insightRow:       { flexDirection: 'row', gap: 10, marginBottom: 16 },
    insightChip:      { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12 },
    insightChipText:  { flex: 1 },
    insightLabel:     { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
    insightValue:     { fontSize: 13, fontWeight: '700', marginTop: 2 },
    insightHabitRow:  { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.border },
    insightDot:       { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
    insightHabitText: { flex: 1 },
    insightHabitName: { fontSize: 14, fontWeight: '700', color: theme.text },
    insightHabitSub:  { fontSize: 11, color: theme.subtext, marginTop: 2 },

    perfRow:     { marginBottom: 18 },
    perfLeft:    { flexDirection: 'row', alignItems: 'center', marginBottom: 8, flex: 1 },
    perfDot:     { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
    perfName:    { fontSize: 14, fontWeight: '600', color: theme.text, flex: 1 },
    perfBarWrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    perfBarBg:   { flex: 1, height: 7, backgroundColor: theme.mutedBg, borderRadius: 4, overflow: 'hidden' },
    perfBarFill: { height: '100%', borderRadius: 4 },
    perfPct:     { fontSize: 13, fontWeight: '700', color: theme.text, width: 38, textAlign: 'right' },

    // Reminders overview
    remStatRow:   { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 14 },
    remStatBox:   { alignItems: 'center', gap: 2 },
    remStatNum:   { fontSize: 26, fontWeight: '800', color: theme.text },
    remStatLabel: { fontSize: 10, color: theme.subtext, fontWeight: '600', textTransform: 'uppercase' },
  });
}
