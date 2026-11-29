import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastBanner, ToastProvider } from '../../components/ToastBanner';
import {
  initializeDatabase,
  resetDatabaseForTesting,
  type SQLiteDatabaseAdapter,
} from '../../db/database';
import { getPortfolioSnapshot } from '../../db/repository';
import {
  DEFAULT_PERIOD_MONTH,
  DEFAULT_PERIOD_YEAR,
  SEED_REFERENCE_NOW,
} from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import { MPIN_STORAGE_KEY } from '../../security/secureStorage';
import {
  PortfolioProvider,
  usePortfolioStore,
  type PortfolioStoreValue,
} from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { ProfileScreen } from '../ProfileScreen';

jest.setTimeout(15000);

const mockSecureStoreMap = new Map<string, string>();
let mockHasHardware = true;
let mockIsEnrolled = true;

jest.mock('expo-secure-store', () => ({
  isAvailableAsync: jest.fn(async () => true),
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreMap.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreMap.set(key, String(value));
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreMap.delete(key);
  }),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(async () => mockHasHardware),
  isEnrolledAsync: jest.fn(async () => mockIsEnrolled),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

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

describe('ProfileScreen', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    mockSecureStoreMap.clear();
    mockHasHardware = true;
    mockIsEnrolled = true;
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

  async function mountProfileHarness() {
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ReadyGate>
              <ProfileScreen />
            </ReadyGate>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;
    await waitFor(
      () => {
        expect(r.getByText('Arjun Khurana')).toBeTruthy();
        expect(r.getByText('Property Owner • 3 Buildings')).toBeTruthy();
      },
      { timeout: 5000 },
    );
    return r;
  }

  it('persists UPI VPA changes and automation preference switches in strict index order', async () => {
    const r = await mountProfileHarness();

    expect(r.getByText('AK')).toBeTruthy();
    const vpaInput = r.getByDisplayValue('arjun.khurana@okicici');

    await act(async () => {
      fireEvent.changeText(vpaInput, 'arjun.rent@ybl');
    });

    const snapAfterUpi = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snapAfterUpi.settings.upiVpa).toBe('arjun.rent@ybl');

    const switches = r.getAllByRole('switch');
    expect(switches.length).toBe(5);

    await act(async () => {
      fireEvent(switches[0], 'valueChange', false);
    });
    expect(r.getByText('Preference updated')).toBeTruthy();

    await act(async () => {
      fireEvent(switches[1], 'valueChange', false);
    });
    await act(async () => {
      fireEvent(switches[2], 'valueChange', false);
    });

    const snapAfter = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snapAfter.settings.autoReminders).toBe(false);
    expect(snapAfter.settings.expiryAlerts).toBe(false);
    expect(snapAfter.settings.cloudBackup).toBe(false);
  });

  it('validates MPIN setup mismatch, hashes MPIN into SecureStore, and handles biometric enrollment check', async () => {
    const r = await mountProfileHarness();

    await act(async () => {
      fireEvent.press(r.getByText('Set Up MPIN'));
    });
    await waitFor(() => {
      expect(r.getByPlaceholderText('Enter 4-digit MPIN')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Enter 4-digit MPIN'), '1234');
      fireEvent.changeText(r.getByPlaceholderText('Confirm MPIN'), '1235');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Set MPIN'));
    });

    expect(r.getByText('MPINs do not match')).toBeTruthy();
    expect(mockSecureStoreMap.size).toBe(0);

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Confirm MPIN'), '1234');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Set MPIN'));
    });

    await waitFor(() => {
      const stored = mockSecureStoreMap.get(MPIN_STORAGE_KEY) ?? '';
      expect(stored).toMatch(/^v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
      expect(stored).not.toContain('1234');
    });

    mockIsEnrolled = false;
    await act(async () => {
      fireEvent.press(r.getByText('Biometric Unlock'));
    });
    await waitFor(() => {
      expect(
        r.getByText('Biometrics unavailable or not enrolled'),
      ).toBeTruthy();
    });

    mockIsEnrolled = true;
    await act(async () => {
      fireEvent.press(r.getByText('Biometric Unlock'));
    });

    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.mpinEnabled).toBe(true);
    expect(snap.settings.biometricEnabled).toBe(true);

    const switches = r.getAllByRole('switch');
    await act(async () => {
      fireEvent(switches[3], 'valueChange', false);
    });
    const snapOff = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snapOff.settings.mpinEnabled).toBe(false);
  });

  it('opens Design System token inspector displaying THEME values and enforces zero raw hex across M5 files', async () => {
    const r = await mountProfileHarness();

    await act(async () => {
      fireEvent.press(r.getByText('Inspect Design System & Tokens'));
    });
    await waitFor(() => {
      expect(r.getByText(THEME.colors.accentLime)).toBeTruthy();
      expect(r.getByText(THEME.colors.accentLavender)).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByLabelText('Close'));
    });
    await waitFor(() => {
      expect(r.queryByTestId('design-system-modal')).toBeNull();
    });

    const m5Files = [
      'App.tsx',
      'src/security/secureStorage.ts',
      'src/security/SecurityGate.tsx',
      'src/screens/TenantsScreen.tsx',
      'src/screens/ProfileScreen.tsx',
      'src/components/modals/TenantDetailSheet.tsx',
      'src/components/modals/TenantFormSheet.tsx',
    ];
    const hexRegex = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
    const violations: string[] = [];
    for (const rel of m5Files) {
      const content = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
      const matches = content.match(hexRegex);
      if (matches) {
        violations.push(`${rel}: ${matches.join(', ')}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('D4: valid VPA typed during isSubmitting then edited to invalid does not save stale VPA or clobber input', async () => {
    let latestStore: PortfolioStoreValue | null = null;
    function StoreSpy(): null {
      latestStore = usePortfolioStore();
      return null;
    }

    const origWithTx = db.withTransactionAsync.bind(db);
    let gateEnabled = false;
    let releaseTx!: () => void;
    const txGate = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let gatedOnce = false;
    db.withTransactionAsync = async (task) => {
      if (gateEnabled && !gatedOnce) {
        gatedOnce = true;
        await txGate;
      }
      return origWithTx(task);
    };

    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <StoreSpy />
            <ReadyGate>
              <ProfileScreen />
            </ReadyGate>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
    });

    gateEnabled = true;
    let pendingMutation!: Promise<unknown>;
    await act(async () => {
      pendingMutation = latestStore!.markRentPaid('U-102');
      await Promise.resolve();
    });
    expect(latestStore!.isSubmitting).toBe(true);

    const vpaInput = r.getByTestId('profile-upi-input');
    await act(async () => {
      fireEvent.changeText(vpaInput, 'stale@okaxis');
    });
    await act(async () => {
      fireEvent.changeText(vpaInput, 'stale@');
    });

    await act(async () => {
      releaseTx();
      await pendingMutation;
    });
    expect(latestStore!.isSubmitting).toBe(false);

    expect(r.getByTestId('profile-upi-input').props.value).toBe('stale@');
    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.upiVpa).toBe('arjun.khurana@okicici');
  });

  it('D5: valid VPA typed during isSubmitting persists if ProfileScreen unmounts before isSubmitting clears', async () => {
    let latestStore: PortfolioStoreValue | null = null;
    function StoreSpy(): null {
      latestStore = usePortfolioStore();
      return null;
    }

    const origWithTx = db.withTransactionAsync.bind(db);
    let gateEnabled = false;
    let releaseTx!: () => void;
    const txGate = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let gatedOnce = false;
    db.withTransactionAsync = async (task) => {
      if (gateEnabled && !gatedOnce) {
        gatedOnce = true;
        await txGate;
      }
      return origWithTx(task);
    };

    function SwitchableProfile({ show }: { show: boolean }): React.JSX.Element | null {
      return (
        <SafeAreaProvider>
          <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
            <ToastProvider>
              <StoreSpy />
              <ReadyGate>{show ? <ProfileScreen /> : null}</ReadyGate>
              <ToastBanner />
            </ToastProvider>
          </PortfolioProvider>
        </SafeAreaProvider>
      );
    }

    const r = await render(<SwitchableProfile show />);
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
    });

    gateEnabled = true;
    let pendingMutation!: Promise<unknown>;
    await act(async () => {
      pendingMutation = latestStore!.markRentPaid('U-102');
      await Promise.resolve();
    });
    expect(latestStore!.isSubmitting).toBe(true);

    await act(async () => {
      fireEvent.changeText(
        r.getByTestId('profile-upi-input'),
        'unmounted@okaxis',
      );
    });

    await r.rerender(<SwitchableProfile show={false} />);

    await act(async () => {
      releaseTx();
      await pendingMutation;
      await Promise.resolve();
    });

    await waitFor(async () => {
      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.upiVpa).toBe('unmounted@okaxis');
    });
  });

  it('D6: typing valid VPA then immediately typing invalid edit before async saveSettings resolves does not clobber input', async () => {
    const origRunAsync = db.runAsync.bind(db);
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let gateTriggered = false;
    let resolveGateHit!: () => void;
    const gateHitPromise = new Promise<void>((resolve) => {
      resolveGateHit = resolve;
    });

    db.runAsync = async (source, params) => {
      if (!gateTriggered && source.includes('INSERT OR REPLACE INTO app_settings')) {
        gateTriggered = true;
        resolveGateHit();
        await saveGate;
      }
      return origRunAsync(source, params);
    };

    const r = await mountProfileHarness();
    const vpaInput = r.getByTestId('profile-upi-input');

    await act(async () => {
      fireEvent.changeText(vpaInput, 'inflight@okaxis');
      await gateHitPromise;
    });

    await act(async () => {
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'inflight@');
    });

    await act(async () => {
      releaseSave();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.upiVpa).toBe('inflight@okaxis');
    expect(r.getByTestId('profile-upi-input').props.value).toBe('inflight@');
  });

  it('P4b: rapid burst vpa1@ok -> vpa2@ok -> vpa1@ok never lets intermediate save #2 overwrite input', async () => {
    const origRunAsync = db.runAsync.bind(db);
    const gates: Array<{
      hit: Promise<void>;
      resolveHit: () => void;
      wait: Promise<void>;
      release: () => void;
    }> = [];
    for (let i = 0; i < 3; i += 1) {
      let release!: () => void;
      let resolveHit!: () => void;
      const hit = new Promise<void>((res) => {
        resolveHit = res;
      });
      const wait = new Promise<void>((res) => {
        release = res;
      });
      gates.push({ hit, resolveHit, wait, release });
    }

    let writeIdx = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings') && writeIdx < gates.length) {
        const current = gates[writeIdx];
        writeIdx += 1;
        current.resolveHit();
        await current.wait;
      }
      return origRunAsync(source, params);
    };

    const r = await mountProfileHarness();
    const vpaInput = r.getByTestId('profile-upi-input');

    await act(async () => {
      fireEvent.changeText(vpaInput, 'vpa1@ok');
      await gates[0].hit;
    });
    await act(async () => {
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa2@ok');
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa1@ok');
    });

    await act(async () => {
      gates[0].release();
      await gates[1].hit;
    });
    expect(r.getByTestId('profile-upi-input').props.value).toBe('vpa1@ok');

    await act(async () => {
      gates[1].release();
      await gates[2].hit;
    });
    expect(r.getByTestId('profile-upi-input').props.value).toBe('vpa1@ok');

    await act(async () => {
      gates[2].release();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    expect(r.getByTestId('profile-upi-input').props.value).toBe('vpa1@ok');
    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.upiVpa).toBe('vpa1@ok');
  });

  it('P4c: rapid burst where save #3 fails preserves final input vpa1@ok and surfaces retry error', async () => {
    const origRunAsync = db.runAsync.bind(db);
    let releaseFirst!: () => void;
    const firstWait = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let resolveFirstHit!: () => void;
    const firstHit = new Promise<void>((resolve) => {
      resolveFirstHit = resolve;
    });

    let writeCount = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings')) {
        writeCount += 1;
        if (writeCount === 1) {
          resolveFirstHit();
          await firstWait;
        } else if (writeCount === 3) {
          throw new Error('SQLite failure on #3');
        }
      }
      return origRunAsync(source, params);
    };

    const r = await mountProfileHarness();
    const vpaInput = r.getByTestId('profile-upi-input');

    await act(async () => {
      fireEvent.changeText(vpaInput, 'vpa1@ok');
      await firstHit;
    });
    await act(async () => {
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa2@ok');
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa1@ok');
    });

    await act(async () => {
      releaseFirst();
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
    });

    expect(r.getByTestId('profile-upi-input').props.value).toBe('vpa1@ok');
    expect(
      r.getByText('Failed to save UPI ID. Tap Save to retry.'),
    ).toBeTruthy();

    const snapBeforeRetry = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snapBeforeRetry.settings.upiVpa).toBe('vpa2@ok');

    await act(async () => {
      fireEvent.press(r.getByTestId('profile-upi-save'));
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    expect(
      r.queryByText('Failed to save UPI ID. Tap Save to retry.'),
    ).toBeNull();
    const snapAfterRetry = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snapAfterRetry.settings.upiVpa).toBe('vpa1@ok');
  });

  it('P2b: editing a@ok -> a@ -> a@ok while initial a@ok is in-flight dispatches retry #2 so transient #1 failure still persists a@ok', async () => {
    const origRunAsync = db.runAsync.bind(db);
    let releaseFirst!: () => void;
    const firstWait = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let resolveFirstHit!: () => void;
    const firstHit = new Promise<void>((resolve) => {
      resolveFirstHit = resolve;
    });

    let writeCount = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings')) {
        writeCount += 1;
        if (writeCount === 1) {
          resolveFirstHit();
          await firstWait;
          throw new Error('Transient SQLite failure on first save');
        }
      }
      return origRunAsync(source, params);
    };

    const r = await mountProfileHarness();
    const vpaInput = r.getByTestId('profile-upi-input');

    await act(async () => {
      fireEvent.changeText(vpaInput, 'a@ok');
      await firstHit;
    });

    await act(async () => {
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'a@');
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'a@ok');
    });

    await act(async () => {
      releaseFirst();
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
    });

    expect(r.getByTestId('profile-upi-input').props.value).toBe('a@ok');
    expect(
      r.queryByText('Failed to save UPI ID. Tap Save to retry.'),
    ).toBeNull();
    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.upiVpa).toBe('a@ok');
  });

  it('P5b: reverting to initial VPA during isSubmitting with no in-flight UPI saves performs 0 writes', async () => {
    let latestStore: PortfolioStoreValue | null = null;
    function StoreSpy(): null {
      latestStore = usePortfolioStore();
      return null;
    }

    const origWithTx = db.withTransactionAsync.bind(db);
    let gateEnabled = false;
    let releaseTx!: () => void;
    const txGate = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let gatedOnce = false;
    db.withTransactionAsync = async (task) => {
      if (gateEnabled && !gatedOnce) {
        gatedOnce = true;
        await txGate;
      }
      return origWithTx(task);
    };

    const origRunAsync = db.runAsync.bind(db);
    let settingsWriteCount = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings')) {
        settingsWriteCount += 1;
      }
      return origRunAsync(source, params);
    };

    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <StoreSpy />
            <ReadyGate>
              <ProfileScreen />
            </ReadyGate>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
    });

    gateEnabled = true;
    let pendingMutation!: Promise<unknown>;
    await act(async () => {
      pendingMutation = latestStore!.markRentPaid('U-102');
      await Promise.resolve();
    });
    expect(latestStore!.isSubmitting).toBe(true);

    const vpaInput = r.getByTestId('profile-upi-input');
    await act(async () => {
      fireEvent.changeText(vpaInput, 'temp@okaxis');
      fireEvent.changeText(vpaInput, 'arjun.khurana@okicici');
    });

    await act(async () => {
      releaseTx();
      await pendingMutation;
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    expect(settingsWriteCount).toBe(0);
    expect(r.getByTestId('profile-upi-input').props.value).toBe(
      'arjun.khurana@okicici',
    );
    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db },
    );
    expect(snap.settings.upiVpa).toBe('arjun.khurana@okicici');
  });

  it('P8b: reverting to initial VPA during isSubmitting while an earlier UPI save is in-flight is not dropped when isSubmitting clears', async () => {
    let latestStore: PortfolioStoreValue | null = null;
    function StoreSpy(): null {
      latestStore = usePortfolioStore();
      return null;
    }

    const origRunAsync = db.runAsync.bind(db);
    let releaseFirstSettings!: () => void;
    const firstSettingsWait = new Promise<void>((resolve) => {
      releaseFirstSettings = resolve;
    });
    let resolveFirstSettingsHit!: () => void;
    const firstSettingsHit = new Promise<void>((resolve) => {
      resolveFirstSettingsHit = resolve;
    });
    let settingsWriteCount = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings')) {
        settingsWriteCount += 1;
        if (settingsWriteCount === 1) {
          resolveFirstSettingsHit();
          await firstSettingsWait;
        }
      }
      return origRunAsync(source, params);
    };

    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <StoreSpy />
            <ReadyGate>
              <ProfileScreen />
            </ReadyGate>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
    });

    const switches = r.getAllByRole('switch');
    await act(async () => {
      fireEvent(switches[0], 'valueChange', false);
      await firstSettingsHit;
    });
    await act(async () => {
      fireEvent(switches[1], 'valueChange', false);
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa1@ok');
    });

    let pendingMutation!: Promise<unknown>;
    await act(async () => {
      pendingMutation = latestStore!.markRentPaid('U-102');
      await Promise.resolve();
    });
    expect(latestStore!.isSubmitting).toBe(true);

    await act(async () => {
      fireEvent.changeText(
        r.getByTestId('profile-upi-input'),
        'arjun.khurana@okicici',
      );
    });

    await act(async () => {
      releaseFirstSettings();
      await pendingMutation;
    });
    expect(latestStore!.isSubmitting).toBe(false);

    await waitFor(async () => {
      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.upiVpa).toBe('arjun.khurana@okicici');
      expect(snap.settings.autoReminders).toBe(false);
      expect(snap.settings.expiryAlerts).toBe(false);
    });
    expect(settingsWriteCount).toBe(4);
    expect(r.getByTestId('profile-upi-input').props.value).toBe(
      'arjun.khurana@okicici',
    );
  });

  it('P8c: reverting to initial VPA during isSubmitting while an earlier UPI save is in-flight is not dropped on unmount', async () => {
    let latestStore: PortfolioStoreValue | null = null;
    function StoreSpy(): null {
      latestStore = usePortfolioStore();
      return null;
    }

    const origRunAsync = db.runAsync.bind(db);
    let releaseFirstSettings!: () => void;
    const firstSettingsWait = new Promise<void>((resolve) => {
      releaseFirstSettings = resolve;
    });
    let resolveFirstSettingsHit!: () => void;
    const firstSettingsHit = new Promise<void>((resolve) => {
      resolveFirstSettingsHit = resolve;
    });
    let settingsWriteCount = 0;
    db.runAsync = async (source, params) => {
      if (source.includes('INSERT OR REPLACE INTO app_settings')) {
        settingsWriteCount += 1;
        if (settingsWriteCount === 1) {
          resolveFirstSettingsHit();
          await firstSettingsWait;
        }
      }
      return origRunAsync(source, params);
    };

    function SwitchableProfile({
      show,
    }: {
      show: boolean;
    }): React.JSX.Element | null {
      return (
        <SafeAreaProvider>
          <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
            <ToastProvider>
              <StoreSpy />
              <ReadyGate>{show ? <ProfileScreen /> : null}</ReadyGate>
              <ToastBanner />
            </ToastProvider>
          </PortfolioProvider>
        </SafeAreaProvider>
      );
    }

    const r = await render(<SwitchableProfile show />);
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
    });

    const switches = r.getAllByRole('switch');
    await act(async () => {
      fireEvent(switches[0], 'valueChange', false);
      await firstSettingsHit;
    });
    await act(async () => {
      fireEvent(switches[1], 'valueChange', false);
      fireEvent.changeText(r.getByTestId('profile-upi-input'), 'vpa1@ok');
    });

    let pendingMutation!: Promise<unknown>;
    await act(async () => {
      pendingMutation = latestStore!.markRentPaid('U-102');
      await Promise.resolve();
    });
    expect(latestStore!.isSubmitting).toBe(true);

    await act(async () => {
      fireEvent.changeText(
        r.getByTestId('profile-upi-input'),
        'arjun.khurana@okicici',
      );
    });

    await r.rerender(<SwitchableProfile show={false} />);

    await act(async () => {
      releaseFirstSettings();
      await pendingMutation;
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
    });

    await waitFor(async () => {
      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.upiVpa).toBe('arjun.khurana@okicici');
      expect(snap.settings.autoReminders).toBe(false);
      expect(snap.settings.expiryAlerts).toBe(false);
    });
    expect(settingsWriteCount).toBe(4);
  });

  it('Gap 13: aborts enabling biometric unlock cleanly if MPIN is disabled while hasHardwareAsync is pending', async () => {
    const r = await mountProfileHarness();

    await act(async () => {
      fireEvent.press(r.getByText('Set Up MPIN'));
    });
    await waitFor(() => {
      expect(r.getByPlaceholderText('Enter 4-digit MPIN')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Enter 4-digit MPIN'), '1234');
      fireEvent.changeText(r.getByPlaceholderText('Confirm MPIN'), '1234');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Set MPIN'));
    });
    await waitFor(() => {
      expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy();
    });

    let resolveHardware!: (value: boolean) => void;
    const hardwareDeferred = new Promise<boolean>((resolve) => {
      resolveHardware = resolve;
    });
    const hardwareSpy = jest
      .spyOn(LocalAuthentication, 'hasHardwareAsync')
      .mockReturnValueOnce(hardwareDeferred);

    try {
      await act(async () => {
        fireEvent(r.getByTestId('switch-biometric-unlock'), 'valueChange', true);
        await Promise.resolve();
      });

      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
      });
      await waitFor(() => {
        expect(r.getByText('MPIN lock disabled')).toBeTruthy();
      });

      await act(async () => {
        resolveHardware(true);
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
      });

      await waitFor(() => {
        expect(
          r.getByText('Set up 4-digit MPIN before enabling Biometric Unlock'),
        ).toBeTruthy();
      });

      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.mpinEnabled).toBe(false);
      expect(snap.settings.biometricEnabled).toBe(false);
    } finally {
      hardwareSpy.mockRestore();
    }
  });

  it('Gap 14: toggling MPIN OFF while SQLite pending -> ON with SecureStore cleared -> Biometric ON keeps both false', async () => {
    const r = await mountProfileHarness();

    await act(async () => {
      fireEvent.press(r.getByText('Set Up MPIN'));
    });
    await waitFor(() => {
      expect(r.getByPlaceholderText('Enter 4-digit MPIN')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Enter 4-digit MPIN'), '1234');
      fireEvent.changeText(r.getByPlaceholderText('Confirm MPIN'), '1234');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Set MPIN'));
    });
    await waitFor(() => {
      expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy();
    });

    const origWithTx = db.withTransactionAsync.bind(db);
    let gateNextTx = true;
    let releaseTx!: () => void;
    const txWait = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let resolveTxHit!: () => void;
    const txHit = new Promise<void>((resolve) => {
      resolveTxHit = resolve;
    });
    db.withTransactionAsync = async (task) => {
      if (gateNextTx) {
        gateNextTx = false;
        resolveTxHit();
        await txWait;
      }
      return origWithTx(task);
    };

    try {
      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
        await txHit;
      });

      mockSecureStoreMap.clear();
      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', true);
      });
      await waitFor(() => {
        expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
      });

      await act(async () => {
        fireEvent(r.getByTestId('switch-biometric-unlock'), 'valueChange', true);
      });
      await waitFor(() => {
        expect(
          r.getByText('Set up 4-digit MPIN before enabling Biometric Unlock'),
        ).toBeTruthy();
      });

      await act(async () => {
        releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      await waitFor(() => {
        expect(r.getByTestId('switch-mpin-lock').props.value).toBe(false);
        expect(r.getByTestId('switch-biometric-unlock').props.value).toBe(false);
      });

      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.mpinEnabled).toBe(false);
      expect(snap.settings.biometricEnabled).toBe(false);
    } finally {
      db.withTransactionAsync = origWithTx;
    }
  });

  it('Gap 14b: overlapping MPIN disable calls keep biometric blocked until every in-flight disable completes', async () => {
    const r = await mountProfileHarness();

    await act(async () => {
      fireEvent.press(r.getByText('Set Up MPIN'));
    });
    await waitFor(() => {
      expect(r.getByPlaceholderText('Enter 4-digit MPIN')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Enter 4-digit MPIN'), '1234');
      fireEvent.changeText(r.getByPlaceholderText('Confirm MPIN'), '1234');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Set MPIN'));
    });
    await waitFor(() => {
      expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy();
    });

    const origWithTx = db.withTransactionAsync.bind(db);
    const gates: Array<{
      hit: Promise<void>;
      resolveHit: () => void;
      wait: Promise<void>;
      release: () => void;
    }> = [];
    for (let i = 0; i < 2; i += 1) {
      let release!: () => void;
      let resolveHit!: () => void;
      const hit = new Promise<void>((res) => {
        resolveHit = res;
      });
      const wait = new Promise<void>((res) => {
        release = res;
      });
      gates.push({ hit, resolveHit, wait, release });
    }
    let txIdx = 0;
    db.withTransactionAsync = async (task) => {
      if (txIdx < gates.length) {
        const gate = gates[txIdx];
        txIdx += 1;
        gate.resolveHit();
        await gate.wait;
      }
      return origWithTx(task);
    };

    try {
      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
        await gates[0].hit;
      });
      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
      });

      await act(async () => {
        gates[0].release();
        await gates[1].hit;
      });

      await act(async () => {
        fireEvent(r.getByTestId('switch-biometric-unlock'), 'valueChange', true);
      });
      await waitFor(() => {
        expect(
          r.getByText('Set up 4-digit MPIN before enabling Biometric Unlock'),
        ).toBeTruthy();
      });

      await act(async () => {
        gates[1].release();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db },
      );
      expect(snap.settings.mpinEnabled).toBe(false);
      expect(snap.settings.biometricEnabled).toBe(false);
    } finally {
      db.withTransactionAsync = origWithTx;
    }
  });
});
