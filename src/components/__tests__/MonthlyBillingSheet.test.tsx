import React from 'react';
import { Alert, Linking, Share } from 'react-native';
import {
  act,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockClipboardSet = jest.fn(async (_text: string) => true);
const mockSharingIsAvailable = jest.fn(async () => true);
const mockSharingShare = jest.fn(async (_uri: string, _opts?: unknown) => undefined);
const mockViewShotCapture = jest.fn(
  async () => 'file:///mock-cache/rently-bill.png',
);

jest.mock('expo-clipboard', () => ({
  setStringAsync: (text: string) => mockClipboardSet(text),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockSharingIsAvailable(),
  shareAsync: (uri: string, opts?: unknown) => mockSharingShare(uri, opts),
}));

jest.mock('react-native-view-shot', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const MockViewShot = ReactLib.forwardRef(
    (
      { children, ...rest }: { children?: React.ReactNode },
      ref: React.Ref<unknown>,
    ) => {
      ReactLib.useImperativeHandle(ref, () => ({
        capture: () => mockViewShotCapture(),
      }));
      return ReactLib.createElement(
        View,
        { testID: 'mock-view-shot', ...rest },
        children,
      );
    },
  );
  return {
    __esModule: true,
    default: MockViewShot,
    captureRef: () => mockViewShotCapture(),
  };
});

import {
  initializeDatabase,
  resetDatabaseForTesting,
  type SQLiteDatabaseAdapter,
} from '../../db/database';
import { getOrBuildRentCycle, updateAppSettings } from '../../db/repository';
import { SEED_REFERENCE_NOW } from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import { PortfolioProvider, usePortfolioStore } from '../../state/usePortfolioStore';
import { ToastBanner, ToastProvider } from '../ToastBanner';
import { ModalProvider } from '../modals/ModalContext';
import { MonthlyBillingSheet } from '../modals/MonthlyBillingSheet';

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

jest.setTimeout(30000);

