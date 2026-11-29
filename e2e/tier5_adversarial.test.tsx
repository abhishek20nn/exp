import { AppState, type AppStateStatus } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  changeInputByPlaceholder,
  changeTopmostInputByPlaceholder,
  mountApp,
  openAddExpenseSheetFromHome,
  openBillForTenant,
  openNotificationsSheet,
  pressCloseButton,
  pressTab,
  restartApp,
  tapElement,
  tapText,
} from './helpers/appLifecycle';
import { setBiometricMock } from './mocks/expoLocalAuth';
import { injectNextSqliteError } from './mocks/expoSqlite';
import { getPersistenceRegistry } from './mocks/persistenceRegistry';

jest.setTimeout(30000);

describe('Tier 5 — Adversarial Hardening & Regression Suite (Gaps 1–15)', () => {
  describe('Gap 1: SecurityGate fail-closed on missing or unavailable SecureStore MPIN', () => {
    it('T5-G1-01: remains locked with recovery guidance on cold restart when SecureStore MPIN is cleared', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '2580');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '2580');
      await tapText(r, 'Set MPIN');
      await waitFor(() =>
        expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy(),
      );

      // Simulate OS Keystore wiping the MPIN entry while mpinEnabled stays true in SQLite
      getPersistenceRegistry().secureStore.clear();

      const r2 = await restartApp(r);
      await waitFor(() => {
        expect(r2.getByTestId('security-gate-lock')).toBeTruthy();
        expect(r2.getByTestId('security-gate-recovery-text')).toBeTruthy();
      });
      expect(r2.queryByText('COLLECTED')).toBeNull();
    });

    it('T5-G1-02: re-locks fail-closed on AppState resume when SecureStore is empty and allows biometric recovery', async () => {
      const listeners: Array<(state: AppStateStatus) => void> = [];
      const addSpy = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_event, handler) => {
          listeners.push(handler as (state: AppStateStatus) => void);
          return { remove: jest.fn() };
        });

      try {
        setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
        const r = await mountApp();
        await pressTab(r, 'Profile');
        await tapText(r, 'Set Up MPIN');
        await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '2580');
        await changeInputByPlaceholder(r, /Confirm MPIN/i, '2580');
        await tapText(r, 'Set MPIN');
        await waitFor(() =>
          expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy(),
        );
        await tapText(r, /Biometric Unlock/i);
        await waitFor(() =>
          expect(r.getByText('Biometric unlock enabled')).toBeTruthy(),
        );

        // Clear SecureStore and cycle AppState background -> active
        getPersistenceRegistry().secureStore.clear();
        await act(async () => {
          for (const fn of listeners) {
            fn('background');
          }
        });
        await act(async () => {
          for (const fn of listeners) {
            fn('active');
          }
        });

        await waitFor(() => {
          expect(r.getByTestId('security-gate-lock')).toBeTruthy();
          expect(r.getByTestId('security-gate-recovery-text')).toBeTruthy();
        });
        expect(r.queryByText('COLLECTED')).toBeNull();

        // Biometric unlock recovers cleanly when enabled
        await tapText(r, 'Use Biometric');
        await waitFor(() => {
          expect(r.getByTestId('profile-screen-scroll')).toBeTruthy();
        });
      } finally {
        addSpy.mockRestore();
      }
    });
  });

  describe('Gap 2: ProfileScreen MPIN rollback on SQLite error & biometric prerequisite', () => {
    it('T5-G2-01: blocks enabling Biometric Unlock without MPIN and never causes silent no-op', async () => {
      setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, /Biometric Unlock/i);

      await waitFor(() => {
        expect(
          r.getByText('Set up 4-digit MPIN before enabling Biometric Unlock'),
        ).toBeTruthy();
      });

      const r2 = await restartApp(r);
      await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());
      expect(r2.queryByTestId('security-gate-lock')).toBeNull();
    });

    it('T5-G2-02: rolls back SecureStore MPIN and surfaces inline error if SQLite saveSettings fails', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '4321');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '4321');

      injectNextSqliteError('Simulated SQLite settings failure');
      await tapText(r, 'Set MPIN');

      await waitFor(() => {
        expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
        expect(r.getByTestId('mpin-setup-error')).toBeTruthy();
        expect(r.getByText('Simulated SQLite settings failure')).toBeTruthy();
      });
      expect(
        getPersistenceRegistry().secureStore.get('rently_mpin_hash'),
      ).toBeUndefined();
    });
  });

  describe('Gap 3: Synchronous error propagation across mutation sheets', () => {
    it('T5-G3-01: AddExpenseSheet displays real SQLite error message inline on failure', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Generator Service');
      await changeInputByPlaceholder(r, /2500/i, '1500');

      injectNextSqliteError('Custom SQLite disk full error');
      await tapText(r, 'Save Expense');

      await waitFor(() => {
        expect(r.getByText('Custom SQLite disk full error')).toBeTruthy();
      });
    });

    it('T5-G3-02: TenantFormSheet displays real SQLite error message inline on failure', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapElement(r.getByTestId('add-renter-button'));
      await waitFor(() => expect(r.getByTestId('tenant-form-sheet')).toBeTruthy());

      await act(async () => {
        fireEvent.changeText(r.getByTestId('tenant-form-name'), 'Aditi Sharma');
        fireEvent.changeText(r.getByTestId('tenant-form-rent'), '21000');
      });

      injectNextSqliteError('Custom tenant constraint error');
      await tapElement(r.getByTestId('tenant-form-submit'));

      await waitFor(() => {
        expect(r.getByTestId('tenant-form-error')).toBeTruthy();
        expect(r.getByText('Custom tenant constraint error')).toBeTruthy();
      });
    });

    it('T5-G3-03: MonthlyBillingSheet displays real SQLite error message inline on failure', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');

      injectNextSqliteError('Custom bill transaction error');
      await tapText(r, 'Calculate & Save');

      await waitFor(() => {
        expect(r.getByText('Custom bill transaction error')).toBeTruthy();
      });
    });
  });

  describe('Gap 4: Disabled sub-meter discards unvalidated reading date on save', () => {
    it('T5-G4-01: entering invalid reading date then toggling Electricity OFF saves cleanly', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');

      // Enable Electricity, type invalid calendar date, then disable Electricity
      await tapText(r, 'Electricity');
      await changeTopmostInputByPlaceholder(
        r,
        /Reading Date \(YYYY-MM-DD\)/i,
        '2026-02-30',
      );
      await tapText(r, 'Electricity');

      await tapText(r, 'Calculate & Save');
      await waitFor(() => {
        expect(r.getByText('Saved!')).toBeTruthy();
      });
      expect(r.queryByText(/Invalid calendar electricityReadingDate/i)).toBeNull();
    });
  });

  describe('Gap 5: TenantFormSheet preserves unsaved edits & validates cleared leaseEndDate', () => {
    it('T5-G5-01: validates cleared Lease End Date against existing lease endDate and preserves unsaved name across tab/refresh', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Aarav Mehta');
      await waitFor(() => expect(r.getByText('Edit')).toBeTruthy());
      await tapText(r, 'Edit');
      await waitFor(() => expect(r.getByTestId('tenant-form-sheet')).toBeTruthy());

      await act(async () => {
        fireEvent.changeText(
          r.getByTestId('tenant-form-name'),
          'Aarav Unsaved Edit',
        );
        fireEvent.changeText(r.getByTestId('tenant-form-lease-end'), '');
        fireEvent.changeText(r.getByTestId('tenant-form-movein'), '2028-01-01');
      });

      await tapElement(r.getByTestId('tenant-form-submit'));
      await waitFor(() => {
        expect(
          r.getByText('Lease End Date must be on or after Move-in Date'),
        ).toBeTruthy();
      });
      expect(r.getByTestId('tenant-form-name').props.value).toBe(
        'Aarav Unsaved Edit',
      );
    });
  });

  describe('Gap 6 (Part 1): Cross-month carry-forward propagation on retroactive M-1 edit', () => {
    it('T5-G6-01: retroactive Nov 2026 charge propagates through saved paid Dec 2026 into Jan 2027', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');

      // Advance to Dec 2026, pay 28,000, and save
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '28000');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

      // Step back to Nov 2026 and retroactively add ₹900 electricity (100 units * ₹9)
      await tapElement(r.getByLabelText(/Previous month/i));
      await waitFor(() => expect(r.getByText('Nov 2026')).toBeTruthy());
      await tapText(r, 'Electricity');
      await changeTopmostInputByPlaceholder(r, /Electricity Initial/i, '0');
      await changeTopmostInputByPlaceholder(r, /Electricity Final/i, '100');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

      // Advance to Dec 2026 -> November Left (₹900) and Pending ;- Rs 900
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Dec 2026')).toBeTruthy();
        expect(r.getByText('November Left')).toBeTruthy();
        expect(r.getByText(/Pending ;- Rs 900/)).toBeTruthy();
      });

      // Advance to Jan 2027 -> December Left (₹900) and Pending ;- Rs 28,900
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Jan 2027')).toBeTruthy();
        expect(r.getByText('December Left')).toBeTruthy();
        expect(r.getByText(/Pending ;- Rs 28,900/)).toBeTruthy();
      });
    });
  });

  describe('Gap 7: MonthlyBillingSheet identity reset across direct tenant switch', () => {
    it('T5-G7-01: switching tenants resets collapsed Bill Summary and open Additional Expense sub-modal', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');

      // Collapse Bill Summary and open Add Additional Expense sub-modal on Aarav Mehta
      await tapElement(r.getByTestId('bill-summary-toggle'));
      expect(r.queryByTestId('receipt-card')).toBeNull();
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await waitFor(() =>
        expect(r.getByText('New Additional Expense')).toBeTruthy(),
      );

      // Cancel sub-modal, close Aarav's sheet, open Riya Kapoor
      await tapText(r, 'Cancel');
      await pressCloseButton(r);
      await tapText(r, 'Riya Kapoor');
      await waitFor(() =>
        expect(r.getByTestId('monthly-billing-sheet')).toBeTruthy(),
      );

      // Bill Summary is expanded and sub-modal is closed on Riya Kapoor
      expect(r.getByTestId('receipt-card')).toBeTruthy();
      expect(r.queryByText('New Additional Expense')).toBeNull();
    });
  });

  describe('Gap 8: Cashflow baseline independence & unassigned-tenant KPI parity', () => {
    it('T5-G8-01: Oct 2026 expense preserves ₹2,55,000 rent baseline and unassigned tenant payment updates Home Collected KPI + Nov chart', async () => {
      const r = await mountApp();

      // 1. Log ₹500 expense on 2026-10-15
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Oct Bulb Fix');
      await changeInputByPlaceholder(r, /2500/i, '500');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-10-15');
      await tapText(r, 'Save Expense');
      await waitFor(() =>
        expect(r.queryByTestId('add-expense-sheet')).toBeNull(),
      );

      await tapElement(r.getByTestId('cashflow-bar-Oct'));
      await waitFor(() => {
        expect(r.getByTestId('cashflow-tooltip')).toBeTruthy();
        expect(r.getByText('Rent ₹2,55,000')).toBeTruthy();
        expect(r.getByText('Exp ₹500')).toBeTruthy();
      });

      // 2. Create unassigned tenant (unitId: null) and record ₹15,000 payment in Nov 2026
      await pressTab(r, 'Tenants');
      await tapElement(r.getByTestId('add-renter-button'));
      await waitFor(() => expect(r.getByTestId('tenant-form-sheet')).toBeTruthy());

      await act(async () => {
        fireEvent.changeText(r.getByTestId('tenant-form-name'), 'Solo Unassigned');
        fireEvent.changeText(r.getByTestId('tenant-form-rent'), '15000');
      });
      await tapElement(r.getByTestId('tenant-form-unit-none'));
      await tapElement(r.getByTestId('tenant-form-submit'));
      await waitFor(() =>
        expect(r.queryByTestId('tenant-form-sheet')).toBeNull(),
      );

      await tapText(r, 'Solo Unassigned');
      await waitFor(() =>
        expect(r.getByTestId('tenant-open-bill-button')).toBeTruthy(),
      );
      await tapElement(r.getByTestId('tenant-open-bill-button'));
      await waitFor(() =>
        expect(r.getByTestId('monthly-billing-sheet')).toBeTruthy(),
      );
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '15000');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await pressCloseButton(r);

      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('₹2.85L')).toBeTruthy();
      });
      await tapElement(r.getByTestId('cashflow-bar-Nov'));
      await waitFor(() => {
        expect(r.getByText('Rent ₹2,85,000')).toBeTruthy();
      });
    });
  });

  describe('Gap 9: BottomSheetModal rapid close + reopen + backdrop dismissal never wedges', () => {
    it('T5-G9-01: opening Sheet A -> closing -> opening Sheet B -> backdrop dismiss -> reopening Sheet C works cleanly', async () => {
      const r = await mountApp();

      // Open Sheet A (Notifications) and close programmatically
      await openNotificationsSheet(r);
      await pressCloseButton(r);
      await waitFor(() => expect(r.queryByText('Action Alerts')).toBeNull());

      // Open Sheet B (Record Rent)
      await tapText(r, 'Record Rent');
      await waitFor(() =>
        expect(r.getByText('Record Rent Payment')).toBeTruthy(),
      );

      // Dismiss Sheet B via backdrop press
      await tapElement(r.getByTestId('bottom-sheet-backdrop'));
      await waitFor(() =>
        expect(r.queryByText('Record Rent Payment')).toBeNull(),
      );

      // Reopen Sheet C (Notifications) cleanly
      await openNotificationsSheet(r);
      expect(r.getByText('Action Alerts')).toBeTruthy();
    });
  });

  describe('Gap 10: Malformed SecureStore MPIN treated as unconfigured', () => {
    it('T5-G10-01: malformed rently_mpin_hash opens MPIN setup instead of enabling broken lock', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');

      getPersistenceRegistry().secureStore.set(
        'rently_mpin_hash',
        'legacy_corrupted_1234',
      );

      await act(async () => {
        fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', true);
      });

      await waitFor(() => {
        expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
      });
      expect(r.queryByText('MPIN lock enabled')).toBeNull();

      // Restarting app does not lock out the user because broken lock was never enabled
      const r2 = await restartApp(r);
      await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());
      expect(r2.queryByTestId('security-gate-lock')).toBeNull();
    });
  });

  describe('Gap 11: MonthlyBillingSheet load failure clears stale state and offers Retry', () => {
    it('T5-G11-01: stepMonth read failure surfaces inline error, hides stale Nov 2026 payment/receipt, and recovers on Retry', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await waitFor(() => {
        expect(r.getByText(/- RS 28,000 already given/)).toBeTruthy();
      });

      const { MockSQLiteDatabase: ActiveMockDb } =
        require('./mocks/expoSqlite') as typeof import('./mocks/expoSqlite');
      const readSpy = jest
        .spyOn(ActiveMockDb.prototype, 'getFirstAsync')
        .mockRejectedValueOnce(new Error('Disk I/O error reading Dec cycle'));

      try {
        await tapElement(r.getByLabelText(/Next month/i));
        await waitFor(() => {
          expect(r.getByText('Dec 2026')).toBeTruthy();
          expect(r.getByTestId('monthly-billing-load-error')).toBeTruthy();
          expect(r.getByText('Disk I/O error reading Dec cycle')).toBeTruthy();
        });

        expect(r.queryByTestId('receipt-card')).toBeNull();
        expect(r.queryByText(/- RS 28,000 already given/)).toBeNull();
      } finally {
        readSpy.mockRestore();
      }

      // Disabled actions must not save while loadError is active
      await tapText(r, 'Calculate & Save');
      expect(r.queryByText('Saved!')).toBeNull();

      // Retry loads Dec 2026 cleanly
      await tapElement(r.getByTestId('monthly-billing-retry-button'));
      await waitFor(() => {
        expect(r.queryByTestId('monthly-billing-load-error')).toBeNull();
        expect(r.getByTestId('receipt-card')).toBeTruthy();
        expect(r.getByText(/BILL upto 31-Dec-2026/)).toBeTruthy();
      });
    });
  });

  describe('Gap 12: MonthlyBillingSheet mid-save stepMonth never leaks Saved! onto unsaved month', () => {
    it('T5-G12-01: Saved! does not appear on Dec 2026 when stepMonth occurs while Nov 2026 saveBill is in flight', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');

      const { MockSQLiteDatabase: ActiveMockDb } =
        require('./mocks/expoSqlite') as typeof import('./mocks/expoSqlite');
      const origWithTx = ActiveMockDb.prototype.withTransactionAsync;

      let releaseSaveTx!: () => void;
      const saveTxGate = new Promise<void>((resolve) => {
        releaseSaveTx = resolve;
      });
      let resolveSaveTxHit!: () => void;
      const saveTxHit = new Promise<void>((resolve) => {
        resolveSaveTxHit = resolve;
      });
      let gateNextTx = true;

      const txSpy = jest
        .spyOn(ActiveMockDb.prototype, 'withTransactionAsync')
        .mockImplementation(async function (
          this: InstanceType<typeof ActiveMockDb>,
          task: () => Promise<void>,
        ) {
          if (gateNextTx) {
            gateNextTx = false;
            resolveSaveTxHit();
            await saveTxGate;
          }
          return origWithTx.call(this, task);
        });

      try {
        await act(async () => {
          fireEvent.changeText(r.getByDisplayValue('28000'), '29500');
        });

        await act(async () => {
          fireEvent.press(r.getByText('Calculate & Save'));
          await saveTxHit;
        });

        await act(async () => {
          fireEvent.press(r.getByLabelText(/Next month/i));
        });

        await act(async () => {
          releaseSaveTx();
        });

        await waitFor(() => {
          expect(r.getByText('Dec 2026')).toBeTruthy();
          expect(r.getByText(/BILL upto 31-Dec-2026/)).toBeTruthy();
        });

        expect(r.queryByText('Saved!')).toBeNull();

        await tapElement(r.getByLabelText(/Previous month/i));
        await waitFor(() => {
          expect(r.getByText('Nov 2026')).toBeTruthy();
          expect(r.getByText(/\+ Rs 29,500 \(rent\)/)).toBeTruthy();
        });
      } finally {
        txSpy.mockRestore();
      }
    });
  });

  describe('Gap 13: ProfileScreen biometric async race cannot enable biometrics while MPIN is disabled', () => {
    it('T5-G13-01: disabling MPIN while hasHardwareAsync is pending blocks biometricEnabled persistence', async () => {
      setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
      const r = await mountApp();
      await pressTab(r, 'Profile');

      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '2580');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '2580');
      await tapText(r, 'Set MPIN');
      await waitFor(() =>
        expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy(),
      );

      const localAuthMock =
        require('./mocks/expoLocalAuth') as typeof import('./mocks/expoLocalAuth');
      let resolveHardware!: (value: boolean) => void;
      const hardwareDeferred = new Promise<boolean>((resolve) => {
        resolveHardware = resolve;
      });
      const hardwareSpy = jest
        .spyOn(localAuthMock, 'hasHardwareAsync')
        .mockReturnValueOnce(hardwareDeferred);

      try {
        await act(async () => {
          fireEvent(
            r.getByTestId('switch-biometric-unlock'),
            'valueChange',
            true,
          );
          await Promise.resolve();
        });

        await act(async () => {
          fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
        });
        await waitFor(() =>
          expect(r.getByText('MPIN lock disabled')).toBeTruthy(),
        );

        await act(async () => {
          resolveHardware(true);
          await new Promise<void>((resolve) => setTimeout(resolve, 20));
        });

        await waitFor(() =>
          expect(
            r.getByText('Set up 4-digit MPIN before enabling Biometric Unlock'),
          ).toBeTruthy(),
        );
      } finally {
        hardwareSpy.mockRestore();
      }

      const r2 = await restartApp(r);
      await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());
      expect(r2.queryByTestId('security-gate-lock')).toBeNull();
    });
  });

  describe('Gap 14: ProfileScreen MPIN disable in-flight counter blocks stale biometric enable across ON toggle', () => {
    it('T5-G14-01: switch-mpin-lock OFF pending -> ON with SecureStore cleared -> Biometric ON leaves both disabled on disk and across restart', async () => {
      setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
      const r = await mountApp();
      await pressTab(r, 'Profile');

      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '2580');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '2580');
      await tapText(r, 'Set MPIN');
      await waitFor(() =>
        expect(r.getByText('4-digit MPIN lock enabled')).toBeTruthy(),
      );

      const { MockSQLiteDatabase: ActiveMockDb } =
        require('./mocks/expoSqlite') as typeof import('./mocks/expoSqlite');
      const origWithTx = ActiveMockDb.prototype.withTransactionAsync;

      let gateNextTx = true;
      let releaseTx!: () => void;
      const txGate = new Promise<void>((resolve) => {
        releaseTx = resolve;
      });
      let resolveTxHit!: () => void;
      const txHit = new Promise<void>((resolve) => {
        resolveTxHit = resolve;
      });

      const txSpy = jest
        .spyOn(ActiveMockDb.prototype, 'withTransactionAsync')
        .mockImplementation(async function (
          this: InstanceType<typeof ActiveMockDb>,
          task: () => Promise<void>,
        ) {
          if (gateNextTx) {
            gateNextTx = false;
            resolveTxHit();
            await txGate;
          }
          return origWithTx.call(this, task);
        });

      try {
        await act(async () => {
          fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', false);
          await txHit;
        });

        getPersistenceRegistry().secureStore.clear();
        await act(async () => {
          fireEvent(r.getByTestId('switch-mpin-lock'), 'valueChange', true);
        });
        await waitFor(() => {
          expect(r.getByTestId('mpin-setup-modal')).toBeTruthy();
        });

        await act(async () => {
          fireEvent(
            r.getByTestId('switch-biometric-unlock'),
            'valueChange',
            true,
          );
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
          expect(r.getByTestId('switch-biometric-unlock').props.value).toBe(
            false,
          );
        });
      } finally {
        txSpy.mockRestore();
      }

      const r2 = await restartApp(r);
      await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());
      expect(r2.queryByTestId('security-gate-lock')).toBeNull();
    });
  });

  describe('Gap 15: Unmounted modal sheet renderers never reopen modals or dismiss replacement sheets after await', () => {
    it('T5-G15-01: TenantFormSheet close-during-save never reopens TenantDetailSheet and AddExpenseSheet close-and-replace never dismisses NotificationsSheet', async () => {
      const r = await mountApp();

      const { MockSQLiteDatabase: ActiveMockDb } =
        require('./mocks/expoSqlite') as typeof import('./mocks/expoSqlite');
      const origWithTx = ActiveMockDb.prototype.withTransactionAsync;

      const makeTxGate = () => {
        let armed = true;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        let resolveHit!: () => void;
        const hit = new Promise<void>((resolve) => {
          resolveHit = resolve;
        });
        const spy = jest
          .spyOn(ActiveMockDb.prototype, 'withTransactionAsync')
          .mockImplementation(async function (
            this: InstanceType<typeof ActiveMockDb>,
            task: () => Promise<void>,
          ) {
            if (armed) {
              armed = false;
              resolveHit();
              await gate;
            }
            return origWithTx.call(this, task);
          });
        return { spy, hit, release };
      };

      // REPRO-G15A: TenantFormSheet edit close-during-save must not reopen TenantDetailSheet
      await pressTab(r, 'Tenants');
      await tapText(r, 'Aarav Mehta');
      await waitFor(() => expect(r.getByText('Edit')).toBeTruthy());
      await tapText(r, 'Edit');
      await waitFor(() => expect(r.getByTestId('tenant-form-sheet')).toBeTruthy());

      const gateA = makeTxGate();
      try {
        await act(async () => {
          fireEvent.changeText(
            r.getByTestId('tenant-form-name'),
            'Aarav Mehta Saved',
          );
        });
        await act(async () => {
          fireEvent.press(r.getByTestId('tenant-form-submit'));
          await gateA.hit;
        });

        await pressCloseButton(r);
        await waitFor(() =>
          expect(r.queryByTestId('tenant-form-sheet')).toBeNull(),
        );

        await act(async () => {
          gateA.release();
          await new Promise<void>((resolve) => setTimeout(resolve, 30));
        });

        expect(r.queryByTestId('tenant-detail-sheet')).toBeNull();
      } finally {
        gateA.spy.mockRestore();
      }

      // REPRO-G15B: AddExpenseSheet close-and-replace-with-NotificationsSheet must not dismiss NotificationsSheet
      await pressTab(r, 'Home');
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(
        r,
        /Water Tank Cleaning/i,
        'Late Pump Repair',
      );
      await changeInputByPlaceholder(r, /2500/i, '900');

      const gateB = makeTxGate();
      try {
        await act(async () => {
          fireEvent.press(r.getByText('Save Expense'));
          await gateB.hit;
        });

        await pressCloseButton(r);
        await waitFor(() =>
          expect(r.queryByTestId('add-expense-sheet')).toBeNull(),
        );
        await openNotificationsSheet(r);
        expect(r.getByTestId('notifications-sheet')).toBeTruthy();

        await act(async () => {
          gateB.release();
          await new Promise<void>((resolve) => setTimeout(resolve, 30));
        });

        expect(r.getByTestId('notifications-sheet')).toBeTruthy();
        expect(r.getByText('Action Alerts')).toBeTruthy();
      } finally {
        gateB.spy.mockRestore();
      }
    });
  });
});
