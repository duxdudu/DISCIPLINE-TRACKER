import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, Modal, TouchableOpacity, StyleSheet, Animated,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { hapticLight, hapticSuccess, hapticMedium } from '../utils/haptics';
import { addPomodoroSession } from '../utils/pomodoroStorage';

const WORK_MINS  = 25;
const BREAK_MINS = 5;
const WORK_SEC   = WORK_MINS  * 60;
const BREAK_SEC  = BREAK_MINS * 60;

const RING_R       = 88;
const RING_STROKE  = 10;
const RING_CIRCUMF = 2 * Math.PI * RING_R;
const SVG_SIZE     = (RING_R + RING_STROKE) * 2 + 4;

/**
 * Props:
 *  visible      — boolean
 *  onClose      — () => void
 *  theme        — theme object
 *  habitId      — optional string; links this session to a specific habit
 *  habitName    — optional string; displayed in the phase badge
 *  habitColor   — optional string; accent colour for the habit
 *  onSessionComplete — optional (habitId) => void; called when a work session finishes
 */
export default function PomodoroModal({
  visible, onClose, theme,
  habitId, habitName, habitColor,
  onSessionComplete,
}) {
  const [phase,    setPhase]    = useState('work');
  const [timeLeft, setTimeLeft] = useState(WORK_SEC);
  const [running,  setRunning]  = useState(false);
  const [sessions, setSessions] = useState(0);
  const intervalRef = useRef(null);

  const pulse     = useRef(new Animated.Value(1)).current;
  const pulseLoop = useRef(null);

  const startPulse = useCallback(() => {
    pulseLoop.current = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.04, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1,    duration: 900, useNativeDriver: true }),
      ])
    );
    pulseLoop.current.start();
  }, [pulse]);

  const stopPulse = useCallback(() => {
    pulseLoop.current?.stop();
    Animated.timing(pulse, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [pulse]);

  // Tick
  useEffect(() => {
    if (running) {
      startPulse();
      intervalRef.current = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(intervalRef.current);
            setRunning(false);
            stopPulse();
            if (phase === 'work') {
              hapticSuccess();
              // Persist the completed session
              addPomodoroSession(habitId || 'generic').catch(() => {});
              onSessionComplete?.(habitId || 'generic');
              setSessions(s => s + 1);
              setPhase('break');
              setTimeLeft(BREAK_SEC);
            } else {
              hapticSuccess();
              setPhase('work');
              setTimeLeft(WORK_SEC);
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      clearInterval(intervalRef.current);
      stopPulse();
    }
    return () => clearInterval(intervalRef.current);
  }, [running, phase, startPulse, stopPulse, habitId, onSessionComplete]);

  // Reset on close
  useEffect(() => {
    if (!visible) {
      clearInterval(intervalRef.current);
      setRunning(false);
      setPhase('work');
      setTimeLeft(WORK_SEC);
      setSessions(0);
      stopPulse();
    }
  }, [visible, stopPulse]);

  const handleStartPause = () => { hapticMedium(); setRunning(r => !r); };
  const handleReset = () => {
    hapticLight();
    clearInterval(intervalRef.current);
    setRunning(false); setPhase('work'); setTimeLeft(WORK_SEC);
  };
  const handleSkipBreak = () => {
    hapticLight();
    clearInterval(intervalRef.current);
    setRunning(false); setPhase('work'); setTimeLeft(WORK_SEC);
  };

  const duration   = phase === 'work' ? WORK_SEC : BREAK_SEC;
  const progress   = 1 - timeLeft / duration;
  const dashOffset = RING_CIRCUMF * (1 - progress);

  const mins = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const secs = String(timeLeft % 60).padStart(2, '0');

  const isWork    = phase === 'work';
  const ringColor = habitColor && isWork ? habitColor : (isWork ? '#10b981' : '#3b82f6');
  const bgColor   = isWork ? (habitColor ? habitColor + '22' : '#d1fae5') : '#dbeafe';

  const phaseLabel = habitName
    ? (isWork ? `${habitName} · Focus` : 'Short Break')
    : (isWork ? 'Focus Session' : 'Short Break');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: theme.card }]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: theme.text }]}>Pomodoro Timer</Text>
              {habitName && (
                <Text style={[styles.habitLink, { color: theme.subtext }]}>
                  Linked to · {habitName}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close-circle" size={28} color={theme.border} />
            </TouchableOpacity>
          </View>

          {/* Phase badge */}
          <View style={[styles.phaseBadge, { backgroundColor: bgColor }]}>
            <Text style={[styles.phaseText, { color: ringColor }]}>{phaseLabel}</Text>
          </View>

          {/* SVG ring */}
          <Animated.View style={[styles.ringWrap, { transform: [{ scale: pulse }] }]}>
            <Svg width={SVG_SIZE} height={SVG_SIZE}>
              <Circle cx={SVG_SIZE/2} cy={SVG_SIZE/2} r={RING_R}
                stroke={theme.mutedBg} strokeWidth={RING_STROKE} fill="none" />
              <Circle cx={SVG_SIZE/2} cy={SVG_SIZE/2} r={RING_R}
                stroke={ringColor} strokeWidth={RING_STROKE} fill="none"
                strokeDasharray={RING_CIRCUMF} strokeDashoffset={dashOffset}
                strokeLinecap="round" rotation="-90"
                origin={`${SVG_SIZE/2}, ${SVG_SIZE/2}`} />
            </Svg>
            <View style={styles.timeOverlay}>
              <Text style={[styles.timeText, { color: theme.text }]}>{mins}:{secs}</Text>
              <Text style={[styles.timeLabel, { color: theme.subtext }]}>
                {running ? 'in progress' : timeLeft === duration ? 'ready' : 'paused'}
              </Text>
            </View>
          </Animated.View>

          {/* Session dots */}
          <View style={styles.sessionRow}>
            {Array.from({ length: Math.max(sessions, 4) }, (_, i) => (
              <View key={i} style={[styles.sessionDot,
                { backgroundColor: i < sessions ? ringColor : theme.mutedBg }]} />
            ))}
            <Text style={[styles.sessionLabel, { color: theme.subtext }]}>
              {sessions} {sessions === 1 ? 'session' : 'sessions'} done
            </Text>
          </View>

          {/* Controls */}
          <View style={styles.controls}>
            <TouchableOpacity style={[styles.ctrlBtn, { backgroundColor: theme.mutedBg }]} onPress={handleReset}>
              <Ionicons name="refresh" size={22} color={theme.subtext} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.playBtn, { backgroundColor: ringColor }]}
              onPress={handleStartPause} activeOpacity={0.8}>
              <Ionicons name={running ? 'pause' : 'play'} size={30} color="#fff"
                style={!running && { marginLeft: 3 }} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.ctrlBtn, { backgroundColor: theme.mutedBg }]}
              onPress={phase === 'break' ? handleSkipBreak : handleReset}>
              <Ionicons name={phase === 'break' ? 'play-skip-forward' : 'stop'} size={22} color={theme.subtext} />
            </TouchableOpacity>
          </View>

          {/* Info row */}
          <View style={[styles.infoRow, { backgroundColor: theme.mutedBg }]}>
            <View style={styles.infoItem}>
              <Text style={[styles.infoVal, { color: theme.text }]}>{WORK_MINS}</Text>
              <Text style={[styles.infoKey, { color: theme.subtext }]}>min focus</Text>
            </View>
            <View style={[styles.infoDivider, { backgroundColor: theme.border }]} />
            <View style={styles.infoItem}>
              <Text style={[styles.infoVal, { color: theme.text }]}>{BREAK_MINS}</Text>
              <Text style={[styles.infoKey, { color: theme.subtext }]}>min break</Text>
            </View>
            <View style={[styles.infoDivider, { backgroundColor: theme.border }]} />
            <View style={styles.infoItem}>
              <Text style={[styles.infoVal, { color: theme.text }]}>{sessions}</Text>
              <Text style={[styles.infoKey, { color: theme.subtext }]}>done today</Text>
            </View>
          </View>

        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay:      { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet:        { borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 24, paddingBottom: 48, paddingTop: 12 },
  handle:       { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  header:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  title:        { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  habitLink:    { fontSize: 11, fontWeight: '500', marginTop: 3 },
  phaseBadge:   { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 6, borderRadius: 20, marginBottom: 20 },
  phaseText:    { fontSize: 13, fontWeight: '700', letterSpacing: 0.3 },
  ringWrap:     { alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 20 },
  timeOverlay:  { position: 'absolute', alignItems: 'center' },
  timeText:     { fontSize: 48, fontWeight: '800', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  timeLabel:    { fontSize: 12, fontWeight: '500', marginTop: 2 },
  sessionRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 24 },
  sessionDot:   { width: 8, height: 8, borderRadius: 4 },
  sessionLabel: { fontSize: 12, fontWeight: '500', marginLeft: 4 },
  controls:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, marginBottom: 28 },
  ctrlBtn:      { width: 52, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
  playBtn:      { width: 72, height: 72, borderRadius: 36, justifyContent: 'center', alignItems: 'center', shadowColor: '#10b981', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  infoRow:      { flexDirection: 'row', borderRadius: 16, padding: 16 },
  infoItem:     { flex: 1, alignItems: 'center' },
  infoVal:      { fontSize: 20, fontWeight: '800' },
  infoKey:      { fontSize: 11, fontWeight: '500', marginTop: 2 },
  infoDivider:  { width: 1, marginHorizontal: 8 },
});
