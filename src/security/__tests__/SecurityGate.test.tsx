import React from 'react';
import { AppState, type AppStateStatus, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastBanner, ToastProvider } from '../../components/ToastBanner';
import {
  initializeDatabase,
  resetDatabaseForTesting,
  type SQLiteDatabaseAdapter,
} from '../../db/database';
import { updateAppSettings } from '../../db/repository';
import { SEED_REFERENCE_NOW } from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import { ProfileScreen } from '../../screens/ProfileScreen';
import { PortfolioProvider, usePortfolioStore } from '../../state/usePortfolioStore';
import { SecurityGate } from '../SecurityGate';
import {
  clearMpin,
  hasConfiguredMpin,
  isValidMpin,
  MPIN_STORAGE_KEY,
  sanitizeMpinInput,
  saveMpin,
  sha256Hex,
  verifyMpin,
} from '../secureStorage';

jest.setTimeout(15000);

const mockSecureStoreMap = new Map<string, string>();
let mockSecureStoreAvailable = true;

jest.mock('expo-secure-store', () => ({
  isAvailableAsync: jest.fn(async () => mockSecureStoreAvailable),
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreMap.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreMap.set(key, String(value));
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreMap.delete(key);
  }),
}));

let mockBiometricAuthResult: { success: boolean; error?: string } = {
  success: true,
};

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  authenticateAsync: jest.fn(async () => mockBiometricAuthResult),
}));

