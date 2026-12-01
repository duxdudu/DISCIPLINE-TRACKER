import { useState, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Dimensions, Animated, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Rect, Path, G, Polygon, Ellipse } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import TimeOfDayBackground from '../components/TimeOfDayBackground';

const { width: W, height: H } = Dimensions.get('window');
const KEY = '@habitflow_onboarded';

const GREEN    = '#16a34a';
const GREEN_DK = '#15803d';

const SLIDES = [
  {
    key: 's1',
    title: 'Build Better Discipline',
    subtitle: 'Track daily disciplines and build routines that transform your life, one step at a time.',
    topBg:  GREEN,
    accent: GREEN_DK,
  },
  {
    key: 's2',
    title: 'Grow Your Streaks',
    subtitle: 'Stay consistent and watch your streaks grow. Every completed day fuels your momentum.',
    topBg:  GREEN,
    accent: GREEN_DK,
  },
  {
    key: 's3',
    title: 'Achieve Your Goals',
    subtitle: 'Set challenges, track real-time progress, and celebrate every milestone on your journey.',
    topBg:  GREEN,
    accent: GREEN_DK,
  },
];

// ─── Illustration 1: Calendar with colored checkboxes (matches logo) ──────────
function HabitListIllustration() {
  return (
    <Svg width={230} height={210} viewBox="0 0 230 210">
      <Circle cx="115" cy="105" r="95" fill="white" opacity="0.1" />
      <Circle cx="115" cy="105" r="72" fill="white" opacity="0.08" />

      {/* Card shadow */}
      <Rect x="44" y="24" width="142" height="162" rx="22" fill="rgba(0,0,0,0.18)" />
      {/* Card body */}
      <Rect x="40" y="20" width="142" height="162" rx="22" fill="white" />

      {/* Card header — logo red/coral */}
      <Rect x="40" y="20" width="142" height="44" rx="22" fill="#ef4444" />
      <Rect x="40" y="42" width="142" height="22" fill="#ef4444" />

      {/* Header rings (calendar binding) */}
      <Circle cx="76"  cy="22" r="6" fill="white" opacity="0.9" />
      <Circle cx="111" cy="22" r="6" fill="white" />
      <Circle cx="146" cy="22" r="6" fill="white" opacity="0.9" />

      {/* Row 1 — green checkbox */}
      <Rect x="55" y="77" width="22" height="22" rx="6" fill="#16a34a" />
      <Path d="M60 88 L64 93 L72 82" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Rect x="84" y="82" width="78" height="11" rx="5.5" fill="#dcfce7" />

      {/* Row 2 — green checkbox */}
      <Rect x="55" y="107" width="22" height="22" rx="6" fill="#16a34a" />
      <Path d="M60 118 L64 123 L72 112" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Rect x="84" y="112" width="62" height="11" rx="5.5" fill="#dcfce7" />

      {/* Row 3 — green checkbox */}
      <Rect x="55" y="137" width="22" height="22" rx="6" fill="#16a34a" />
      <Path d="M60 148 L64 153 L72 142" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Rect x="84" y="142" width="70" height="11" rx="5.5" fill="#dcfce7" />

      {/* Row 4 — unchecked */}
      <Rect x="55" y="164" width="22" height="22" rx="6" fill="none" stroke="#e5e7eb" strokeWidth="2.2" />
      <Rect x="84" y="169" width="52" height="11" rx="5.5" fill="#f3f4f6" />

      {/* Pencil (from logo) */}
      <Rect x="185" y="60" width="10" height="50" rx="5" fill="#fbbf24" transform="rotate(30, 185, 60)" />
      <Polygon points="195,100 205,115 185,108" fill="#f59e0b" />

      {/* Yellow star */}
      <Polygon points="202,18 204,25 211,25 205.5,29 207.5,36 202,32 196.5,36 198.5,29 193,25 200,25" fill="#fbbf24" />
      <Circle cx="24" cy="148" r="8" fill="white" opacity="0.25" />
    </Svg>
  );
}

