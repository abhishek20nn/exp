import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { THEME } from '../src/theme';
import { allocateUtilitySplit } from '../src/domain/splitter';
import {
  changeInputByPlaceholder,
  changeTopmostInputByPlaceholder,
  mountApp,
  openBillForTenant,
  openNotificationsSheet,
  openRecordRentSheet,
  pressCloseButton,
  pressTab,
  restartApp,
  selectUnitInTenantFormIfPresent,
  tapElement,
  tapText,
  triggerAllReadingDatePickers,
} from './helpers/appLifecycle';
import {
  assertReceiptHasRequiredLines,
  assertUpiUriValid,
  SEED_KPIS,
  SEED_SPLITTER,
  scanUiFilesForRawHexColors,
} from './helpers/seedAssertions';
import { resetBiometricMock, setBiometricMock } from './mocks/expoLocalAuth';
import { getIoCaptures, setAutoConfirmAlert } from './mocks/ioDoubles';

jest.setTimeout(30000);

type FiberNode = {
  type?: unknown;
  memoizedProps?: Record<string, unknown> | null;
  return?: FiberNode | null;
};

function invokePressSync(element: Parameters<typeof fireEvent.press>[0]): void {
  let current: typeof element | null = element;
  while (current) {
    if (current.props?.disabled === true) {
      return;
    }
    const direct = current.props?.onPress as (() => void) | undefined;
    if (typeof direct === 'function') {
      direct();
      return;
    }
    let fiber = (current as unknown as { unstable_fiber?: FiberNode | null })
      .unstable_fiber;
    while (fiber) {
      const props = fiber.memoizedProps;
      if (props?.disabled === true) {
        return;
      }
      if (typeof props?.onPress === 'function') {
        (props.onPress as () => void)();
        return;
      }
      const nextFiber = fiber.return ?? null;
      if (!nextFiber || typeof nextFiber.type === 'string') {
        break;
      }
      fiber = nextFiber;
    }
    current = current.parent;
  }
  throw new Error('No onPress handler found on element or ancestors');
}

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RENTMANAGER_ROOT = 'F:\\EMPIRE D DRIVE\\rentmanager';

