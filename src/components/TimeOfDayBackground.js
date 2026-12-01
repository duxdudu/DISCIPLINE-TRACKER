import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const { width: SCREEN_W } = Dimensions.get('window');

function getDayPhase(hour) {
  if (hour < 5 || hour >= 21) return 'night';
  if (hour < 11) return 'morning';
  if (hour < 17) return 'day';
  return 'evening';
}

function getPalette(phase, isDark) {
  const palettes = isDark
    ? {
        morning: { sky: '#193c38', body: '#f4d18c', rings: '#b7ded333', stars: 0.12, hill: '#245746', farHill: '#1d473e' },
        day: { sky: '#163b33', body: '#ffe08a', rings: '#b7ded333', stars: 0.05, hill: '#245746', farHill: '#1d473e' },
        evening: { sky: '#432d39', body: '#ffb17e', rings: '#f4d2c333', stars: 0.38, hill: '#593c46', farHill: '#453442' },
        night: { sky: '#1e2d49', body: '#d4e2ff', rings: '#c4d5ff38', stars: 0.82, hill: '#2a3b55', farHill: '#233249' },
      }
    : {
        morning: { sky: '#e5f5ee', body: '#f4c968', rings: '#4b9b7a30', stars: 0.12, hill: '#81c99c', farHill: '#45ad7b' },
        day: { sky: '#d9f1e7', body: '#ffd166', rings: '#4b9b7a30', stars: 0.05, hill: '#a4d39a', farHill: '#6db781' },
        evening: { sky: '#f8e2d7', body: '#f5a978', rings: '#b66d4e30', stars: 0.38, hill: '#d8a486', farHill: '#ba806f' },
        night: { sky: '#e3eaf5', body: '#9ebae8', rings: '#647a9c38', stars: 0.82, hill: '#aabbd1', farHill: '#899db9' },
      };
  return palettes[phase];
}

