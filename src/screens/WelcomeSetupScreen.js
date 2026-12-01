import { useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../config/supabase';
import TextInput from '../components/AppTextInput';

const FOCUS_AREAS = [
  { key: 'health', label: 'Health & energy', icon: 'heart-outline', color: '#ef6a62' },
  { key: 'fitness', label: 'Fitness', icon: 'fitness-outline', color: '#f59e0b' },
  { key: 'learning', label: 'Learning', icon: 'book-outline', color: '#8b5cf6' },
  { key: 'mindfulness', label: 'Mindfulness', icon: 'leaf-outline', color: '#10b981' },
  { key: 'focus', label: 'Work & focus', icon: 'flash-outline', color: '#3b82f6' },
  { key: 'growth', label: 'Personal growth', icon: 'trending-up-outline', color: '#ec4899' },
];

const REMINDER_TIMES = [
  { key: 'morning', label: 'Morning', detail: 'Start the day strong', icon: 'sunny-outline' },
  { key: 'afternoon', label: 'Afternoon', detail: 'A midday check-in', icon: 'partly-sunny-outline' },
  { key: 'evening', label: 'Evening', detail: 'Wind down and reflect', icon: 'moon-outline' },
  { key: 'none', label: 'No preference', detail: 'I’ll decide later', icon: 'remove-circle-outline' },
];

const STEPS = [
  {
    eyebrow: 'YOUR PROFILE',
    title: 'What should we call you?',
    description: 'A name makes your daily check-ins feel a little more personal.',
    icon: 'person',
    tint: '#dcfce7',
    iconColor: '#16a34a',
  },
  {
    eyebrow: 'YOUR DIRECTION',
    title: 'What would you like to work on?',
    description: 'Choose any areas that matter to you. You can change these anytime.',
    icon: 'compass',
    tint: '#ede9fe',
    iconColor: '#7c3aed',
  },
  {
    eyebrow: 'YOUR RHYTHM',
    title: 'When is a good time to check in?',
    description: 'This helps us suggest a routine that fits your day. No notifications are enabled.',
    icon: 'time',
    tint: '#ffedd5',
    iconColor: '#ea580c',
  },
];

export default function WelcomeSetupScreen({ user, onComplete }) {
  const { theme } = useTheme();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(user?.user_metadata?.full_name || '');
  const [focusAreas, setFocusAreas] = useState([]);
  const [reminderTime, setReminderTime] = useState('none');
  const [saving, setSaving] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const fade = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const currentStep = STEPS[step];

  const changeStep = (nextStep) => {
    if (animating || saving || nextStep < 0 || nextStep >= STEPS.length) return;
    setAnimating(true);
    Animated.timing(fade, {
      toValue: 0,
      duration: 130,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) {
        setAnimating(false);
        return;
      }
      setStep(nextStep);
      translateY.setValue(12);
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, friction: 8, tension: 55, useNativeDriver: true }),
      ]).start(() => setAnimating(false));
    });
  };

  const toggleFocus = (key) => {
    setFocusAreas((selected) => (
      selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key]
    ));
  };

  const finishSetup = async () => {
    if (saving) return;
    setSaving(true);
    setErrorMessage('');
    try {
      const profile = {
        habitflow_onboarding_complete: true,
        habitflow_setup: {
          focus_areas: focusAreas,
          reminder_time: reminderTime,
          completed_at: new Date().toISOString(),
        },
      };
      if (name.trim()) profile.full_name = name.trim();

      const { error } = await supabase.auth.updateUser({ data: profile });
      if (error) throw error;
      onComplete?.();
    } catch (error) {
      console.error('Could not save onboarding preferences:', error);
      setErrorMessage('We couldn’t save your preferences. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleNext = () => {
    if (step < STEPS.length - 1) {
      changeStep(step + 1);
    } else {
      finishSetup();
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.container}>
            <View style={styles.header}>
              <View style={styles.brand}>
                <View style={[styles.brandMark, { backgroundColor: theme.primary }]}>
                  <Ionicons name="checkmark" size={17} color="#fff" />
                </View>
                <Text style={[styles.brandName, { color: theme.text }]}>Discipline Tracker</Text>
              </View>
              <TouchableOpacity
                onPress={finishSetup}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Skip setup"
                style={styles.skipButton}
              >
                <Text style={[styles.skipText, { color: theme.subtext }]}>Skip</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.progressRow}>
              {STEPS.map((item, index) => (
                <View
                  key={item.eyebrow}
                  style={[
                    styles.progressSegment,
                    { backgroundColor: index <= step ? theme.primary : theme.border },
                  ]}
                />
              ))}
            </View>
            <Text style={[styles.stepCount, { color: theme.subtext }]}>STEP {step + 1} OF {STEPS.length}</Text>

            <Animated.View style={{ opacity: fade, transform: [{ translateY }] }}>
              <View style={[styles.hero, { backgroundColor: currentStep.tint }]}>
                <View style={[styles.heroHalo, styles.heroHaloOne]} />
                <View style={[styles.heroHalo, styles.heroHaloTwo]} />
                <View style={[styles.heroBadge, { backgroundColor: theme.card }]}>
                  <Ionicons name={currentStep.icon} size={48} color={currentStep.iconColor} />
                </View>
                <View style={[styles.floatingBadge, styles.floatingBadgeTop, { backgroundColor: theme.card }]}>
                  <Ionicons name="sparkles" size={18} color="#f59e0b" />
                </View>
                <View style={[styles.floatingBadge, styles.floatingBadgeBottom, { backgroundColor: theme.card }]}>
                  <Ionicons name="checkmark-circle" size={21} color={theme.primary} />
                </View>
                <View style={[styles.heroPill, { backgroundColor: theme.card }]}>
                  <Text style={[styles.heroPillText, { color: theme.text }]}>
                    {step === 0 ? 'A fresh start' : step === 1 ? 'Your goals, your way' : 'Built around your day'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.eyebrow, { color: theme.primary }]}>{currentStep.eyebrow}</Text>
              <Text style={[styles.title, { color: theme.text }]}>{currentStep.title}</Text>
              <Text style={[styles.description, { color: theme.subtext }]}>{currentStep.description}</Text>

              {step === 0 && (
                <View style={styles.formGroup}>
                  <Text style={[styles.label, { color: theme.text }]}>Your name <Text style={{ color: theme.subtext, fontWeight: '400' }}>(optional)</Text></Text>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Alex"
                    placeholderTextColor={theme.subtext}
                    autoCapitalize="words"
                    autoCorrect={false}
                    maxLength={40}
                    returnKeyType="done"
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.card, borderColor: theme.border },
                    ]}
                  />
                </View>
              )}

              {step === 1 && (
                <View style={styles.focusGrid}>
                  {FOCUS_AREAS.map((area) => {
                    const selected = focusAreas.includes(area.key);
                    return (
                      <TouchableOpacity
                        key={area.key}
                        onPress={() => toggleFocus(area.key)}
                        activeOpacity={0.75}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        style={[
                          styles.focusCard,
                          {
                            backgroundColor: selected ? area.color + '16' : theme.card,
                            borderColor: selected ? area.color : theme.border,
                          },
                        ]}
                      >
                        <View style={[styles.focusIcon, { backgroundColor: area.color + '20' }]}>
                          <Ionicons name={area.icon} size={19} color={area.color} />
                        </View>
                        <Text style={[styles.focusLabel, { color: theme.text }]}>{area.label}</Text>
                        {selected && <Ionicons name="checkmark-circle" size={18} color={area.color} style={styles.focusCheck} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {step === 2 && (
                <View style={styles.reminderList}>
                  {REMINDER_TIMES.map((option) => {
                    const selected = reminderTime === option.key;
                    return (
                      <TouchableOpacity
                        key={option.key}
                        onPress={() => setReminderTime(option.key)}
                        activeOpacity={0.75}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        style={[
                          styles.reminderOption,
                          {
                            backgroundColor: selected ? theme.primary + '12' : theme.card,
                            borderColor: selected ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <View style={[styles.reminderIcon, { backgroundColor: selected ? theme.primary + '20' : theme.mutedBg }]}>
                          <Ionicons name={option.icon} size={20} color={selected ? theme.primary : theme.subtext} />
                        </View>
                        <View style={styles.reminderCopy}>
                          <Text style={[styles.reminderLabel, { color: theme.text }]}>{option.label}</Text>
                          <Text style={[styles.reminderDetail, { color: theme.subtext }]}>{option.detail}</Text>
                        </View>
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={20}
                          color={selected ? theme.primary : theme.border}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {!!errorMessage && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={18} color="#dc2626" />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              <Text style={[styles.privacyNote, { color: theme.subtext }]}>
                Your answers are optional, used to personalize Discipline Tracker, and can be changed later.
              </Text>
            </Animated.View>

            <View style={styles.footer}>
              {step > 0 ? (
                <TouchableOpacity
                  onPress={() => changeStep(step - 1)}
                  disabled={saving || animating}
                  style={[styles.backButton, { borderColor: theme.border }]}
                >
                  <Ionicons name="arrow-back" size={18} color={theme.text} />
                  <Text style={[styles.backText, { color: theme.text }]}>Back</Text>
                </TouchableOpacity>
              ) : <View style={styles.backPlaceholder} />}
              <TouchableOpacity
                onPress={handleNext}
                disabled={saving || animating}
                activeOpacity={0.85}
                style={[styles.nextButton, { backgroundColor: theme.primary, opacity: saving ? 0.7 : 1 }]}
              >
                <Text style={styles.nextText}>
                  {saving ? 'Saving…' : step === STEPS.length - 1 ? 'Finish setup' : 'Continue'}
                </Text>
                <Ionicons name={saving ? 'hourglass-outline' : step === STEPS.length - 1 ? 'checkmark' : 'arrow-forward'} size={18} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 10, paddingBottom: 20, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  skipButton: { paddingVertical: 8, paddingHorizontal: 10 },
  skipText: { fontSize: 14, fontWeight: '600' },
  progressRow: { flexDirection: 'row', gap: 7, marginBottom: 9 },
  progressSegment: { height: 4, flex: 1, borderRadius: 3 },
  stepCount: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginBottom: 13 },
  hero: { height: 166, borderRadius: 26, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 22 },
  heroHalo: { position: 'absolute', borderRadius: 100, borderWidth: 1, borderColor: 'rgba(255,255,255,0.65)' },
  heroHaloOne: { width: 150, height: 150 },
  heroHaloTwo: { width: 112, height: 112 },
  heroBadge: { width: 86, height: 86, borderRadius: 28, alignItems: 'center', justifyContent: 'center', shadowColor: '#0f172a', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 18, elevation: 5 },
  floatingBadge: { position: 'absolute', width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', shadowColor: '#0f172a', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 3 },
  floatingBadgeTop: { top: 31, right: '27%' },
  floatingBadgeBottom: { bottom: 35, left: '26%' },
  heroPill: { position: 'absolute', right: 18, bottom: 16, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20 },
  heroPillText: { fontSize: 10, fontWeight: '700' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 7 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, marginBottom: 8 },
  description: { fontSize: 14, lineHeight: 21, marginBottom: 18 },
  formGroup: { marginTop: 3 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { height: 52, borderWidth: 1, borderRadius: 15, paddingHorizontal: 15, fontSize: 15 },
  focusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  focusCard: { width: '48%', minHeight: 72, flexGrow: 1, flexBasis: '44%', borderRadius: 16, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 9 },
  focusIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  focusLabel: { flex: 1, fontSize: 12, fontWeight: '700' },
  focusCheck: { position: 'absolute', top: 6, right: 6 },
  reminderList: { gap: 9, marginTop: 1 },
  reminderOption: { minHeight: 62, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 15, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  reminderIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  reminderCopy: { flex: 1 },
  reminderLabel: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  reminderDetail: { fontSize: 11 },
  privacyNote: { fontSize: 11, lineHeight: 16, marginTop: 17 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 11, backgroundColor: '#fef2f2', borderRadius: 12 },
  errorText: { color: '#b91c1c', fontSize: 12, flex: 1, lineHeight: 17 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 'auto', paddingTop: 22 },
  backButton: { minWidth: 96, height: 50, borderWidth: 1, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  backText: { fontSize: 14, fontWeight: '700' },
  backPlaceholder: { minWidth: 96 },
  nextButton: { minWidth: 150, height: 50, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 20 },
  nextText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
