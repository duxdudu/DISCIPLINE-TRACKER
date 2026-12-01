import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';

/**
 * Cross-platform confirmation dialog.
 * Works on iOS, Android, and Web (PWA).
 *
 * Props:
 *   visible    - boolean
 *   title      - string
 *   message    - string
 *   confirmText  - string (default: 'Delete')
 *   cancelText   - string (default: 'Cancel')
 *   onConfirm  - () => void
 *   onCancel   - () => void
 *   danger     - boolean (red confirm button)
 */
export default function ConfirmModal({
  visible,
  title = 'Are you sure?',
  message,
  confirmText = 'Delete',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  danger = true,
}) {
  const { theme } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: theme.card }]}>

          {/* Icon */}
          <View style={[styles.iconRing, { backgroundColor: danger ? '#fee2e2' : '#d1fae5' }]}>
            <Text style={styles.iconEmoji}>{danger ? '🗑️' : '✅'}</Text>
          </View>

          {/* Text */}
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
          {message && (
            <Text style={[styles.message, { color: theme.subtext }]}>{message}</Text>
          )}

          {/* Buttons */}
          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.btn, styles.cancelBtn, { backgroundColor: theme.mutedBg }]}
              onPress={onCancel}
              activeOpacity={0.8}
            >
              <Text style={[styles.btnText, { color: theme.text }]}>{cancelText}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btn, danger ? styles.dangerBtn : styles.confirmBtn]}
              onPress={onConfirm}
              activeOpacity={0.8}
            >
              <Text style={[styles.btnText, styles.confirmBtnText]}>{confirmText}</Text>
            </TouchableOpacity>
          </View>

        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 12,
  },
  iconRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  iconEmoji: { fontSize: 32 },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  message: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 4,
  },
  btn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtn: {},
  dangerBtn:  { backgroundColor: '#ef4444' },
  confirmBtn: { backgroundColor: '#10b981' },
  btnText:    { fontSize: 15, fontWeight: '700' },
  confirmBtnText: { color: '#fff' },
});