describe('MonthlyBillingSheet', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockSharingIsAvailable.mockResolvedValue(true);
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
    await initializeDatabase(db);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    if (activeRender) {
      await activeRender.unmount();
      activeRender = null;
    }
    await resetDatabaseForTesting();
  });

  async function mountBilling(
    tenantId: string,
    unitId: string,
    month = 11,
    year = 2026,
  ) {
    const onClose = jest.fn();
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ModalProvider>
              <ToastBanner />
              <ReadyGate>
                <MonthlyBillingSheet
                  payload={{ tenantId, unitId, month, year }}
                  onClose={onClose}
                />
              </ReadyGate>
            </ModalProvider>
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;
    await waitFor(() => {
      expect(r.getByText('Calculate & Save')).toBeTruthy();
      expect(r.getByText(/BILL upto/i)).toBeTruthy();
    });
    return { r, onClose };
  }

  it('toggles Bill Summary visibility and updates live receipt on Base Rent edit', async () => {
    const { r } = await mountBilling('t-1', 'U-101');

    expect(r.getByText('Aarav Mehta')).toBeTruthy();
    expect(r.getByText('Nov 2026')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByDisplayValue('28000'), '29500');
    });
    expect(r.getByText(/\+ Rs 29,500 \(rent\)/)).toBeTruthy();
    expect(r.getByText(/Total Rs 29,500 pending/)).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('bill-summary-toggle'));
    });
    expect(r.queryByText(/BILL upto/i)).toBeNull();

    await act(async () => {
      fireEvent.press(r.getByTestId('bill-summary-toggle'));
    });
    expect(r.getByText(/BILL upto/i)).toBeTruthy();
  });

  it('guards rapid month stepping < < > to land strictly on final period', async () => {
    const { r } = await mountBilling('t-1', 'U-101');
    const prev = r.getByLabelText('Previous month');
    const next = r.getByLabelText('Next month');

    await act(async () => {
      fireEvent.press(prev);
      fireEvent.press(prev);
      fireEvent.press(next);
    });

    await waitFor(() => {
      expect(r.getByText('Oct 2026')).toBeTruthy();
      expect(r.getByText(/BILL upto 31-Oct-2026/)).toBeTruthy();
    });
  });

  it('computes Electricity and Motor sub-meters with guards and reading date', async () => {
    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByText('Electricity'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Electricity Initial'), '1000');
      fireEvent.changeText(r.getByPlaceholderText('Electricity Final'), '900');
    });
    expect(
      r.getByText(
        'Final reading is below initial reading (clamped to 0 units).',
      ),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Electricity Final'), '1100');
      fireEvent.changeText(
        r.getByPlaceholderText('Reading Date (YYYY-MM-DD)'),
        '2026-11-09',
      );
    });
    expect(r.getByText('+ Rs 900')).toBeTruthy();
    expect(r.getByText('(Electricity {1,100-1,000}*9)')).toBeTruthy();
    expect(r.getByText('(Reading on 09-Nov-2026)')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByText('Motor'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Motor Initial'), '500');
      fireEvent.changeText(r.getByPlaceholderText('Motor Final'), '540');
      fireEvent.changeText(r.getByPlaceholderText('No. of People'), '0');
    });
    expect(r.getByText('No. of people clamped to minimum 1.')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('No. of People'), '2');
    });
    expect(r.getByText('+ Rs 180')).toBeTruthy();
    expect(r.getByText('(Motor {540-500}/2*9)')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByText('Electricity'));
    });
    expect(r.queryByText('(Electricity {1,100-1,000}*9)')).toBeNull();
  });

  it('renders carried-forward Electricity and Motor readings read-only when meters are disabled', async () => {
    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByText('Electricity'));
      fireEvent.press(r.getByText('Motor'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Electricity Initial'), '1000');
      fireEvent.changeText(r.getByPlaceholderText('Electricity Final'), '1100');
      fireEvent.changeText(r.getByPlaceholderText('Motor Initial'), '500');
      fireEvent.changeText(r.getByPlaceholderText('Motor Final'), '540');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
    });
    await waitFor(() => {
      expect(r.getByText('Saved!')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByLabelText('Next month'));
    });
    await waitFor(() => {
      expect(r.getByText('Dec 2026')).toBeTruthy();
      expect(r.getByPlaceholderText('Electricity Initial').props.value).toBe('1100');
      expect(r.getByPlaceholderText('Electricity Initial').props.editable).toBe(false);
      expect(r.getByPlaceholderText('Electricity Final').props.value).toBe('1100');
      expect(r.getByPlaceholderText('Motor Initial').props.value).toBe('540');
      expect(r.getByPlaceholderText('Motor Initial').props.editable).toBe(false);
      expect(r.getByPlaceholderText('Motor Final').props.value).toBe('540');
      expect(r.queryByPlaceholderText('Reading Date (YYYY-MM-DD)')).toBeNull();
    });
  });

  it('supports Water, Maintenance, Additional Expenses CRUD with unique tempIds and Alert delete', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _msg, buttons) => {
        const del = buttons?.find((b) => b.style === 'destructive');
        del?.onPress?.();
      });

    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByText('Water'));
      fireEvent.press(r.getByText('Maintenance'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Water Amount'), '200');
      fireEvent.changeText(r.getByPlaceholderText('Maintenance Amount'), '300');
    });
    expect(r.getByText('+ Rs 200 (Water)')).toBeTruthy();
    expect(r.getByText('+ Rs 300 (Maintenance)')).toBeTruthy();

    // Reject blank/zero additional expense
    await act(async () => {
      fireEvent.press(r.getByLabelText('Add additional expense'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/aunti ko diye/i), '   ');
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '0');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Add Expense'));
    });
    expect(r.getByText('Description is required.')).toBeTruthy();

    // Add two distinct expenses
    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/aunti ko diye/i),
        'aunti ko diye',
      );
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '500');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Add Expense'));
    });

    await act(async () => {
      fireEvent.press(r.getByLabelText('Add additional expense'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/aunti ko diye/i), 'Bulb');
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '100');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Add Expense'));
    });

    expect(r.getByText('+ Rs 500 (aunti ko diye)')).toBeTruthy();
    expect(r.getByText('+ Rs 100 (Bulb)')).toBeTruthy();

    // Edit first expense and delete second
    await act(async () => {
      fireEvent.press(r.getByText('aunti ko diye'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '650');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save'));
    });
    expect(r.getByText('+ Rs 650 (aunti ko diye)')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByText('Bulb'));
    });
    await act(async () => {
      fireEvent.press(r.getByText('Delete'));
    });
    expect(alertSpy).toHaveBeenCalled();
    expect(r.queryByText('Bulb')).toBeNull();
    expect(r.getByText('aunti ko diye')).toBeTruthy();
  });

  it('supports Payment History Add, Edit, Delete and persists Calculate & Save', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _msg, buttons) => {
        const del = buttons?.find((b) => b.style === 'destructive');
        del?.onPress?.();
      });

    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByLabelText('Add payment'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '-500');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Add Payment'));
    });
    expect(r.getByText('Payment amount must be greater than ₹0.')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/^Amount$/i), '5000');
      fireEvent.changeText(
        r.getByPlaceholderText(/Partial payment/i),
        'Partial cash',
      );
    });
    await act(async () => {
      fireEvent.press(r.getByText('Add Payment'));
    });

    expect(r.getByText('Partial cash')).toBeTruthy();
    expect(r.getByText('Received')).toBeTruthy();
    expect(r.getByText('- RS 5,000 already given')).toBeTruthy();
    expect(r.getByText('Pending ;- Rs 21,500')).toBeTruthy();

    // Edit payment to Online
    await act(async () => {
      fireEvent.press(r.getByText('Partial cash'));
    });
    await act(async () => {
      fireEvent.press(r.getByText('Online'));
      fireEvent.changeText(
        r.getByPlaceholderText(/Partial payment/i),
        'GPay ref 44',
      );
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save'));
    });
    expect(r.getByText('GPay ref 44')).toBeTruthy();

    // Save atomically
    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
    });
    await waitFor(() => {
      expect(r.getByText('Saved!')).toBeTruthy();
      expect(r.getByText('Bill saved successfully')).toBeTruthy();
    });

    const persisted = await getOrBuildRentCycle('t-2', 11, 2026, db);
    expect(persisted.amountPaid).toBe(5000);
    expect(persisted.pendingAmount).toBe(21500);
    expect(persisted.payments[0]?.note).toBe('GPay ref 44');

    // Delete payment
    await act(async () => {
      fireEvent.press(r.getByText('GPay ref 44'));
    });
    await act(async () => {
      fireEvent.press(r.getByText('Delete'));
    });
    expect(alertSpy).toHaveBeenCalled();
    expect(r.queryByText('GPay ref 44')).toBeNull();
  });

  it('auto carries forward closing meter reading and <PrevMonth> Left without duplication', async () => {
    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByText('Electricity'));
    });
    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText('Electricity Initial'), '100');
      fireEvent.changeText(r.getByPlaceholderText('Electricity Final'), '200');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
    });
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

    await act(async () => {
      fireEvent.press(r.getByLabelText('Next month'));
    });
    await waitFor(() => {
      expect(r.getByText('Dec 2026')).toBeTruthy();
      expect(r.getByText('November Left')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Electricity'));
    });
    expect(r.getAllByDisplayValue('200').length).toBeGreaterThanOrEqual(2);

    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
    });
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

    await act(async () => {
      fireEvent.press(r.getByLabelText('Previous month'));
    });
    await waitFor(() => expect(r.getByText('Nov 2026')).toBeTruthy());

    await act(async () => {
      fireEvent.press(r.getByLabelText('Next month'));
    });
    await waitFor(() => {
      expect(r.getByText('Dec 2026')).toBeTruthy();
      expect(r.getAllByText('November Left')).toHaveLength(1);
    });
  });

  it('handles Copy, Share PNG, valid Request UPI, and guards paid/invalid VPA', async () => {
    const canOpenSpy = jest
      .spyOn(Linking, 'canOpenURL')
      .mockResolvedValue(true);
    const openUrlSpy = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(undefined);
    jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    // 1. Overdue Riya Kapoor -> Copy, Share, Request UPI succeed
    const { r } = await mountBilling('t-2', 'U-102');

    await act(async () => {
      fireEvent.press(r.getByText('Copy'));
    });
    await waitFor(() => {
      expect(mockClipboardSet).toHaveBeenCalledWith(
        expect.stringContaining('BILL upto 30-Nov-2026'),
      );
      expect(r.getByText('Bill summary copied')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Share'));
    });
    await waitFor(() => {
      expect(mockViewShotCapture).toHaveBeenCalled();
      expect(mockSharingShare).toHaveBeenCalledWith(
        'file:///mock-cache/rently-bill.png',
        expect.objectContaining({ mimeType: 'image/png' }),
      );
    });

    await act(async () => {
      fireEvent.press(r.getByText('Request UPI'));
    });
    await waitFor(() => {
      expect(canOpenSpy).toHaveBeenCalled();
      expect(openUrlSpy).toHaveBeenCalledWith(
        expect.stringContaining('upi://pay?pa=arjun.khurana%40okicici'),
      );
    });

    await r.unmount();
    activeRender = null;

    // 2. Paid Aarav Mehta -> Request UPI blocked with inline error
    openUrlSpy.mockClear();
    const { r: rPaid } = await mountBilling('t-1', 'U-101');
    await act(async () => {
      fireEvent.press(rPaid.getByText('Request UPI'));
    });
    expect(rPaid.getByText('No pending balance due for UPI payment.')).toBeTruthy();
    expect(openUrlSpy).not.toHaveBeenCalled();

    await rPaid.unmount();
    activeRender = null;

    // 3. Blank/invalid VPA -> Request UPI blocked without calling Linking.openURL
    await updateAppSettings({ upiVpa: '' }, db);
    const { r: rBadVpa } = await mountBilling('t-2', 'U-102');
    await act(async () => {
      fireEvent.press(rBadVpa.getByText('Request UPI'));
    });
    expect(rBadVpa.getByText('Invalid UPI VPA address')).toBeTruthy();
    expect(openUrlSpy).not.toHaveBeenCalled();
  });

  it('surfaces inline load error with Retry, hides stale receipt/form state, and disables actions when stepMonth load fails', async () => {
    const { r } = await mountBilling('t-1', 'U-101');
    expect(r.getByText(/- RS 28,000 already given/)).toBeTruthy();

    const readSpy = jest
      .spyOn(db, 'getFirstAsync')
      .mockRejectedValueOnce(new Error('Disk I/O error reading Dec cycle'));

    await act(async () => {
      fireEvent.press(r.getByLabelText('Next month'));
    });

    await waitFor(() => {
      expect(r.getByText('Dec 2026')).toBeTruthy();
      expect(r.getByTestId('monthly-billing-load-error')).toBeTruthy();
      expect(r.getByText('Disk I/O error reading Dec cycle')).toBeTruthy();
    });

    expect(r.queryByTestId('receipt-card')).toBeNull();
    expect(r.queryByText(/- RS 28,000 already given/)).toBeNull();
    expect(r.queryByPlaceholderText('Base Rent')).toBeNull();

    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
      fireEvent.press(r.getByText('Copy'));
      fireEvent.press(r.getByText('Share'));
      fireEvent.press(r.getByText('Request UPI'));
    });
    expect(mockClipboardSet).not.toHaveBeenCalled();
    expect(mockSharingShare).not.toHaveBeenCalled();
    expect(r.queryByText('Saved!')).toBeNull();

    readSpy.mockRestore();
    await act(async () => {
      fireEvent.press(r.getByTestId('monthly-billing-retry-button'));
    });

    await waitFor(() => {
      expect(r.queryByTestId('monthly-billing-load-error')).toBeNull();
      expect(r.getByTestId('receipt-card')).toBeTruthy();
      expect(r.getByText(/BILL upto 31-Dec-2026/)).toBeTruthy();
    });
  });

  it('Gap 12: does not set Saved! on an unsaved stepped month when stepMonth occurs while saveBill is in flight', async () => {
    const origWithTx = db.withTransactionAsync.bind(db);
    let releaseSaveTx!: () => void;
    const saveTxGate = new Promise<void>((resolve) => {
      releaseSaveTx = resolve;
    });
    let resolveSaveTxHit!: () => void;
    const saveTxHit = new Promise<void>((resolve) => {
      resolveSaveTxHit = resolve;
    });
    let gateNextTx = false;

    db.withTransactionAsync = async (task) => {
      if (gateNextTx) {
        gateNextTx = false;
        resolveSaveTxHit();
        await saveTxGate;
      }
      return origWithTx(task);
    };

    const { r } = await mountBilling('t-1', 'U-101');
    expect(r.getByText('Nov 2026')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByDisplayValue('28000'), '29500');
    });

    gateNextTx = true;
    await act(async () => {
      fireEvent.press(r.getByText('Calculate & Save'));
      await saveTxHit;
    });

    await act(async () => {
      fireEvent.press(r.getByLabelText('Next month'));
    });

    await act(async () => {
      releaseSaveTx();
    });

    await waitFor(() => {
      expect(r.getByText('Dec 2026')).toBeTruthy();
      expect(r.getByText(/BILL upto 31-Dec-2026/)).toBeTruthy();
    });

    expect(r.queryByText('Saved!')).toBeNull();
    expect(r.queryByText('Bill saved successfully')).toBeNull();

    const persistedNov = await getOrBuildRentCycle('t-1', 11, 2026, db);
    expect(persistedNov.baseRent).toBe(29500);
  });
});