export default function TimeOfDayBackground({ theme, height = 270 }) {
  const [phase, setPhase] = useState(() => getDayPhase(new Date().getHours()));
  const motion = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const timer = setInterval(() => {
      setPhase(getDayPhase(new Date().getHours()));
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(motion, { toValue: 1, duration: 13000, useNativeDriver: true }),
        Animated.timing(motion, { toValue: 0, duration: 13000, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [motion]);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(orbit, { toValue: 1, duration: 26000, useNativeDriver: true }),
    );
    animation.start();
    return () => animation.stop();
  }, [orbit]);

  const palette = getPalette(phase, theme.isDark);
  const design = phase === 'morning' ? 'horizon' : phase === 'evening' ? 'garden' : 'orbit';
  const orbitRotation = orbit.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const driftX = motion.interpolate({ inputRange: [0, 1], outputRange: [-9, 12] });
  const driftY = motion.interpolate({ inputRange: [0, 1], outputRange: [8, -5] });
  const swayLeft = motion.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] });
  const swayRight = motion.interpolate({ inputRange: [0, 1], outputRange: ['4deg', '-4deg'] });
  const fireflyOpacity = motion.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] });
  const orbitSize = 156;
  const orbitCenterX = SCREEN_W * 0.82;
  const orbitCenterY = Math.min(82, height * 0.3);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height, overflow: 'hidden' }}
    >
      <Svg width={SCREEN_W} height={height} viewBox={`0 0 ${SCREEN_W} ${height}`}>
        <Defs>
          <LinearGradient id="timeOfDaySky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.sky} />
            <Stop offset="100%" stopColor={theme.bg} />
          </LinearGradient>
        </Defs>
        <Rect width={SCREEN_W} height={height} fill="url(#timeOfDaySky)" />

        {design === 'horizon' && (
          <>
            <G fill="#ffffff" opacity={theme.isDark ? 0.12 : 0.58}>
              <Ellipse cx={SCREEN_W * 0.3} cy={height * 0.3} rx="28" ry="7" />
              <Circle cx={SCREEN_W * 0.27} cy={height * 0.28} r="9" />
              <Circle cx={SCREEN_W * 0.31} cy={height * 0.26} r="11" />
              <Ellipse cx={SCREEN_W * 0.78} cy={height * 0.43} rx="25" ry="6" />
              <Circle cx={SCREEN_W * 0.77} cy={height * 0.41} r="8" />
            </G>
            <Path d={`M0 ${height * 0.73} Q${SCREEN_W * 0.24} ${height * 0.53} ${SCREEN_W * 0.52} ${height * 0.73} T${SCREEN_W} ${height * 0.68} V${height} H0Z`} fill={palette.hill} />
            <Path d={`M0 ${height * 0.84} Q${SCREEN_W * 0.3} ${height * 0.62} ${SCREEN_W * 0.58} ${height * 0.84} T${SCREEN_W} ${height * 0.78} V${height} H0Z`} fill={palette.farHill} />
          </>
        )}

        {design === 'orbit' && (
          <>
            <Circle cx={orbitCenterX} cy={orbitCenterY} r={72} fill="none" stroke={palette.rings} strokeWidth={1.2} />
            <Circle cx={orbitCenterX} cy={orbitCenterY} r={52} fill="none" stroke={palette.rings} strokeWidth={1} strokeDasharray="2 7" />
            <Circle cx={SCREEN_W * 0.64} cy={height * 0.22} r={2} fill="#ffffff" opacity={palette.stars} />
            <Circle cx={SCREEN_W * 0.94} cy={height * 0.49} r={2.5} fill="#ffffff" opacity={palette.stars} />
            <Circle cx={SCREEN_W * 0.71} cy={height * 0.57} r={1.8} fill="#ffffff" opacity={palette.stars} />
          </>
        )}

        {design === 'garden' && (
          <>
            <Circle cx={SCREEN_W * 0.78} cy={height * 0.3} r={21} fill={palette.body} opacity={0.65} />
            <Path d={`M0 ${height * 0.73} Q${SCREEN_W * 0.28} ${height * 0.53} ${SCREEN_W * 0.54} ${height * 0.74} T${SCREEN_W} ${height * 0.7} V${height} H0Z`} fill={palette.hill} />
            <Path d={`M0 ${height * 0.86} Q${SCREEN_W * 0.28} ${height * 0.68} ${SCREEN_W * 0.56} ${height * 0.87} T${SCREEN_W} ${height * 0.8} V${height} H0Z`} fill={palette.farHill} />
          </>
        )}
      </Svg>
      {design === 'horizon' && (
        <Animated.View style={{ position: 'absolute', left: SCREEN_W * 0.66 - 23, top: height * 0.49 - 23, transform: [{ translateX: driftX }, { translateY: driftY }] }}>
          <Svg width={46} height={46} viewBox="0 0 46 46">
            <Circle cx="23" cy="23" r="22" fill={palette.body} opacity={0.18} />
            <Circle cx="23" cy="23" r="13" fill={palette.body} />
          </Svg>
        </Animated.View>
      )}
      {design === 'orbit' && (
        <Animated.View
          style={{
            position: 'absolute',
            left: orbitCenterX - orbitSize / 2,
            top: orbitCenterY - orbitSize / 2,
            width: orbitSize,
            height: orbitSize,
            transform: [{ rotate: orbitRotation }],
          }}
        >
          <Svg width={orbitSize} height={orbitSize} viewBox={`0 0 ${orbitSize} ${orbitSize}`}>
            <Circle cx={orbitSize / 2} cy={7} r={15} fill={palette.body} opacity={0.2} />
            <Circle cx={orbitSize / 2} cy={7} r={8} fill={palette.body} />
            {phase === 'night' && (
              <Circle cx={orbitSize / 2 + 4} cy={4} r={6} fill={palette.sky} />
            )}
          </Svg>
        </Animated.View>
      )}
      {design === 'garden' && (
        <>
          <Animated.View style={{ position: 'absolute', left: SCREEN_W * 0.2, top: height * 0.48, transform: [{ rotate: swayLeft }] }}>
            <Svg width={72} height={112} viewBox="0 0 72 112">
              <Path d="M37 108 Q33 65 37 17" stroke={theme.isDark ? '#92cba4' : '#276f56'} strokeWidth="4" strokeLinecap="round" fill="none" />
              <Path d="M36 72 Q11 62 9 42 Q30 47 38 64 M36 50 Q53 35 62 16 Q41 22 34 43" fill={theme.isDark ? '#83b995' : '#397e5c'} />
            </Svg>
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: SCREEN_W * 0.69, top: height * 0.54, transform: [{ rotate: swayRight }] }}>
            <Svg width={65} height={96} viewBox="0 0 65 96">
              <Path d="M30 94 Q37 54 33 12" stroke={theme.isDark ? '#92cba4' : '#276f56'} strokeWidth="4" strokeLinecap="round" fill="none" />
              <Path d="M34 59 Q53 49 57 31 Q40 34 32 51 M34 43 Q18 31 12 13 Q31 17 37 36" fill={theme.isDark ? '#83b995' : '#397e5c'} />
            </Svg>
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: SCREEN_W * 0.42, top: height * 0.56, opacity: fireflyOpacity }}>
            <Svg width={8} height={8}><Circle cx="4" cy="4" r="3" fill={theme.isDark ? '#fde68a' : '#fff4a8'} /></Svg>
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: SCREEN_W * 0.86, top: height * 0.64, opacity: fireflyOpacity }}>
            <Svg width={8} height={8}><Circle cx="4" cy="4" r="3" fill={theme.isDark ? '#fde68a' : '#fff4a8'} /></Svg>
          </Animated.View>
        </>
      )}
    </View>
  );
}
