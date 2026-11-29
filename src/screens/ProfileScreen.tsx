import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  Fingerprint,
  KeyRound,
  Palette,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../components/ToastBanner';
import {
  clearMpin,
  hasConfiguredMpin,
  isValidMpin,
  sanitizeMpinInput,
  saveMpin,
} from '../security/secureStorage';
import { usePortfolioStore } from '../state/usePortfolioStore';
import { THEME } from '../theme';
import type { AppSettings } from '../types/domain';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/;

export function ProfileScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { snapshot, saveSettings, isSubmitting, getLastError } =
    usePortfolioStore();
  const { showToast } = useToast();

  const settings = snapshot?.settings;
  const ownerName = settings?.ownerName ?? 'Arjun Khurana';
  const ownerInitials = settings?.ownerInitials ?? 'AK';
  const propertyCount = snapshot?.properties.length ?? 3;

  const [upiVpaInput, setUpiVpaInput] = useState<string>(
    settings?.upiVpa ?? 'arjun.khurana@okicici',
  );
  const [upiError, setUpiError] = useState<string | null>(null);
  const pendingUpiRef = useRef<string | null>(null);
  const upiInputRef = useRef<string>(upiVpaInput);
  upiInputRef.current = upiVpaInput;
  const hasEditedUpiRef = useRef<boolean>(false);
  const prevStoreUpiRef = useRef<string | undefined>(settings?.upiVpa);
  const lastDispatchedUpiRef = useRef<string | undefined>(settings?.upiVpa);
  const inFlightUpiSavesRef = useRef<number>(0);
  const upiSaveSeqRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const settingsUpiRef = useRef<string | undefined>(settings?.upiVpa);
  settingsUpiRef.current = settings?.upiVpa;
  const mpinEnabledRef = useRef<boolean>(Boolean(settings?.mpinEnabled));
  mpinEnabledRef.current = Boolean(settings?.mpinEnabled);
  const mpinDisableInFlightRef = useRef<number>(0);
  const mpinToggleSeqRef = useRef<number>(0);
  const biometricToggleSeqRef = useRef<number>(0);
  const saveSettingsRef = useRef(saveSettings);
  saveSettingsRef.current = saveSettings;

  useEffect(() => {
    mpinEnabledRef.current = Boolean(settings?.mpinEnabled);
  }, [settings?.mpinEnabled]);

  const [showMpinModal, setShowMpinModal] = useState<boolean>(false);
  const [mpinValue, setMpinValue] = useState<string>('');
  const [confirmMpinValue, setConfirmMpinValue] = useState<string>('');
  const [mpinError, setMpinError] = useState<string | null>(null);

  const [showTokensModal, setShowTokensModal] = useState<boolean>(false);

  const dispatchUpiSave = async (vpa: string): Promise<void> => {
    const seq = ++upiSaveSeqRef.current;
    inFlightUpiSavesRef.current += 1;
    lastDispatchedUpiRef.current = vpa;
    let saved: AppSettings | null = null;
    try {
      saved = await saveSettingsRef.current({ upiVpa: vpa });
    } finally {
      inFlightUpiSavesRef.current = Math.max(
        0,
        inFlightUpiSavesRef.current - 1,
      );
    }
    if (!mountedRef.current) {
      return;
    }
    if (saved) {
      if (
        inFlightUpiSavesRef.current === 0 &&
        pendingUpiRef.current === null &&
        upiInputRef.current.trim() === saved.upiVpa
      ) {
        hasEditedUpiRef.current = false;
        lastDispatchedUpiRef.current = saved.upiVpa;
        setUpiError(null);
      }
    } else if (seq === upiSaveSeqRef.current) {
      if (lastDispatchedUpiRef.current === vpa) {
        lastDispatchedUpiRef.current = undefined;
      }
      if (
        upiInputRef.current.trim() === vpa &&
        vpa !== settingsUpiRef.current
      ) {
        setUpiError('Failed to save UPI ID. Tap Save to retry.');
      }
    }
  };

  useEffect(() => {
    const nextStoreUpi = settings?.upiVpa;
    const prevStoreUpi = prevStoreUpiRef.current;
    prevStoreUpiRef.current = nextStoreUpi;

    if (nextStoreUpi === undefined) {
      return;
    }

    if (prevStoreUpi === undefined) {
      if (
        !hasEditedUpiRef.current &&
        inFlightUpiSavesRef.current === 0 &&
        pendingUpiRef.current === null
      ) {
        lastDispatchedUpiRef.current = nextStoreUpi;
        setUpiVpaInput(nextStoreUpi);
      }
      return;
    }

    if (inFlightUpiSavesRef.current > 0 || pendingUpiRef.current !== null) {
      return;
    }

    if (upiInputRef.current.trim() === nextStoreUpi) {
      hasEditedUpiRef.current = false;
      lastDispatchedUpiRef.current = nextStoreUpi;
      return;
    }

    if (!hasEditedUpiRef.current) {
      lastDispatchedUpiRef.current = nextStoreUpi;
      setUpiVpaInput(nextStoreUpi);
    }
  }, [settings?.upiVpa]);

  useEffect(() => {
    if (!isSubmitting && pendingUpiRef.current !== null) {
      const queued = pendingUpiRef.current;
      pendingUpiRef.current = null;
      if (queued !== settings?.upiVpa || inFlightUpiSavesRef.current > 0) {
        void dispatchUpiSave(queued);
      } else if (
        inFlightUpiSavesRef.current === 0 &&
        upiInputRef.current.trim() === queued
      ) {
        hasEditedUpiRef.current = false;
        lastDispatchedUpiRef.current = queued;
      }
    }
  }, [isSubmitting, settings?.upiVpa]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pendingUpiRef.current !== null) {
        const queued = pendingUpiRef.current;
        pendingUpiRef.current = null;
        if (queued !== settingsUpiRef.current || inFlightUpiSavesRef.current > 0) {
          void saveSettingsRef.current({ upiVpa: queued });
        }
      }
    };
  }, []);

  const handleUpiChange = (raw: string) => {
    hasEditedUpiRef.current = true;
    upiInputRef.current = raw;
    setUpiVpaInput(raw);
    const trimmed = raw.trim();
    if (UPI_VPA_REGEX.test(trimmed)) {
      setUpiError(null);
      const needsDispatch =
        trimmed !== lastDispatchedUpiRef.current &&
        !(
          inFlightUpiSavesRef.current === 0 &&
          pendingUpiRef.current === null &&
          trimmed === settingsUpiRef.current
        );
      if (needsDispatch) {
        if (isSubmitting) {
          pendingUpiRef.current = trimmed;
        } else {
          pendingUpiRef.current = null;
          void dispatchUpiSave(trimmed);
        }
      } else {
        pendingUpiRef.current = null;
        if (
          inFlightUpiSavesRef.current === 0 &&
          trimmed === settingsUpiRef.current
        ) {
          hasEditedUpiRef.current = false;
          lastDispatchedUpiRef.current = trimmed;
        }
      }
    } else {
      pendingUpiRef.current = null;
      lastDispatchedUpiRef.current = undefined;
      if (upiError) {
        setUpiError(null);
      }
    }
  };

  const handleSaveUpiPress = async () => {
    const trimmed = upiVpaInput.trim();
    if (!UPI_VPA_REGEX.test(trimmed)) {
      setUpiError('Enter a valid UPI ID (e.g. name@bank)');
      return;
    }
    setUpiError(null);
    pendingUpiRef.current = null;
    const seq = ++upiSaveSeqRef.current;
    inFlightUpiSavesRef.current += 1;
    lastDispatchedUpiRef.current = trimmed;
    let updated: AppSettings | null = null;
    try {
      updated = await saveSettingsRef.current({ upiVpa: trimmed });
    } finally {
      inFlightUpiSavesRef.current = Math.max(
        0,
        inFlightUpiSavesRef.current - 1,
      );
    }
    if (!mountedRef.current) {
      return;
    }
    if (updated) {
      if (
        inFlightUpiSavesRef.current === 0 &&
        pendingUpiRef.current === null &&
        upiInputRef.current.trim() === updated.upiVpa
      ) {
        hasEditedUpiRef.current = false;
        lastDispatchedUpiRef.current = updated.upiVpa;
      }
      showToast('UPI VPA updated');
    } else if (seq === upiSaveSeqRef.current) {
      if (lastDispatchedUpiRef.current === trimmed) {
        lastDispatchedUpiRef.current = undefined;
      }
      if (
        upiInputRef.current.trim() === trimmed &&
        trimmed !== settingsUpiRef.current
      ) {
        setUpiError('Failed to save UPI ID. Tap Save to retry.');
      }
    }
  };

  const handleTogglePreference = async (
    key: keyof Pick<
      AppSettings,
      'autoReminders' | 'expiryAlerts' | 'cloudBackup'
    >,
    value: boolean,
  ) => {
    const updated = await saveSettings({ [key]: value });
    if (updated && mountedRef.current) {
      showToast('Preference updated');
    }
  };

  const openMpinSetupModal = () => {
    setMpinValue('');
    setConfirmMpinValue('');
    setMpinError(null);
    setShowMpinModal(true);
  };

  const handleSaveMpin = async () => {
    if (!isValidMpin(mpinValue)) {
      setMpinError('MPIN must be 4 digits');
      return;
    }
    if (mpinValue !== confirmMpinValue) {
      setMpinError('MPINs do not match');
      return;
    }

    setMpinError(null);
    mpinToggleSeqRef.current += 1;
    const wasMpinEnabled = Boolean(settings?.mpinEnabled);
    const saved = await saveMpin(mpinValue);
    if (!saved) {
      if (mountedRef.current) {
        setMpinError('Secure storage unavailable');
      }
      return;
    }

    const updated = await saveSettings({ mpinEnabled: true });
    if (updated) {
      mpinEnabledRef.current = true;
      if (mountedRef.current) {
        setShowMpinModal(false);
        setMpinValue('');
        setConfirmMpinValue('');
        showToast('4-digit MPIN lock enabled');
      }
    } else {
      if (!wasMpinEnabled) {
        await clearMpin();
      }
      if (mountedRef.current) {
        setMpinError(
          getLastError() ?? 'Failed to save MPIN settings. Please try again.',
        );
      }
    }
  };

  const handleToggleMpinLock = async (nextValue: boolean) => {
    const seq = ++mpinToggleSeqRef.current;
    if (!nextValue) {
      mpinDisableInFlightRef.current += 1;
      try {
        const updated = await saveSettings({
          mpinEnabled: false,
          biometricEnabled: false,
        });
        if (updated) {
          mpinEnabledRef.current = false;
          if (mountedRef.current) {
            showToast('MPIN lock disabled');
          }
        } else if (mountedRef.current) {
          showToast(getLastError() ?? 'Failed to disable MPIN lock', 'pink');
        }
      } finally {
        mpinDisableInFlightRef.current = Math.max(
          0,
          mpinDisableInFlightRef.current - 1,
        );
      }
      return;
    }

    const configured = await hasConfiguredMpin();
    if (!mountedRef.current || seq !== mpinToggleSeqRef.current) {
      return;
    }
    if (!configured) {
      openMpinSetupModal();
      return;
    }

    const updated = await saveSettings({ mpinEnabled: true });
    if (!mountedRef.current || seq !== mpinToggleSeqRef.current) {
      return;
    }
    if (updated) {
      mpinEnabledRef.current = true;
      showToast('MPIN lock enabled');
    } else {
      showToast(getLastError() ?? 'Failed to enable MPIN lock', 'pink');
    }
  };

  const handleToggleBiometric = async (nextValue: boolean) => {
    const seq = ++biometricToggleSeqRef.current;
    if (!nextValue) {
      const updated = await saveSettings({ biometricEnabled: false });
      if (!mountedRef.current || seq !== biometricToggleSeqRef.current) {
        return;
      }
      if (updated) {
        showToast('Biometric unlock disabled');
      } else {
        showToast(getLastError() ?? 'Failed to disable biometric unlock', 'pink');
      }
      return;
    }

    if (!mpinEnabledRef.current || mpinDisableInFlightRef.current > 0) {
      showToast('Set up 4-digit MPIN before enabling Biometric Unlock', 'pink');
      return;
    }

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      if (!mountedRef.current || seq !== biometricToggleSeqRef.current) {
        return;
      }
      if (!mpinEnabledRef.current || mpinDisableInFlightRef.current > 0) {
        showToast(
          'Set up 4-digit MPIN before enabling Biometric Unlock',
          'pink',
        );
        return;
      }
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!mountedRef.current || seq !== biometricToggleSeqRef.current) {
        return;
      }
      if (!mpinEnabledRef.current || mpinDisableInFlightRef.current > 0) {
        showToast(
          'Set up 4-digit MPIN before enabling Biometric Unlock',
          'pink',
        );
        return;
      }
      if (!hasHardware || !isEnrolled) {
        showToast('Biometrics unavailable or not enrolled', 'pink');
        return;
      }
      const updated = await saveSettings({ biometricEnabled: true });
      if (!mountedRef.current || seq !== biometricToggleSeqRef.current) {
        return;
      }
      if (!mpinEnabledRef.current || mpinDisableInFlightRef.current > 0) {
        return;
      }
      if (updated) {
        showToast('Biometric unlock enabled');
      } else {
        showToast(getLastError() ?? 'Failed to enable biometric unlock', 'pink');
      }
    } catch {
      if (mountedRef.current && seq === biometricToggleSeqRef.current) {
        showToast('Biometrics unavailable on this device', 'pink');
      }
    }
  };

  const colorTokens = Object.entries(THEME.colors).filter(
    ([, val]) => typeof val === 'string',
  );
  const fontTokens = Object.entries(THEME.fonts).filter(
    ([, val]) => typeof val === 'string',
  );

  return (
    <ScrollView
      testID="profile-screen-scroll"
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + THEME.spacing.md,
          paddingBottom: 104 + insets.bottom,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{ownerInitials}</Text>
        </View>
        <View style={styles.ownerTextWrap}>
          <Text style={styles.ownerName}>{ownerName}</Text>
          <Text style={styles.ownerSubtitle}>
            Property Owner • {propertyCount} Buildings
          </Text>
        </View>
      </View>

      {/* Payment Settings */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <SlidersHorizontal size={15} color={THEME.colors.accentLavender} />
          <Text style={styles.sectionTitle}>Payment &amp; UPI VPA</Text>
        </View>

        <View style={styles.upiRow}>
          <TextInput
            testID="profile-upi-input"
            style={styles.upiInput}
            value={upiVpaInput}
            onChangeText={handleUpiChange}
            placeholder="name@bank"
            placeholderTextColor={THEME.colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            testID="profile-upi-save"
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={() => void handleSaveUpiPress()}
            style={styles.upiSaveButton}
          >
            <Text style={styles.upiSaveText}>Save</Text>
          </Pressable>
        </View>
        {upiError ? <Text style={styles.errorText}>{upiError}</Text> : null}
      </View>

      {/* Preferences & Automation — strict Switch indices 0, 1, 2 */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Preferences &amp; Automation</Text>

        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>
              Auto WhatsApp / SMS Rent Reminders
            </Text>
            <Text style={styles.switchSub}>Send 3 days before due date</Text>
          </View>
          <Switch
            testID="switch-auto-reminders"
            value={settings?.autoReminders ?? true}
            onValueChange={(val) =>
              void handleTogglePreference('autoReminders', val)
            }
            trackColor={{
              false: THEME.colors.toggleTrackOff,
              true: THEME.colors.accentLime,
            }}
            thumbColor={THEME.colors.textWhite}
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>Agreement Expiry Alerts</Text>
            <Text style={styles.switchSub}>Notify 30 days before lease end</Text>
          </View>
          <Switch
            testID="switch-expiry-alerts"
            value={settings?.expiryAlerts ?? true}
            onValueChange={(val) =>
              void handleTogglePreference('expiryAlerts', val)
            }
            trackColor={{
              false: THEME.colors.toggleTrackOff,
              true: THEME.colors.accentLime,
            }}
            thumbColor={THEME.colors.textWhite}
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>Encrypted Cloud Backup</Text>
            <Text style={styles.switchSub}>Daily sync of receipts &amp; KYC</Text>
          </View>
          <Switch
            testID="switch-cloud-backup"
            value={settings?.cloudBackup ?? true}
            onValueChange={(val) =>
              void handleTogglePreference('cloudBackup', val)
            }
            trackColor={{
              false: THEME.colors.toggleTrackOff,
              true: THEME.colors.accentLime,
            }}
            thumbColor={THEME.colors.textWhite}
          />
        </View>
      </View>

      {/* Security Settings — strict Switch indices 3 (mpin), 4 (biometric) */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Shield size={15} color={THEME.colors.accentLime} />
          <Text style={styles.sectionTitle}>Security &amp; App Lock</Text>
        </View>

        <Pressable
          testID="setup-mpin-button"
          accessibilityRole="button"
          onPress={openMpinSetupModal}
          style={styles.mpinSetupButton}
        >
          <KeyRound size={15} color={THEME.colors.bgPhone} />
          <Text style={styles.mpinSetupButtonText}>
            {settings?.mpinEnabled ? 'Change MPIN' : 'Set Up MPIN'}
          </Text>
        </Pressable>

        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>4-Digit MPIN Lock</Text>
            <Text style={styles.switchSub}>
              Require MPIN on launch and app resume
            </Text>
          </View>
          <Switch
            testID="switch-mpin-lock"
            value={settings?.mpinEnabled ?? false}
            onValueChange={(val) => void handleToggleMpinLock(val)}
            trackColor={{
              false: THEME.colors.toggleTrackOff,
              true: THEME.colors.accentLime,
            }}
            thumbColor={THEME.colors.textWhite}
          />
        </View>

        <View style={styles.divider} />

        <Pressable
          testID="biometric-unlock-row"
          accessibilityRole="button"
          onPress={() =>
            void handleToggleBiometric(!(settings?.biometricEnabled ?? false))
          }
          style={styles.switchRow}
        >
          <View style={styles.biometricLabelWrap}>
            <Fingerprint size={16} color={THEME.colors.accentLavender} />
            <View style={styles.switchTextWrap}>
              <Text style={styles.switchTitle}>Biometric Unlock</Text>
              <Text style={styles.switchSub}>
                Unlock using device fingerprint
              </Text>
            </View>
          </View>
          <Switch
            testID="switch-biometric-unlock"
            value={settings?.biometricEnabled ?? false}
            onValueChange={(val) => void handleToggleBiometric(val)}
            trackColor={{
              false: THEME.colors.toggleTrackOff,
              true: THEME.colors.accentLime,
            }}
            thumbColor={THEME.colors.textWhite}
          />
        </Pressable>
      </View>

      {/* Design System Inspector */}
      <Pressable
        testID="inspect-design-system-button"
        accessibilityRole="button"
        onPress={() => setShowTokensModal(true)}
        style={styles.inspectorButton}
      >
        <Palette size={16} color={THEME.colors.accentLavender} />
        <Text style={styles.inspectorButtonText}>
          Inspect Design System &amp; Tokens
        </Text>
      </Pressable>

      {/* MPIN Setup Modal */}
      <Modal
        visible={showMpinModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMpinModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View testID="mpin-setup-modal" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Configure 4-Digit MPIN</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => setShowMpinModal(false)}
                style={styles.closeButton}
              >
                <X size={16} color={THEME.colors.textSecondary} />
              </Pressable>
            </View>

            <TextInput
              testID="mpin-setup-input"
              style={styles.modalInput}
              value={mpinValue}
              onChangeText={(val) => {
                setMpinValue(sanitizeMpinInput(val));
                if (mpinError) setMpinError(null);
              }}
              placeholder="Enter 4-digit MPIN"
              placeholderTextColor={THEME.colors.textMuted}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
            />

            <TextInput
              testID="mpin-confirm-input"
              style={styles.modalInput}
              value={confirmMpinValue}
              onChangeText={(val) => {
                setConfirmMpinValue(sanitizeMpinInput(val));
                if (mpinError) setMpinError(null);
              }}
              placeholder="Confirm MPIN"
              placeholderTextColor={THEME.colors.textMuted}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
            />

            {mpinError ? (
              <Text testID="mpin-setup-error" style={styles.errorText}>
                {mpinError}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                testID="mpin-skip-button"
                accessibilityRole="button"
                onPress={() => setShowMpinModal(false)}
                style={styles.modalSkipButton}
              >
                <Text style={styles.modalSkipText}>Skip</Text>
              </Pressable>

              <Pressable
                testID="mpin-confirm-button"
                accessibilityRole="button"
                onPress={() => void handleSaveMpin()}
                style={styles.modalConfirmButton}
              >
                <Text style={styles.modalConfirmText}>Set MPIN</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Design System Token Inspector Modal */}
      <Modal
        visible={showTokensModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowTokensModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View testID="design-system-modal" style={styles.tokenModalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Design System &amp; Tokens</Text>
              <Pressable
                testID="modal-close-button"
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => setShowTokensModal(false)}
                style={styles.closeButton}
              >
                <X size={16} color={THEME.colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.tokenScroll}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.tokenSectionLabel}>Color Tokens</Text>
              <View style={styles.tokenList}>
                {colorTokens.map(([tokenName, tokenValue]) => (
                  <View key={tokenName} style={styles.tokenRow}>
                    <View
                      style={[
                        styles.colorSwatch,
                        { backgroundColor: tokenValue },
                      ]}
                    />
                    <Text style={styles.tokenName}>{tokenName}</Text>
                    <Text style={styles.tokenValue}>{tokenValue}</Text>
                  </View>
                ))}
              </View>

              <Text style={[styles.tokenSectionLabel, styles.tokenSectionGap]}>
                Typography Tokens
              </Text>
              <View style={styles.tokenList}>
                {fontTokens.map(([fontKey, fontFamily]) => (
                  <View key={fontKey} style={styles.tokenRow}>
                    <Text style={styles.tokenName}>{fontKey}</Text>
                    <Text style={styles.tokenValue}>{String(fontFamily)}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: THEME.spacing.lg,
    gap: THEME.spacing.card,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.md,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: THEME.radii.lg,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.bgPhone,
  },
  ownerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  ownerName: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
  },
  ownerSubtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  sectionCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  sectionTitle: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  upiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  upiInput: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  upiSaveButton: {
    minHeight: THEME.layout.minTouchTarget - 6,
    paddingHorizontal: THEME.spacing.md,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiSaveText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLime,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  biometricLabelWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  switchTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  switchTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  switchSub: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.borderSubtle,
  },
  mpinSetupButton: {
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
  },
  mpinSetupButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
  inspectorButton: {
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.lg,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.sm,
  },
  inspectorButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.accentLavender,
  },
  errorText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentPink,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: THEME.colors.backdrop,
    justifyContent: 'center',
    padding: THEME.spacing.lg,
  },
  modalCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderModal,
    borderRadius: THEME.radii.xl,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  tokenModalCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderModal,
    borderRadius: THEME.radii.xl,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalInput: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.md,
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 15,
    color: THEME.colors.textWhite,
    letterSpacing: 4,
    ...THEME.fonts.tabular,
  },
  modalActions: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  modalSkipButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSkipText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  modalConfirmButton: {
    flex: 1.5,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
  tokenScroll: {
    flexGrow: 0,
  },
  tokenSectionLabel: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: THEME.colors.accentLavender,
    marginBottom: THEME.spacing.sm,
  },
  tokenSectionGap: {
    marginTop: THEME.spacing.lg,
  },
  tokenList: {
    gap: THEME.spacing.sm,
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    borderRadius: THEME.radii.sm,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
  },
  colorSwatch: {
    width: 18,
    height: 18,
    borderRadius: THEME.radii.xs,
    borderWidth: 1,
    borderColor: THEME.colors.borderModal,
  },
  tokenName: {
    flex: 1,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textPrimary,
  },
  tokenValue: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
});
