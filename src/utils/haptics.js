import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Safe wrapper — silently no-ops on web or if haptics unavailable
const safe = (fn) => (...args) => {
  if (Platform.OS === 'web') return;
  fn(...args).catch(() => {});
};

/** Light tap — icon picks, chip selections */
export const hapticLight = safe(() =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
);

/** Medium tap — button presses */
export const hapticMedium = safe(() =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
);

/** Heavy tap — destructive actions */
export const hapticHeavy = safe(() =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
);

/** Success — habit completed, all done */
export const hapticSuccess = safe(() =>
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
);

/** Warning — skip, caution */
export const hapticWarning = safe(() =>
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
);

/** Error — failed action */
export const hapticError = safe(() =>
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
);

/** Selection change — toggling day chips, icon picks */
export const hapticSelect = safe(() => Haptics.selectionAsync());