describe('Tier 4 — Real-World Landlord Workflows (14 Scenarios)', () => {
  it('T4-01: Morning Overdue Collection Sweep (₹2.70L -> ₹3.45L, 3M chart & cold restart)', async () => {
    const r = await mountApp();
    expect(r.getByText(SEED_KPIS.collectedLabel)).toBeTruthy();
    expect(r.getByText(SEED_KPIS.overdueLabel)).toBeTruthy();

    await openNotificationsSheet(r);
    await tapText(r, 'Mark Paid', 2);

    await openRecordRentSheet(r);
    await tapElement(r.getAllByText('Collect')[0]);

    await tapText(r, '3M');
    await waitFor(() => {
      expect(r.getByText('₹3.45L')).toBeTruthy();
      expect(r.getByText('12')).toBeTruthy();
      expect(r.getByText('01')).toBeTruthy();
      expect(r.getByText('92%')).toBeTruthy();
    });

    const r2 = await restartApp(r);
    expect(r2.getByText('₹3.45L')).toBeTruthy();
    expect(r2.getByText('01')).toBeTruthy();
  });

  it('T4-02: Full Sub-Meter Billing, Partial Pay & WhatsApp Receipt (10,080 -> 5,080 pending)', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');

    await tapElement(r.getByLabelText(/Next month/i));
    await tapElement(r.getByLabelText(/Next month/i));
    await waitFor(() => expect(r.getByText('Jan 2027')).toBeTruthy());

    const rentInput = r.getByDisplayValue('28000');
    await act(async () => {
      fireEvent.changeText(rentInput, '8000');
    });

    await tapText(r, 'Electricity');
    await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
    await changeInputByPlaceholder(r, /Electricity Final/i, '1100');

    await tapText(r, 'Motor');
    await changeInputByPlaceholder(r, /Motor Initial/i, '500');
    await changeInputByPlaceholder(r, /Motor Final/i, '540');

    await triggerAllReadingDatePickers(r, new Date(2026, 0, 9));

    await tapText(r, 'Water');
    await changeInputByPlaceholder(r, /Water Amount/i, '200');
    await tapText(r, 'Maintenance');
    await changeInputByPlaceholder(r, /Maintenance Amount/i, '300');

    await tapElement(r.getByLabelText(/Add additional expense/i));
    await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
    await tapText(r, 'Add Expense');

    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
    await changeInputByPlaceholder(r, /Partial payment/i, 'Partial payment');
    await tapText(r, 'Add Payment');

    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

    await tapText(r, 'Copy');
    await tapText(r, 'Share');

    const io = getIoCaptures();
    const copied = io.copiedTexts.slice(-1)[0];
    assertReceiptHasRequiredLines(copied, [
      '+ Rs 8,000 (rent)',
      '+ Rs 900',
      '(Electricity {1,100-1,000}*9)',
      '+ Rs 180',
      '(Motor {540-500}/2*9)',
      '+ Rs 200 (Water)',
      '+ Rs 300 (Maintenance)',
      '+ Rs 500 (aunti ko diye)',
      'Total Rs 10,080 pending',
      '- RS 5,000 already given',
      'Pending ;- Rs 5,080',
    ]);
    expect(io.capturedViews.length).toBeGreaterThan(0);
  });

  it('T4-03: Next-Month Rollover & Auto Carry-Forward Settlement with UPI Request', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');

    await tapElement(r.getByLabelText(/Next month/i));
    await tapElement(r.getByLabelText(/Next month/i));
    const rentInput = r.getByDisplayValue('28000');
    await act(async () => {
      fireEvent.changeText(rentInput, '8000');
    });
    await tapText(r, 'Electricity');
    await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
    await changeInputByPlaceholder(r, /Electricity Final/i, '1100');
    await tapText(r, 'Motor');
    await changeInputByPlaceholder(r, /Motor Initial/i, '500');
    await changeInputByPlaceholder(r, /Motor Final/i, '540');
    await tapText(r, 'Water');
    await changeInputByPlaceholder(r, /Water Amount/i, '200');
    await tapText(r, 'Maintenance');
    await changeInputByPlaceholder(r, /Maintenance Amount/i, '300');
    await tapElement(r.getByLabelText(/Add additional expense/i));
    await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
    await tapText(r, 'Add Expense');
    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
    await tapText(r, 'Add Payment');
    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

    await tapElement(r.getByLabelText(/Next month/i));
    await waitFor(() => {
      expect(r.getByText('Feb 2027')).toBeTruthy();
      expect(r.getAllByDisplayValue('1100').length).toBeGreaterThanOrEqual(2);
      expect(r.getAllByDisplayValue('540').length).toBeGreaterThanOrEqual(2);
      expect(r.getByText('January Left')).toBeTruthy();
    });

    await tapText(r, 'Calculate & Save');
    await tapElement(r.getByLabelText(/Previous month/i));
    await tapElement(r.getByLabelText(/Next month/i));
    expect(r.getAllByText('January Left')).toHaveLength(1);

    await tapText(r, 'Request UPI');
    const url = getIoCaptures().openedUrls.slice(-1)[0];
    assertUpiUriValid(url, { am: 33080 });
  });

  it('T4-04: December-to-January Year-Boundary Rollover (Dec 2025 -> Jan 2026)', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Neha Verma');
    for (let i = 0; i < 11; i += 1) {
      await tapElement(r.getByLabelText(/Previous month/i));
    }
    await waitFor(() => expect(r.getByText('Dec 2025')).toBeTruthy());
    await tapText(r, 'Electricity');
    await changeInputByPlaceholder(r, /Electricity Initial/i, '800');
    await changeInputByPlaceholder(r, /Electricity Final/i, '850');
    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

    await tapElement(r.getByLabelText(/Next month/i));
    await waitFor(() => {
      expect(r.getByText('Jan 2026')).toBeTruthy();
      expect(r.getAllByDisplayValue('850').length).toBeGreaterThanOrEqual(2);
      expect(r.getByText('December Left')).toBeTruthy();
    });
  });

  it('T4-05: Spatial Blueprint Inspection & Vacant Unit Onboarding (U-202 -> 4/4, 100%)', async () => {
    const r = await mountApp();
    await pressTab(r, 'Properties');
    await tapText(r, '202');
    await tapText(r, 'Share Unit Listing');
    await waitFor(() => {
      expect(r.getByText('Listing link copied for Unit 202')).toBeTruthy();
    });

    await pressTab(r, 'Tenants');
    await tapText(r, /\+ Add Renter/i);
    await changeInputByPlaceholder(r, /Renter Name/i, 'Kiran Bedi');
    await changeInputByPlaceholder(r, /Monthly Rent/i, '19500');
    await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
    await selectUnitInTenantFormIfPresent(r);
    await tapText(r, 'Add Renter');

    await pressTab(r, 'Properties');
    await waitFor(() => {
      expect(r.getByText('4/4')).toBeTruthy();
      expect(r.queryByText('VACANT')).toBeNull();
    });
    await pressTab(r, 'Home');
    expect(r.getByText('100%')).toBeTruthy();
  });

  it('T4-06: Odd-Rupee Utility Pool Split & Expense Reconciliation (₹6,401)', async () => {
    const pureOdd = allocateUtilitySplit(6401, [...SEED_SPLITTER.weights]);
    expect(pureOdd.reduce((s, x) => s + x.amount, 0)).toBe(6401);

    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Expenses');
    await tapText(r, '+ Add');
    await changeInputByPlaceholder(
      r,
      /Water Tank Cleaning/i,
      'Borewell Motor Servicing',
    );
    await changeInputByPlaceholder(r, /2500/i, '6401');
    await tapText(r, 'Save Expense');

    await tapText(r, 'Splitter');
    const poolInput = r.getByDisplayValue('6400');
    await act(async () => {
      fireEvent.changeText(poolInput, '6401');
    });
    expect(r.getByText('₹6,401')).toBeTruthy();

    const sliders = r.getAllByRole('adjustable');
    for (const s of sliders.slice(1, 5)) {
      await act(async () => {
        fireEvent(s, 'valueChange', 0);
      });
    }
    await waitFor(() => {
      expect(r.queryByText('₹0')).toBeNull();
    });

    await tapText(r, 'Send Split Invoices');
    await tapText(r, 'Reports');
    expect(r.getByText('₹32,051')).toBeTruthy();
    await tapText(r, 'Export November P&L Statement');
    expect(getIoCaptures().sharedPayloads.length).toBeGreaterThan(0);
  });

  it('T4-07: Lease Expiry Triage & Tenant Outreach (Meera 11d, Riya 22d, extend lease)', async () => {
    const r = await mountApp();
    await pressTab(r, 'Tenants');
    expect(r.getByText(/Ends in 11d/)).toBeTruthy();
    expect(r.getByText(/Ends in 22d/)).toBeTruthy();

    await changeInputByPlaceholder(
      r,
      'Search tenant, unit, or building...',
      'Meera',
    );
    await tapText(r, 'Meera Kulkarni');
    expect(r.getByText('Verified')).toBeTruthy();
    await tapText(r, 'Send Reminder');
    expect(r.getByText('Reminder sent to Meera Kulkarni')).toBeTruthy();

    await tapText(r, 'Meera Kulkarni');
    await tapText(r, '+91 98331 64022');
    expect(getIoCaptures().openedUrls.length).toBeGreaterThan(0);
  });

  it('T4-08: Multi-Installment Payment & Unsaved Item Isolation across Edit/Delete & Save', async () => {
    setAutoConfirmAlert('confirm');
    try {
      const r = await mountApp();
      await openBillForTenant(r, 'Kabir Nair');

      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'Tap fix');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '400');
      await tapText(r, 'Add Expense');

      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'Paint');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '600');
      await tapText(r, 'Add Expense');

      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '10000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'First');
      await tapText(r, 'Add Payment');

      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '15000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Second');
      await tapText(r, 'Online');
      await tapText(r, 'Add Payment');

      await tapText(r, 'Tap fix');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '450');
      await tapText(r, 'Save');

      await tapText(r, 'First');
      await tapText(r, 'Delete');

      await waitFor(() => {
        expect(r.getByText('Paint')).toBeTruthy();
        expect(r.getByText('Second')).toBeTruthy();
        expect(r.queryByText('First')).toBeNull();
      });

      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      const r2 = await restartApp(r);
      await openBillForTenant(r2, 'Kabir Nair');
      await waitFor(() => {
        expect(r2.getByText('Paint')).toBeTruthy();
        expect(r2.getByText('Second')).toBeTruthy();
        expect(r2.getByText(/\+ Rs 450 \(Tap fix\)/)).toBeTruthy();
      });
    } finally {
      setAutoConfirmAlert('none');
    }
  });

  it('T4-09: Tenant Archive, Unarchive & Cascade Delete Hygiene across cold restart', async () => {
    setAutoConfirmAlert('confirm');
    try {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'Test Renter');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '15000');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await selectUnitInTenantFormIfPresent(r);
      await tapText(r, 'Add Renter');
      await waitFor(() => expect(r.getByText('Test Renter')).toBeTruthy());

      await tapText(r, 'Test Renter');
      await tapText(r, 'Archive');
      await pressTab(r, 'Home');
      await waitFor(() => expect(r.getByText('03')).toBeTruthy());

      await pressTab(r, 'Tenants');
      await tapText(r, /Archived/i);
      await waitFor(() => expect(r.getByText('Test Renter')).toBeTruthy());
      await tapText(r, 'Test Renter');
      await waitFor(() => expect(r.getByText('Unarchive')).toBeTruthy());
      await tapText(r, 'Unarchive');
      await waitFor(() => expect(r.getByText('Test Renter')).toBeTruthy());

      await tapText(r, 'Test Renter');
      await tapText(r, 'Delete');
      await waitFor(() => expect(r.queryByText('Test Renter')).toBeNull());
      const r2 = await restartApp(r);
      await pressTab(r2, 'Tenants');
      expect(r2.queryByText('Test Renter')).toBeNull();
    } finally {
      setAutoConfirmAlert('none');
    }
  });

  it('T4-10: App Security Gate Lifecycle (UPI VPA, MPIN 2580, Wrong PIN, Biometric Unlock)', async () => {
    setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
    try {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      const vpaInput = r.getByDisplayValue('arjun.khurana@okicici');
      await act(async () => {
        fireEvent.changeText(vpaInput, 'arjun@okaxis');
      });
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

      const r2 = await restartApp(r);
      await changeInputByPlaceholder(r2, /MPIN/i, 'ab99');
      expect(r2.getByDisplayValue('99')).toBeTruthy();
      await changeInputByPlaceholder(r2, /MPIN/i, '1111');
      await tapText(r2, 'Login with MPIN');
      await waitFor(() => expect(r2.getByText('Invalid MPIN')).toBeTruthy());

      await changeInputByPlaceholder(r2, /MPIN/i, '2580');
      await tapText(r2, 'Login with MPIN');
      await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());

      const r3 = await restartApp(r2);
      await tapText(r3, 'Use Biometric');
      await waitFor(() => expect(r3.getByText('COLLECTED')).toBeTruthy());
    } finally {
      resetBiometricMock();
    }
  });

  it('T4-11: Rapid User Stress: Double-Tap Mark Paid, Expense Save & Month Switch Race Guard', async () => {
    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Overdue');
    const markPaidBtn = r.getAllByText('Mark Paid')[1];
    await act(async () => {
      invokePressSync(markPaidBtn);
      invokePressSync(markPaidBtn);
    });

    await tapText(r, 'All');
    await openBillForTenant(r, 'Aarav Mehta');
    const prev = r.getByLabelText(/Previous month/i);
    const next = r.getByLabelText(/Next month/i);
    await act(async () => {
      invokePressSync(prev);
      invokePressSync(prev);
      invokePressSync(prev);
      invokePressSync(next);
    });
    await waitFor(() => {
      expect(r.getByText('Sep 2026')).toBeTruthy();
      expect(r.getByText(/BILL upto 30-Sep-2026/)).toBeTruthy();
    });
    await pressCloseButton(r);

    await tapText(r, '+ Expense');
    await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Valve');
    await changeInputByPlaceholder(r, /2500/i, '700');
    const saveExp = r.getByText('Save Expense');
    await act(async () => {
      invokePressSync(saveExp);
      invokePressSync(saveExp);
    });
    await tapText(r, 'Expenses');
    await waitFor(() => {
      expect(r.getAllByText('Valve')).toHaveLength(1);
    });
  });

  it('T4-12: All-Units-Settled & Zero-Overdue Portfolio State (₹3.61L, 00 overdue, empty alerts)', async () => {
    const r = await mountApp();
    for (const _ of [0, 1, 2]) {
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
    }
    await waitFor(() => {
      expect(r.getByText('₹3.61L')).toBeTruthy();
      expect(r.getByText('00')).toBeTruthy();
      expect(r.queryByTestId('alerts-bell-dot')).toBeNull();
    });

    await openRecordRentSheet(r);
    expect(
      r.getByText('All occupied units are paid for November!'),
    ).toBeTruthy();
    await tapElement(r.getByTestId('bottom-sheet-backdrop'));

    await pressTab(r, 'Finance');
    await tapText(r, 'Overdue');
    expect(r.queryByText('Mark Paid')).toBeNull();
    await tapText(r, 'Reports');
    expect(r.getByText('₹3,60,500')).toBeTruthy();
  });

  it('T4-13: Design System, Typography, Touch Target & Zero-Raw-Hex Static Compliance', async () => {
    expect(scanUiFilesForRawHexColors(PROJECT_ROOT)).toEqual([]);
    expect(THEME.layout.archGridSize).toBe(20);
    expect(THEME.layout.minTouchTarget).toBeGreaterThanOrEqual(48);
    expect(THEME.fonts.displayBold).toBe('SpaceGrotesk_700Bold');
    expect(THEME.fonts.bodyRegular).toBe('Inter_400Regular');
    expect(THEME.fonts.tabular.fontVariant).toEqual(['tabular-nums']);
    expect(fs.existsSync(path.join(RENTMANAGER_ROOT, '.git', 'HEAD'))).toBe(true);

    const r = await mountApp();
    for (const tab of ['Home', 'Properties', 'Finance', 'Tenants', 'Profile'] as const) {
      await pressTab(r, tab);
    }
    await tapText(r, 'Inspect Design System & Tokens');
    await waitFor(() => {
      expect(r.getByText(new RegExp(THEME.colors.accentLime, 'i'))).toBeTruthy();
    });
  });

  it('T4-14: End-to-End Multi-Building, Chart, Splitter, Share & Cold-Restart Persistence Simulation', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const r = await mountApp();
      await tapText(r, '3M');
      await pressTab(r, 'Properties');
      for (const building of ['PrimeNest Duplex', 'Aurora Residences', 'Skyline Suites']) {
        await tapText(r, building);
        expect(r.getByText('Interactive Blueprint')).toBeTruthy();
      }
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      await tapText(r, 'Send Split Invoices');
      await openBillForTenant(r, 'Riya Kapoor');
      await tapText(r, 'Copy');
      await tapText(r, 'Request UPI');
      await waitFor(() => {
        expect(getIoCaptures().copiedTexts.length).toBeGreaterThan(0);
        expect(getIoCaptures().openedUrls.length).toBeGreaterThan(0);
      });

      const r2 = await restartApp(r);
      expect(r2.getByText('RENTLY.')).toBeTruthy();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });
});
