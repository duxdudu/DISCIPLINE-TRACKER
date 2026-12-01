import { useMemo } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { hapticSelect } from '../utils/haptics';
import {
  openExactAlarmSettings,
  requestBatteryOptimizationExemptionOnce,
  requestPermissions,
  sendTestNotification,
  showOemBatteryGuidance,
  shouldPromptExactAlarm,
} from '../utils/notifications';
import TextInput from './AppTextInput';

const ICONS = [
  { name: 'sunny',      color: '#f59e0b' },
  { name: 'book',       color: '#8b5cf6' },
  { name: 'fitness',    color: '#10b981' },
  { name: 'code-slash', color: '#3b82f6' },
  { name: 'leaf',       color: '#ec4899' },
  { name: 'water',      color: '#06b6d4' },
];

const FREQ_OPTIONS = [
  { key: 'daily',    label: 'Daily' },
  { key: 'weekdays', label: 'Weekdays' },
  { key: 'weekends', label: 'Weekends' },
  { key: 'custom',   label: 'Custom' },
];

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const CATEGORIES = [
  { key: 'all',         emoji: '✨', label: 'All' },
  { key: 'health',      emoji: '💪', label: 'Health' },
  { key: 'work',        emoji: '💼', label: 'Work' },
  { key: 'personal',    emoji: '🏠', label: 'Personal' },
  { key: 'learning',    emoji: '📚', label: 'Learning' },
  { key: 'mindfulness', emoji: '🧘', label: 'Mind' },
  { key: 'fitness',     emoji: '🏃', label: 'Fitness' },
];

const TIME_PRESETS = [
  { label: 'Morning', emoji: '🌅', time: '07:00', h: 7,  m: 0 },
  { label: 'Noon',    emoji: '☀️',  time: '12:00', h: 12, m: 0 },
  { label: 'Evening', emoji: '🌆', time: '18:00', h: 18, m: 0 },
  { label: 'Night',   emoji: '🌙', time: '21:00', h: 21, m: 0 },
];

export const DEFAULT_REMINDER = { enabled: false, hour: 8, minute: 0 };

const DURATION_PRESETS = [
  { label: 'No limit', days: null },
  { label: '7 Days',   days: 7 },
  { label: '30 Days',  days: 30 },
  { label: '90 Days',  days: 90 },
];

function addDays(dateStr, n) {
  const date = new Date(dateStr);
  date.setDate(date.getDate() + n);
  return date.toISOString().split('T')[0];
}