// ─── Illustration 2: Streak Flame on Amber ───────────────────────────────────
function StreakIllustration() {
  return (
    <Svg width={230} height={210} viewBox="0 0 230 210">
      {/* Glow halos */}
      <Circle cx="115" cy="105" r="95" fill="white" opacity="0.1" />
      <Circle cx="115" cy="105" r="72" fill="white" opacity="0.08" />

      {/* Outer flame — white */}
      <Path
        d="M112 18 C112 18 142 58 142 88 C142 114 127 128 127 128 C131 110 120 102 120 102 C120 122 110 138 110 138 C110 138 90 122 90 104 C90 104 81 113 81 128 C81 128 72 115 79 94 C79 94 72 102 70 108 C70 108 65 84 84 64 C84 64 94 43 112 18 Z"
        fill="white"
        opacity="0.95"
      />
      {/* Inner flame — bright yellow */}
      <Path
        d="M112 52 C112 52 128 76 128 94 C128 110 120 118 120 118 C122 106 113 100 113 100 C113 115 108 126 108 126 C108 126 94 114 94 102 C94 102 87 110 87 120 C87 120 80 110 84 100 C84 100 92 76 112 52 Z"
        fill="#fde68a"
      />

      {/* Badge ring — white */}
      <Circle cx="158" cy="72" r="27" fill="white" opacity="0.95" />
      {/* Star inside badge — green */}
      <Polygon points="158,59 161,69 172,69 163.5,75.5 166.5,85.5 158,79.5 149.5,85.5 152.5,75.5 144,69 155,69" fill="#16a34a" />

      {/* Weekly progress dots */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <G key={i}>
          <Circle
            cx={44 + i * 20}
            cy="170"
            r="9.5"
            fill="white"
            opacity={i < 5 ? 0.95 : 0.28}
          />
          {i < 5 && (
            <Path
              d={`M${40.5 + i * 20} 170 L${44 + i * 20} 174 L${50.5 + i * 20} 165.5`}
              stroke="#16a34a"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}
        </G>
      ))}

      {/* Stars */}
      <Polygon points="184,42 186,48 192,48 187.5,51.5 189.5,57.5 184,54 178.5,57.5 180.5,51.5 176,48 182,48" fill="white" opacity="0.8" />
      <Polygon points="34,86 36,92 42,92 37.5,95.5 39.5,101.5 34,98 28.5,101.5 30.5,95.5 26,92 32,92" fill="white" opacity="0.55" />
    </Svg>
  );
}

// ─── Illustration 3: Trophy on Indigo ────────────────────────────────────────
function TrophyIllustration() {
  return (
    <Svg width={230} height={210} viewBox="0 0 230 210">
      {/* Glow halos */}
      <Circle cx="115" cy="105" r="95" fill="white" opacity="0.1" />
      <Circle cx="115" cy="105" r="72" fill="white" opacity="0.08" />

      {/* Base plate — logo yellow */}
      <Rect x="84" y="166" width="58" height="11" rx="5.5" fill="#fbbf24" />
      {/* Stand */}
      <Rect x="108" y="152" width="10" height="16" rx="5" fill="#fbbf24" />

      {/* Handles — logo green */}
      <Path d="M76 80 Q60 80 60 97 Q60 114 76 114" stroke="#22c55e" strokeWidth="12" fill="none" strokeLinecap="round" />
      <Path d="M150 80 Q166 80 166 97 Q166 114 150 114" stroke="#22c55e" strokeWidth="12" fill="none" strokeLinecap="round" />

      {/* Cup body — logo green */}
      <Path d="M76 64 L76 130 C76 146 93 153 113 153 C133 153 150 146 150 130 L150 64 Z" fill="#16a34a" />
      {/* Cup highlight */}
      <Path d="M78 66 L78 128 C78 143 94 150 113 150 C132 150 148 143 148 128 L148 66 Z" fill="#22c55e" opacity="0.75" />

      {/* Shine */}
      <Ellipse cx="97" cy="104" rx="6.5" ry="16" fill="white" opacity="0.28" transform="rotate(-12, 97, 104)" />

      {/* Center star */}
      <Polygon points="113,78 117,90 130,90 120,97.5 124,110 113,103 102,110 106,97.5 96,90 109,90" fill="white" opacity="0.95" />

      {/* Floating stars */}
      <Polygon points="50,50 53,58 61,58 55,63 57.5,71 50,66 42.5,71 45,63 39,58 47,58" fill="white" opacity="0.82" />
      <Polygon points="176,40 178,48 186,48 180.5,52.5 183,60 176,55.5 169,60 171.5,52.5 166,48 174,48" fill="white" opacity="0.75" />
      <Polygon points="177,134 179,140 185,140 180.5,143 182.5,149 177,146 171.5,149 173.5,143 169,140 175,140" fill="#fde68a" />
      <Polygon points="40,134 42,140 48,140 43.5,143 45.5,149 40,146 34.5,149 36.5,143 32,140 38,140" fill="#fde68a" opacity="0.85" />

      {/* Confetti */}
      <Rect x="42" y="74" width="13" height="7" rx="3.5" fill="#34d399" transform="rotate(35, 42, 74)" />
      <Rect x="162" y="68" width="13" height="7" rx="3.5" fill="#f59e0b" transform="rotate(-28, 162, 68)" />
      <Rect x="46" y="156" width="10" height="6" rx="3" fill="#ec4899" transform="rotate(22, 46, 156)" />
      <Rect x="158" y="160" width="10" height="6" rx="3" fill="#34d399" transform="rotate(-38, 158, 160)" />
    </Svg>
  );
}

