import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react-native';
import { usePortfolioStore } from '../state/usePortfolioStore';
import { THEME } from '../theme';
import {
  getMpinStorageStatus,
  isValidMpin,
  type MpinStorageStatus,
  sanitizeMpinInput,
  verifyMpin,
} from './secureStorage';

export interface SecurityGateProps {
  children: React.ReactNode;
}

const KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['C', '0', 'BACK'],
];

export function SecurityGate({
  children,
}: SecurityGateProps): React.JSX.Element {
  const { snapshot } = usePortfolioStore();
  const hasSnapshot = snapshot !== null;
  const mpinEnabled = Boolean(snapshot?.settings.mpinEnabled);
  const biometricEnabled = Boolean(snapshot?.settings.biometricEnabled);
  const lockRequired = mpinEnabled || biometricEnabled;

  const [isChecking, setIsChecking] = useState<boolean>(lockRequired);
  const [isLocked, setIsLocked] = useState<boolean>(lockRequired);
  const [mpinStatus, setMpinStatus] = useState<MpinStorageStatus>('ready');
  const [pinInput, setPinInput] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const mountedRef = useRef<boolean>(true);
  const initialEvaluatedRef = useRef<boolean>(false);
  const mpinEnabledRef = useRef<boolean>(mpinEnabled);
  mpinEnabledRef.current = mpinEnabled;
  const lockRequiredRef = useRef<boolean>(lockRequired);
  lockRequiredRef.current = lockRequired;
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const evaluateInitialLock = useCallback(async () => {
    if (!lockRequiredRef.current) {
      if (mountedRef.current) {
        setIsChecking(false);
        setIsLocked(false);
      }
      return;
    }

    if (mountedRef.current) {
      setIsChecking(true);
    }

    const status: MpinStorageStatus = mpinEnabledRef.current
      ? await getMpinStorageStatus()
      : 'missing';
    if (!mountedRef.current || !lockRequiredRef.current) {
      return;
    }

    setMpinStatus(status);
    // Fail closed whenever MPIN or Biometric lock is enabled, even if SecureStore is missing/unavailable.
    setIsLocked(true);
    setIsChecking(false);
  }, []);

  useEffect(() => {
    if (!hasSnapshot) {
      return;
    }

    if (!initialEvaluatedRef.current) {
      initialEvaluatedRef.current = true;
      if (lockRequired) {
        void evaluateInitialLock();
      } else {
        setIsChecking(false);
        setIsLocked(false);
      }
      return;
    }

    if (!lockRequired) {
      setIsChecking(false);
      setIsLocked(false);
      setPinInput('');
      setErrorMessage(null);
    }
  }, [evaluateInitialLock, hasSnapshot, lockRequired]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        const previousState = appStateRef.current;
        appStateRef.current = nextState;

        if (
          lockRequiredRef.current &&
          (previousState === 'background' || previousState === 'inactive') &&
          nextState === 'active'
        ) {
          // Fail closed synchronously on resume; check SecureStore status asynchronously for UI messaging.
          setIsLocked(true);
          setPinInput('');
          setErrorMessage(null);
          if (mpinEnabledRef.current) {
            void getMpinStorageStatus().then((status) => {
              if (mountedRef.current && lockRequiredRef.current) {
                setMpinStatus(status);
              }
            });
          } else {
            setMpinStatus('missing');
          }
        }
      },
    );

    return () => {
      subscription?.remove?.();
    };
  }, []);

  const handlePinChange = (raw: string) => {
    setPinInput(sanitizeMpinInput(raw));
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleKeypadPress = (key: string) => {
    if (isVerifying) {
      return;
    }
    if (errorMessage) {
      setErrorMessage(null);
    }
    if (key === 'C') {
      setPinInput('');
      return;
    }
    if (key === 'BACK') {
      setPinInput((prev) => prev.slice(0, -1));
      return;
    }
    setPinInput((prev) => sanitizeMpinInput(`${prev}${key}`));
  };

  const handleVerifyPin = async () => {
    if (isVerifying) {
      return;
    }
    if (!mpinEnabled) {
      setErrorMessage('MPIN lock is not enabled. Use Biometric to unlock.');
      return;
    }
    const status = await getMpinStorageStatus();
    if (!mountedRef.current) {
      return;
    }
    setMpinStatus(status);
    if (status === 'unavailable') {
      setErrorMessage(
        biometricEnabled
          ? 'Secure storage unavailable. Use Biometric to unlock.'
          : 'Secure storage unavailable. Cannot verify MPIN.',
      );
      return;
    }
    if (status === 'missing') {
      setErrorMessage(
        biometricEnabled
          ? 'Stored MPIN is missing. Use Biometric to unlock.'
          : 'Stored MPIN is missing from secure storage.',
      );
      return;
    }
    if (!isValidMpin(pinInput)) {
      setErrorMessage('Invalid MPIN');
      return;
    }

    setIsVerifying(true);
    try {
      const valid = await verifyMpin(pinInput);
      if (!mountedRef.current) {
        return;
      }
      if (valid) {
        setIsLocked(false);
        setPinInput('');
        setErrorMessage(null);
      } else {
        setErrorMessage('Invalid MPIN');
      }
    } finally {
      if (mountedRef.current) {
        setIsVerifying(false);
      }
    }
  };

  const handleBiometricUnlock = async () => {
    if (isVerifying) {
      return;
    }
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock RENTLY.',
        fallbackLabel: 'Use MPIN',
      });
      if (!mountedRef.current) {
        return;
      }
      if (result.success) {
        setIsLocked(false);
        setPinInput('');
        setErrorMessage(null);
      } else {
        setErrorMessage(
          mpinEnabled && mpinStatus === 'ready'
            ? 'Biometric verification cancelled. Enter MPIN.'
            : 'Biometric verification cancelled. Try again.',
        );
      }
    } catch {
      if (mountedRef.current) {
        setErrorMessage(
          mpinEnabled && mpinStatus === 'ready'
            ? 'Biometric authentication unavailable. Enter MPIN.'
            : 'Biometric authentication unavailable.',
        );
      }
    } finally {
      if (mountedRef.current) {
        setIsVerifying(false);
      }
    }
  };

  if (!lockRequired) {
    return <>{children}</>;
  }

  if (isChecking) {
    return (
      <View testID="security-gate-checking" style={styles.checkingContainer}>
        <ActivityIndicator size="large" color={THEME.colors.accentLime} />
      </View>
    );
  }

  if (!isLocked) {
    return <>{children}</>;
  }

  const mpinUnavailableMessage = !mpinEnabled
    ? 'Biometric lock is enabled. Tap Use Biometric to unlock.'
    : mpinStatus === 'unavailable'
      ? biometricEnabled
        ? 'Secure storage is unavailable on this device. Unlock with Biometric or restore device security.'
        : 'Secure storage is unavailable on this device. Unlock is blocked until secure storage is restored.'
      : mpinStatus === 'missing'
        ? biometricEnabled
          ? 'MPIN credential is missing from secure storage. Unlock with Biometric to reconfigure MPIN.'
          : 'MPIN credential is missing from secure storage. Clear app data or restore backup to recover access.'
        : null;

  return (
    <View testID="security-gate-lock" style={styles.lockContainer}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <Lock size={22} color={THEME.colors.accentLime} />
        </View>
        <Text style={styles.brand}>RENTLY.</Text>
        <Text style={styles.title}>Welcome Back</Text>
        <Text style={styles.subtitle}>
          {mpinEnabled ? 'Enter your MPIN to continue' : 'Verify identity to continue'}
        </Text>
      </View>

      {mpinUnavailableMessage ? (
        <View testID="security-gate-recovery-banner" style={styles.recoveryBanner}>
          <Text testID="security-gate-recovery-text" style={styles.recoveryText}>
            {mpinUnavailableMessage}
          </Text>
        </View>
      ) : null}

      {mpinEnabled ? (
        <>
          <View style={styles.pinDotsRow}>
            {[0, 1, 2, 3].map((idx) => (
              <View
                key={idx}
                style={[
                  styles.pinDot,
                  idx < pinInput.length && styles.pinDotFilled,
                ]}
              />
            ))}
          </View>

          <TextInput
            testID="security-mpin-input"
            style={styles.pinInput}
            value={pinInput}
            onChangeText={handlePinChange}
            placeholder="Enter 4-digit MPIN"
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            accessibilityLabel="MPIN"
          />
        </>
      ) : null}

      {errorMessage ? (
        <Text testID="security-gate-error" style={styles.errorText}>
          {errorMessage}
        </Text>
      ) : null}

      {mpinEnabled ? (
        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rowIdx) => (
            <View key={rowIdx} style={styles.keypadRow}>
              {row.map((key) => (
                <Pressable
                  key={key}
                  testID={`security-key-${key}`}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'BACK' ? 'Backspace' : key}
                  onPress={() => handleKeypadPress(key)}
                  style={styles.keypadButton}
                >
                  {key === 'BACK' ? (
                    <Delete size={18} color={THEME.colors.textPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.keypadButtonText,
                        key === 'C' && styles.keypadClearText,
                      ]}
                    >
                      {key}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.actions}>
        {mpinEnabled ? (
          <Pressable
            testID="login-with-mpin-button"
            accessibilityRole="button"
            disabled={isVerifying}
            onPress={() => void handleVerifyPin()}
            style={[styles.primaryButton, isVerifying && styles.buttonDisabled]}
          >
            <ShieldCheck size={16} color={THEME.colors.bgPhone} />
            <Text style={styles.primaryButtonText}>Login with MPIN</Text>
          </Pressable>
        ) : null}

        {biometricEnabled ? (
          <Pressable
            testID="use-biometric-button"
            accessibilityRole="button"
            disabled={isVerifying}
            onPress={() => void handleBiometricUnlock()}
            style={[styles.biometricButton, isVerifying && styles.buttonDisabled]}
          >
            <Fingerprint size={18} color={THEME.colors.accentLavender} />
            <Text style={styles.biometricButtonText}>Use Biometric</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  checkingContainer: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockContainer: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
    paddingHorizontal: THEME.spacing.xl,
    justifyContent: 'center',
    gap: THEME.spacing.lg,
  },
  header: {
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: THEME.radii.lg,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: THEME.spacing.xs,
  },
  brand: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    letterSpacing: 1.5,
    color: THEME.colors.accentLime,
  },
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 24,
    color: THEME.colors.textWhite,
  },
  subtitle: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  pinDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: THEME.spacing.md,
  },
  pinDot: {
    width: 12,
    height: 12,
    borderRadius: THEME.radii.full,
    borderWidth: 1.5,
    borderColor: THEME.colors.borderModal,
    backgroundColor: THEME.colors.bgSurface,
  },
  pinDotFilled: {
    backgroundColor: THEME.colors.accentLime,
    borderColor: THEME.colors.accentLime,
  },
  pinInput: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.lg,
    paddingVertical: THEME.spacing.md,
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
    textAlign: 'center',
    letterSpacing: 6,
    ...THEME.fonts.tabular,
  },
  errorText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentPink,
    textAlign: 'center',
  },
  recoveryBanner: {
    backgroundColor: THEME.colors.pinkPillBg,
    borderWidth: 1,
    borderColor: THEME.colors.accentPink,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
  },
  recoveryText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.accentPink,
    textAlign: 'center',
  },
  keypad: {
    gap: THEME.spacing.sm,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  keypadButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypadButtonText: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 18,
    color: THEME.colors.textPrimary,
  },
  keypadClearText: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
  },
  actions: {
    gap: THEME.spacing.sm,
  },
  primaryButton: {
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
  },
  primaryButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 14,
    color: THEME.colors.bgPhone,
  },
  biometricButton: {
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
  },
  biometricButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.accentLavender,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