export default function HabitFormModal({
  visible, onClose, onSave, title, saveLabel,
  name, onChangeName,
  icon, onChangeIcon,
  freqType, onChangeFreqType,
  customDays, onToggleCustomDay,
  category, onChangeCategory,
  dateRange, onChangeDateRange,
  reminder, onChangeReminder,
  theme,
}) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const today = new Date().toISOString().split('T')[0];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1, justifyContent: 'flex-end' }}
        >
          <View style={[styles.sheet, { maxHeight: '92%' }]}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{title}</Text>
              <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close-circle" size={28} color={theme.border} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.sheetInput}
                placeholder="Discipline name…"
                placeholderTextColor={theme.border}
                value={name}
                onChangeText={onChangeName}
                autoFocus
              />

              <Text style={styles.sheetLabel}>Choose icon</Text>
              <View style={styles.iconGrid}>
                {ICONS.map(item => (
                  <TouchableOpacity
                    key={item.name}
                    style={[
                      styles.iconOption,
                      { backgroundColor: item.color + '22' },
                      icon === item.name && { borderColor: item.color, borderWidth: 2.5 },
                    ]}
                    onPress={() => { hapticSelect(); onChangeIcon(item.name, item.color); }}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose ${item.name} icon`}
                    accessibilityState={{ selected: icon === item.name }}
                  >
                    <Ionicons name={item.name} size={26} color={item.color} />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sheetLabel}>Frequency</Text>
              <View style={styles.freqRow}>
                {FREQ_OPTIONS.map(option => (
                  <TouchableOpacity
                    key={option.key}
                    style={[styles.freqChip, freqType === option.key && styles.freqChipActive]}
                    onPress={() => { hapticSelect(); onChangeFreqType(option.key); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: freqType === option.key }}
                  >
                    <Text style={[styles.freqChipText, freqType === option.key && styles.freqChipTextActive]}>
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {freqType === 'custom' && (
                <View style={styles.dayGrid}>
                  {DAY_LABELS.map((day, index) => (
                    <TouchableOpacity
                      key={index}
                      style={[styles.dayChip, customDays.includes(index) && styles.dayChipActive]}
                      onPress={() => onToggleCustomDay(index)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: customDays.includes(index) }}
                      accessibilityLabel={`Toggle ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][index]}`}
                    >
                      <Text style={[styles.dayChipText, customDays.includes(index) && styles.dayChipTextActive]}>
                        {day}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <Text style={styles.sheetLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catPickerRow}>
                {CATEGORIES.filter(item => item.key !== 'all').map(item => (
                  <TouchableOpacity
                    key={item.key}
                    style={[styles.freqChip, category === item.key && styles.freqChipActive, { marginRight: 8 }]}
                    onPress={() => { hapticSelect(); onChangeCategory(item.key); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: category === item.key }}
                  >
                    <Text style={[styles.freqChipText, category === item.key && styles.freqChipTextActive]}>
                      {item.emoji} {item.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.sheetLabel}>Challenge Duration</Text>
              <View style={styles.freqRow}>
                {DURATION_PRESETS.map(option => {
                  const isActive = option.days === null
                    ? !dateRange
                    : dateRange && Math.round((new Date(dateRange.endDate) - new Date(dateRange.startDate)) / 86400000) === option.days - 1;
                  return (
                    <TouchableOpacity
                      key={String(option.days)}
                      style={[styles.freqChip, isActive && styles.freqChipActive]}
                      onPress={() => {
                        hapticSelect();
                        onChangeDateRange(option.days === null
                          ? null
                          : { startDate: today, endDate: addDays(today, option.days - 1) });
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: !!isActive }}
                    >
                      <Text style={[styles.freqChipText, isActive && styles.freqChipTextActive]}>
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {dateRange && (
                <View style={styles.drPreviewBox}>
                  <Ionicons name="calendar-outline" size={14} color="#10b981" />
                  <Text style={styles.drPreviewText}>
                    {dateRange.startDate}  →  {dateRange.endDate}
                  </Text>
                  <TouchableOpacity onPress={() => onChangeDateRange(null)} accessibilityRole="button" accessibilityLabel="Remove challenge duration">
                    <Ionicons name="close-circle" size={16} color={theme.border} />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.remindRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sheetLabel, { marginBottom: 2 }]}>Daily Reminder</Text>
                  <Text style={styles.remindSub}>Get notified at a fixed time each day</Text>
                </View>
                <TouchableOpacity
                  style={[styles.remindToggle, reminder?.enabled && styles.remindToggleOn]}
                  onPress={async () => {
                    const enabling = !reminder?.enabled;
                    if (enabling) {
                      const granted = await requestPermissions();
                      if (!granted) {
                        Alert.alert(
                          'Permission Required',
                          'Please allow notifications in your phone Settings to use discipline reminders.',
                        );
                        return;
                      }
                      requestBatteryOptimizationExemptionOnce().catch(() => {});
                      showOemBatteryGuidance().catch(() => {});
                      const needsExact = await shouldPromptExactAlarm();
                      if (needsExact) {
                        Alert.alert(
                          'One More Step',
                          'To make sure reminders fire exactly on time, please allow "Alarms & Reminders" on the next screen. Tap your app name and switch it ON.',
                          [
                            { text: 'Open Settings', onPress: () => openExactAlarmSettings() },
                            { text: 'Skip' },
                          ],
                        );
                      }
                    }
                    onChangeReminder({ ...(reminder || DEFAULT_REMINDER), enabled: enabling });
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !!reminder?.enabled }}
                  accessibilityLabel="Daily reminder"
                >
                  <Ionicons
                    name={reminder?.enabled ? 'notifications' : 'notifications-off-outline'}
                    size={18}
                    color={reminder?.enabled ? '#fff' : theme.subtext}
                  />
                  <Text style={[styles.remindToggleText, reminder?.enabled && { color: '#fff' }]}>
                    {reminder?.enabled ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              {reminder?.enabled && (
                <View style={styles.timePicker}>
                  <View style={styles.timePresets}>
                    {TIME_PRESETS.map(preset => {
                      const active = reminder.hour === preset.h && reminder.minute === preset.m;
                      return (
                        <TouchableOpacity
                          key={preset.label}
                          style={[styles.timePreset, active && styles.timePresetActive]}
                          onPress={() => { hapticSelect(); onChangeReminder({ ...reminder, hour: preset.h, minute: preset.m }); }}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={styles.timePresetEmoji}>{preset.emoji}</Text>
                          <Text style={[styles.timePresetLabel, active && styles.timePresetLabelActive]}>{preset.label}</Text>
                          <Text style={[styles.timePresetTime, active && styles.timePresetLabelActive]}>{preset.time}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TouchableOpacity
                    style={styles.testNotifBtn}
                    onPress={async () => {
                      const ok = await sendTestNotification();
                      if (ok) {
                        Alert.alert('Test Sent', 'Close the app or go to home screen — you will get a notification in 5 seconds.');
                      } else {
                        Alert.alert(
                          'Test Failed',
                          'Notification could not be sent. Please go to phone Settings → Apps → Discipline Tracker → Notifications and make sure they are enabled. On Android 12+, also check Settings → Apps → Special app access → Alarms & reminders.',
                          [
                            { text: 'Open Settings', onPress: () => openExactAlarmSettings() },
                            { text: 'OK' },
                          ],
                        );
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="notifications-outline" size={15} color="#10b981" />
                    <Text style={styles.testNotifBtnText}>Send Test (fires in 5 s)</Text>
                  </TouchableOpacity>

                  <View style={styles.timeCustom}>
                    <View style={styles.timeSpinner}>
                      <TouchableOpacity onPress={() => onChangeReminder({ ...reminder, hour: (reminder.hour + 1) % 24 })} style={styles.spinBtn}>
                        <Ionicons name="chevron-up" size={22} color="#10b981" />
                      </TouchableOpacity>
                      <Text style={[styles.spinValue, { color: theme.text }]}>{String(reminder.hour).padStart(2, '0')}</Text>
                      <TouchableOpacity onPress={() => onChangeReminder({ ...reminder, hour: (reminder.hour + 23) % 24 })} style={styles.spinBtn}>
                        <Ionicons name="chevron-down" size={22} color="#10b981" />
                      </TouchableOpacity>
                    </View>
                    <Text style={[styles.spinColon, { color: theme.text }]}>:</Text>
                    <View style={styles.timeSpinner}>
                      <TouchableOpacity onPress={() => onChangeReminder({ ...reminder, minute: (reminder.minute + 5) % 60 })} style={styles.spinBtn}>
                        <Ionicons name="chevron-up" size={22} color="#10b981" />
                      </TouchableOpacity>
                      <Text style={[styles.spinValue, { color: theme.text }]}>{String(reminder.minute).padStart(2, '0')}</Text>
                      <TouchableOpacity onPress={() => onChangeReminder({ ...reminder, minute: (reminder.minute + 55) % 60 })} style={styles.spinBtn}>
                        <Ionicons name="chevron-down" size={22} color="#10b981" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              )}

              <TouchableOpacity style={[styles.createBtn, { marginTop: 16, marginBottom: 8 }]} onPress={onSave}>
                <Text style={styles.createBtnText}>{saveLabel}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function makeStyles(theme) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: theme.overlay, justifyContent: 'flex-end' },
    sheet: { backgroundColor: theme.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 52 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
    sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 },
    sheetTitle: { fontSize: 22, fontWeight: '700', color: theme.text },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 14, borderWidth: 1.5, borderColor: theme.border, padding: 16, fontSize: 16, color: theme.text, marginBottom: 24 },
    sheetLabel: { fontSize: 13, fontWeight: '600', color: theme.subtext, marginBottom: 14 },
    iconGrid: { flexDirection: 'row', gap: 12, marginBottom: 28, flexWrap: 'wrap' },
    iconOption: { width: 56, height: 56, borderRadius: 16, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'transparent' },
    freqRow: { flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' },
    freqChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.mutedBg, borderWidth: 1.5, borderColor: 'transparent' },
    freqChipActive: { backgroundColor: '#d1fae5', borderColor: '#10b981' },
    freqChipText: { fontSize: 13, fontWeight: '600', color: theme.subtext },
    freqChipTextActive: { color: '#059669' },
    dayGrid: { flexDirection: 'row', gap: 8, marginBottom: 20, justifyContent: 'space-between' },
    dayChip: { width: 38, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.mutedBg, borderWidth: 1.5, borderColor: 'transparent' },
    dayChipActive: { backgroundColor: '#d1fae5', borderColor: '#10b981' },
    dayChipText: { fontSize: 13, fontWeight: '700', color: theme.subtext },
    dayChipTextActive: { color: '#059669' },
    catPickerRow: { gap: 8, paddingBottom: 4 },
    drPreviewBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.isDark ? '#052e16' : '#d1fae5', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
    drPreviewText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#16a34a' },
    remindRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, marginTop: 4 },
    remindSub: { fontSize: 11, color: theme.subtext, marginTop: 1 },
    remindToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: theme.mutedBg, borderWidth: 1.5, borderColor: 'transparent' },
    remindToggleOn: { backgroundColor: '#10b981', borderColor: '#059669' },
    remindToggleText: { fontSize: 13, fontWeight: '700', color: theme.subtext },
    timePicker: { backgroundColor: theme.isDark ? '#1a2e1f' : '#f0fdf4', borderRadius: 16, padding: 14, marginBottom: 16 },
    timePresets: { flexDirection: 'row', gap: 8, marginBottom: 14, justifyContent: 'space-between' },
    timePreset: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, gap: 3 },
    timePresetActive: { borderColor: '#10b981', backgroundColor: '#d1fae5' },
    timePresetEmoji: { fontSize: 16 },
    timePresetLabel: { fontSize: 10, fontWeight: '600', color: theme.subtext },
    timePresetLabelActive: { color: '#059669' },
    timePresetTime: { fontSize: 9, color: theme.subtext, fontWeight: '500' },
    timeCustom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    timeSpinner: { alignItems: 'center', gap: 4 },
    spinBtn: { padding: 6 },
    spinValue: { fontSize: 36, fontWeight: '800', minWidth: 56, textAlign: 'center', letterSpacing: 1 },
    spinColon: { fontSize: 32, fontWeight: '800', marginBottom: 8 },
    testNotifBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#10b981', marginBottom: 14 },
    testNotifBtnText: { fontSize: 13, color: '#10b981', fontWeight: '600' },
    createBtn: { backgroundColor: '#10b981', borderRadius: 14, height: 52, justifyContent: 'center', alignItems: 'center', shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
    createBtnText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  });
}
