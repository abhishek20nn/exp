import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { THEME } from '../theme';

export type ToastTone = 'lime' | 'lavender' | 'pink';

export interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ToastContextValue {
  toast: ToastState | null;
  showToast: (message: string, tone?: ToastTone) => void;
  dismissToast: () => void;
}

const TOAST_DURATION_MS = 2400;

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'lime') => {
      const trimmed = message.trim();
      if (!trimmed) {
        return;
      }

      clearTimer();
      sequenceRef.current += 1;
      setToast({
        id: sequenceRef.current,
        message: trimmed,
        tone,
      });

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setToast(null);
      }, TOAST_DURATION_MS);
    },
    [clearTimer],
  );

  useEffect(() => () => clearTimer(), [clearTimer]);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      showToast,
      dismissToast,
    }),
    [toast, showToast, dismissToast],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside a ToastProvider');
  }
  return ctx;
}

export function ToastBanner(): React.JSX.Element | null {
  const { toast } = useToast();
  const insets = useSafeAreaInsets();

  if (!toast) {
    return null;
  }

  const backgroundColor =
    toast.tone === 'lavender'
      ? THEME.colors.accentLavender
      : toast.tone === 'pink'
        ? THEME.colors.accentPink
        : THEME.colors.accentLime;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: insets.top + THEME.spacing.sm },
      ]}
    >
      <View
        testID="toast-banner"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.pill, { backgroundColor }]}
      >
        <Text
          testID="toast-banner-text"
          numberOfLines={2}
          style={styles.message}
        >
          {toast.message}
        </Text>
        <CheckCircle2 size={16} color={THEME.colors.bgPhone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: THEME.spacing.lg,
    right: THEME.spacing.lg,
    zIndex: 100,
    elevation: 16,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.card,
    paddingVertical: 10,
  },
  message: {
    flex: 1,
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
});