function ReadyGate({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element | null {
  const { snapshot } = usePortfolioStore();
  if (!snapshot) {
    return null;
  }
  return <>{children}</>;
}

describe('secureStorage & SecurityGate', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    mockSecureStoreMap.clear();
    mockSecureStoreAvailable = true;
    mockBiometricAuthResult = { success: true };
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
    await initializeDatabase(db);
  });

  afterEach(async () => {
    if (activeRender) {
      await activeRender.unmount();
      activeRender = null;
    }
    await resetDatabaseForTesting();
  });

  it('computes standard SHA-256 digest and stores salted non-plaintext MPIN', async () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sanitizeMpinInput('1a2b3c4d5')).toBe('1234');
    expect(isValidMpin('1234')).toBe(true);
    expect(isValidMpin('123')).toBe(false);

    await expect(saveMpin('12')).rejects.toThrow('MPIN must be exactly 4 digits');

    const saved = await saveMpin('1234');
    expect(saved).toBe(true);
    expect(await hasConfiguredMpin()).toBe(true);

    const storedValue = mockSecureStoreMap.get(MPIN_STORAGE_KEY) ?? '';
    expect(storedValue).toMatch(/^v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(storedValue).not.toContain('1234');

    expect(await verifyMpin('1234')).toBe(true);
    expect(await verifyMpin('9999')).toBe(false);

    await clearMpin();
    expect(await hasConfiguredMpin()).toBe(false);
  });

  it('passes through directly when mpinEnabled is false', async () => {
    const r = await render(
      <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
        <ToastProvider>
          <ReadyGate>
            <SecurityGate>
              <Text>PROTECTED_PORTFOLIO</Text>
            </SecurityGate>
          </ReadyGate>
        </ToastProvider>
      </PortfolioProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('PROTECTED_PORTFOLIO')).toBeTruthy();
    });
    expect(r.queryByText('Welcome Back')).toBeNull();
  });

  it('locks when mpinEnabled is true, sanitizes digits, rejects wrong PIN, unlocks via keypad, and re-locks on AppState resume', async () => {
    let appStateListener: ((state: AppStateStatus) => void) | null = null;
    const addSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListener = handler as (state: AppStateStatus) => void;
        return { remove: jest.fn() };
      });

    try {
      await saveMpin('2580');
      const conn = await initializeDatabase(db);
      await updateAppSettings({ mpinEnabled: true, biometricEnabled: false }, conn);

      const r = await render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ReadyGate>
              <SecurityGate>
                <Text>PROTECTED_PORTFOLIO</Text>
              </SecurityGate>
            </ReadyGate>
          </ToastProvider>
        </PortfolioProvider>,
      );
      activeRender = r;

      await waitFor(() => {
        expect(r.getByText('Welcome Back')).toBeTruthy();
        expect(r.getByText('Enter your MPIN to continue')).toBeTruthy();
      });
      expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();

      await act(async () => {
        fireEvent.changeText(r.getByTestId('security-mpin-input'), '1a2b');
      });
      expect(r.getByDisplayValue('12')).toBeTruthy();

      await act(async () => {
        fireEvent.changeText(r.getByTestId('security-mpin-input'), '9999');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Login with MPIN'));
      });
      await waitFor(() => {
        expect(r.getByText('Invalid MPIN')).toBeTruthy();
        expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();
      });

      await act(async () => {
        fireEvent.press(r.getByTestId('security-key-C'));
        fireEvent.press(r.getByTestId('security-key-2'));
        fireEvent.press(r.getByTestId('security-key-5'));
        fireEvent.press(r.getByTestId('security-key-8'));
        fireEvent.press(r.getByTestId('security-key-0'));
      });

      await act(async () => {
        fireEvent.press(r.getByText('Login with MPIN'));
      });
      await waitFor(() => {
        expect(r.getByText('PROTECTED_PORTFOLIO')).toBeTruthy();
      });

      await act(async () => {
        appStateListener?.('background');
      });
      await act(async () => {
        appStateListener?.('active');
      });

      await waitFor(() => {
        expect(r.getByText('Welcome Back')).toBeTruthy();
        expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();
      });
    } finally {
      addSpy.mockRestore();
    }
  });

  it('handles biometric success and cancelled biometric fallback safely', async () => {
    await saveMpin('1234');
    const conn = await initializeDatabase(db);
    await updateAppSettings({ mpinEnabled: true, biometricEnabled: true }, conn);

    mockBiometricAuthResult = { success: false, error: 'user_cancel' };

    const r = await render(
      <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
        <ToastProvider>
          <ReadyGate>
            <SecurityGate>
              <Text>PROTECTED_PORTFOLIO</Text>
            </SecurityGate>
          </ReadyGate>
        </ToastProvider>
      </PortfolioProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Use Biometric')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Use Biometric'));
    });
    expect(r.getByText('Welcome Back')).toBeTruthy();
    expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();

    mockBiometricAuthResult = { success: true };
    await act(async () => {
      fireEvent.press(r.getByText('Use Biometric'));
    });
    await waitFor(() => {
      expect(r.getByText('PROTECTED_PORTFOLIO')).toBeTruthy();
    });
  });

  it('keeps active ProfileScreen session unlocked when enabling MPIN at runtime and locks on subsequent AppState resume', async () => {
    let appStateListener: ((state: AppStateStatus) => void) | null = null;
    const addSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListener = handler as (state: AppStateStatus) => void;
        return { remove: jest.fn() };
      });

    try {
      const r = await render(
        <SafeAreaProvider>
          <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
            <ToastProvider>
              <ReadyGate>
                <SecurityGate>
                  <ProfileScreen />
                </SecurityGate>
              </ReadyGate>
              <ToastBanner />
            </ToastProvider>
          </PortfolioProvider>
        </SafeAreaProvider>,
      );
      activeRender = r;

      await waitFor(() => {
        expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
      });
      expect(r.queryByTestId('security-gate-lock')).toBeNull();

      await act(async () => {
        fireEvent.press(r.getByTestId('setup-mpin-button'));
      });
      await waitFor(() => {
        expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.changeText(r.getByTestId('mpin-setup-input'), '1234');
        fireEvent.changeText(r.getByTestId('mpin-confirm-input'), '1234');
      });
      await act(async () => {
        fireEvent.press(r.getByTestId('mpin-confirm-button'));
      });

      await waitFor(() => {
        expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy();
      });
      expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
      expect(r.queryByTestId('security-gate-lock')).toBeNull();

      await act(async () => {
        fireEvent(r.getByTestId('switch-biometric-unlock'), 'valueChange', true);
      });
      await waitFor(() => {
        expect(r.getByText('Biometric unlock enabled')).toBeTruthy();
      });
      expect(r.queryByTestId('security-gate-lock')).toBeNull();

      await act(async () => {
        appStateListener?.('background');
      });
      await act(async () => {
        appStateListener?.('active');
      });

      await waitFor(() => {
        expect(r.getByTestId('security-gate-lock')).toBeTruthy();
        expect(r.getByText('Welcome Back')).toBeTruthy();
      });
      expect(r.queryByTestId('profile-screen-scroll')).toBeNull();

      await act(async () => {
        fireEvent.press(r.getByText('Use Biometric'));
      });
      await waitFor(() => {
        expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
      });

      // Disable MPIN (true -> false) then re-enable (false -> true) without immediate lockout
      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
      });
      await waitFor(() => {
        expect(r.getByText('MPIN lock disabled')).toBeTruthy();
      });
      expect(r.queryByTestId('security-gate-lock')).toBeNull();

      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', true);
      });
      await waitFor(() => {
        expect(r.getByText('MPIN lock enabled')).toBeTruthy();
      });
      expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
      expect(r.queryByTestId('security-gate-lock')).toBeNull();
    } finally {
      addSpy.mockRestore();
    }
  });

  it('clears active lock immediately if mpinEnabled transitions true -> false while locked', async () => {
    await saveMpin('4321');
    const conn = await initializeDatabase(db);
    await updateAppSettings({ mpinEnabled: true, biometricEnabled: false }, conn);

    function LockBypassHarness(): React.JSX.Element {
      const { saveSettings } = usePortfolioStore();
      return (
        <>
          <PressableDisableBridge onDisable={() => void saveSettings({ mpinEnabled: false })} />
          <SecurityGate>
            <Text>UNLOCKED_CONTENT</Text>
          </SecurityGate>
        </>
      );
    }

    let triggerDisable: (() => void) | null = null;
    function PressableDisableBridge({
      onDisable,
    }: {
      onDisable: () => void;
    }): null {
      triggerDisable = onDisable;
      return null;
    }

    const r = await render(
      <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
        <ToastProvider>
          <ReadyGate>
            <LockBypassHarness />
          </ReadyGate>
        </ToastProvider>
      </PortfolioProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByTestId('security-gate-lock')).toBeTruthy();
    });
    expect(r.queryByText('UNLOCKED_CONTENT')).toBeNull();

    await act(async () => {
      triggerDisable?.();
    });

    await waitFor(() => {
      expect(r.getByText('UNLOCKED_CONTENT')).toBeTruthy();
    });
    expect(r.queryByTestId('security-gate-lock')).toBeNull();
  });

  it('fails closed on cold start and AppState resume when SecureStore is unavailable or MPIN key is missing', async () => {
    let appStateListener: ((state: AppStateStatus) => void) | null = null;
    const addSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListener = handler as (state: AppStateStatus) => void;
        return { remove: jest.fn() };
      });

    try {
      const conn = await initializeDatabase(db);
      await updateAppSettings({ mpinEnabled: true, biometricEnabled: true }, conn);
      mockSecureStoreAvailable = false;

      const r = await render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ReadyGate>
              <SecurityGate>
                <Text>PROTECTED_PORTFOLIO</Text>
              </SecurityGate>
            </ReadyGate>
          </ToastProvider>
        </PortfolioProvider>,
      );
      activeRender = r;

      await waitFor(() => {
        expect(r.getByTestId('security-gate-lock')).toBeTruthy();
        expect(r.getByTestId('security-gate-recovery-text')).toBeTruthy();
      });
      expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();

      await act(async () => {
        fireEvent.changeText(r.getByTestId('security-mpin-input'), '1234');
        fireEvent.press(r.getByTestId('login-with-mpin-button'));
      });
      await waitFor(() => {
        expect(r.getByTestId('security-gate-error')).toBeTruthy();
      });
      expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();

      // Biometric unlock still recovers access when enabled
      mockBiometricAuthResult = { success: true };
      await act(async () => {
        fireEvent.press(r.getByTestId('use-biometric-button'));
      });
      await waitFor(() => {
        expect(r.getByText('PROTECTED_PORTFOLIO')).toBeTruthy();
      });

      // Clear SecureStore and verify AppState resume still fails closed
      mockSecureStoreAvailable = true;
      mockSecureStoreMap.clear();
      await act(async () => {
        appStateListener?.('background');
      });
      await act(async () => {
        appStateListener?.('active');
      });

      await waitFor(() => {
        expect(r.getByTestId('security-gate-lock')).toBeTruthy();
      });
      expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();
    } finally {
      addSpy.mockRestore();
    }
  });

  it('locks fail-closed when biometricEnabled is true even if mpinEnabled is false', async () => {
    const conn = await initializeDatabase(db);
    await updateAppSettings({ mpinEnabled: false, biometricEnabled: true }, conn);

    const r = await render(
      <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
        <ToastProvider>
          <ReadyGate>
            <SecurityGate>
              <Text>PROTECTED_PORTFOLIO</Text>
            </SecurityGate>
          </ReadyGate>
        </ToastProvider>
      </PortfolioProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByTestId('security-gate-lock')).toBeTruthy();
      expect(r.getByTestId('use-biometric-button')).toBeTruthy();
    });
    expect(r.queryByText('PROTECTED_PORTFOLIO')).toBeNull();

    mockBiometricAuthResult = { success: true };
    await act(async () => {
      fireEvent.press(r.getByTestId('use-biometric-button'));
    });
    await waitFor(() => {
      expect(r.getByText('PROTECTED_PORTFOLIO')).toBeTruthy();
    });
  });

  it('treats malformed SecureStore MPIN entries as unconfigured and opens MPIN setup on ProfileScreen toggle', async () => {
    for (const malformed of [
      'legacy_corrupted_1234',
      'v1$onlysalt',
      'v2$salt$digest',
      'v1$$digest',
      'v1$salt$nothex',
    ]) {
      mockSecureStoreMap.set(MPIN_STORAGE_KEY, malformed);
      expect(await hasConfiguredMpin()).toBe(false);
    }

    mockSecureStoreMap.set(MPIN_STORAGE_KEY, 'legacy_corrupted_1234');
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ReadyGate>
              <SecurityGate>
                <ProfileScreen />
              </SecurityGate>
            </ReadyGate>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
    });

    await act(async () => {
      fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', true);
    });

    await waitFor(() => {
      expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
    });
    expect(r.queryByText('MPIN lock enabled')).toBeNull();
  });
});