const ILLUSTRATIONS = [HabitListIllustration, StreakIllustration, TrophyIllustration];

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function OnboardingScreen({ onDone }) {
  const { theme } = useTheme();
  const [index, setIndex] = useState(0);
  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const slide  = SLIDES[index];
  const Illu   = ILLUSTRATIONS[index];
  const isLast = index === SLIDES.length - 1;

  const animateToSlide = (newIndex) => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 0, duration: 130, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.9, duration: 130, useNativeDriver: true }),
    ]).start(() => {
      setIndex(newIndex);
      Animated.parallel([
        Animated.timing(fadeAnim,  { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 55, useNativeDriver: true }),
      ]).start();
    });
  };

  const handleNext = () => { if (isLast) finish(); else animateToSlide(index + 1); };
  const handleBack = () => { if (index > 0) animateToSlide(index - 1); };
  const finish = async () => { await AsyncStorage.setItem(KEY, 'true'); onDone(); };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <TimeOfDayBackground theme={theme} height={H * 0.7} />

      {/* ── Decorative background circles ── */}
      <View style={[styles.decor1, { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
      <View style={[styles.decor2, { backgroundColor: 'rgba(255,255,255,0.05)' }]} />

      {/* ── Skip button ── */}
      {!isLast && (
        <TouchableOpacity
          style={[styles.skipBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.4)' }]}
          onPress={finish}
          activeOpacity={0.75}
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      )}

      {/* ── Top colored section: logo + illustration ── */}
      <View style={styles.topSection}>
        <Image
          source={require('../../assets/disciplineTrackerLogo.png')}
          style={styles.logoImg}
          resizeMode="contain"
        />
        <Animated.View style={{ opacity: fadeAnim, transform: [{ scale: scaleAnim }] }}>
          <Illu />
        </Animated.View>
      </View>

      {/* ── Bottom white card ── */}
      <View style={styles.bottomCard}>
        <Animated.View style={{ opacity: fadeAnim }}>
          <Text style={[styles.title, { color: slide.accent }]}>{slide.title}</Text>
          <Text style={styles.subtitle}>{slide.subtitle}</Text>
        </Animated.View>

        {/* Progress dots */}
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                {
                  width: i === index ? 28 : 8,
                  backgroundColor: i === index ? slide.accent : slide.accent + '35',
                },
              ]}
            />
          ))}
        </View>

        {/* Navigation buttons */}
        <View style={styles.btnRow}>
          {index > 0 ? (
            <TouchableOpacity
              style={[styles.backBtn, { borderColor: slide.accent + '40' }]}
              onPress={handleBack}
              activeOpacity={0.75}
            >
              <Ionicons name="arrow-back" size={18} color={slide.accent} />
              <Text style={[styles.backBtnText, { color: slide.accent }]}>Back</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 90 }} />
          )}

          <TouchableOpacity
            style={[styles.nextBtn, { backgroundColor: slide.topBg, shadowColor: slide.topBg }]}
            onPress={handleNext}
            activeOpacity={0.85}
          >
            <Text style={styles.nextBtnText}>{isLast ? 'Get Started' : 'Next'}</Text>
            <Ionicons name={isLast ? 'rocket-outline' : 'arrow-forward'} size={18} color="white" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },

  // Decorative background bubbles
  decor1: { position: 'absolute', width: 320, height: 320, borderRadius: 160, top: -100, right: -80, zIndex: 0 },
  decor2: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: 60,  left: -80,  zIndex: 0 },

  // Skip button — white on colored bg
  skipBtn:  { position: 'absolute', top: 52, right: 20, zIndex: 10, paddingVertical: 8, paddingHorizontal: 18, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.22)' },
  skipText: { fontSize: 14, fontWeight: '700', color: 'white', letterSpacing: 0.3 },

  // Top colored section
  topSection: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 10, zIndex: 1 },
  logoImg:    { width: 90, height: 90, marginBottom: 10, borderRadius: 20 },

  // White bottom card
  bottomCard: {
    backgroundColor: 'white',
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    paddingHorizontal: 30,
    paddingTop: 36,
    paddingBottom: 36,
    zIndex: 2,
    // shadow above the card
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 16,
  },

  title:    { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginBottom: 12, textAlign: 'center' },
  subtitle: { fontSize: 14.5, color: '#6b7280', textAlign: 'center', lineHeight: 24, fontWeight: '400', marginBottom: 28 },

  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginBottom: 28 },
  dot:  { height: 8, borderRadius: 4 },

  btnRow:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn:     { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 13, paddingHorizontal: 22, borderRadius: 50, borderWidth: 1.5 },
  backBtnText: { fontSize: 14, fontWeight: '600' },

  nextBtn:     { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 15, paddingHorizontal: 32, borderRadius: 50, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.32, shadowRadius: 12, elevation: 6 },
  nextBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },
});
