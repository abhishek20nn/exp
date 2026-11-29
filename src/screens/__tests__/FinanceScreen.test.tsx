import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Share } from 'react-native';
import {
  act,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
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
        capture: jest.fn(async () => 'file:///mock-cache/bill.png'),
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
    captureRef: jest.fn(async () => 'file:///mock-cache/bill.png'),
  };
});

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
import { PortfolioProvider, usePortfolioStore } from '../../state/usePortfolioStore';
import { ToastBanner, ToastProvider } from '../../components/ToastBanner';
import { BottomSheetModal } from '../../components/modals/BottomSheetModal';
import {
  getRegisteredModalRenderer,
  ModalProvider,
} from '../../components/modals/ModalContext';
import { FinanceScreen } from '../FinanceScreen';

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

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

jest.setTimeout(30000);

describe('FinanceScreen (M4)', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    jest.clearAllMocks();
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

  async function mountFinanceScreen() {
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ModalProvider>
              <ReadyGate>
                <FinanceScreen />
                <BottomSheetModal />
              </ReadyGate>
              <ToastBanner />
            </ModalProvider>
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;
    await waitFor(() => {
      expect(r.getByText('Finance & Rent')).toBeTruthy();
      expect(r.getByText('Aarav Mehta')).toBeTruthy();
    });
    return r;
  }

  it('registers add_expense and monthly_billing modals at module load', () => {
    expect(getRegisteredModalRenderer('add_expense')).toBeDefined();
    expect(getRegisteredModalRenderer('monthly_billing')).toBeDefined();
  });

  it('filters Ledger rows across All, Overdue, Paid and settles rent with double-tap lock', async () => {
    const r = await mountFinanceScreen();

    await act(async () => {
      fireEvent.press(r.getByText('Overdue'));
    });
    expect(r.getByText('Riya Kapoor')).toBeTruthy();
    expect(r.getByText('Neha Verma')).toBeTruthy();
    expect(r.getByText('Meera Kulkarni')).toBeTruthy();
    expect(r.queryByText('Aarav Mehta')).toBeNull();

    const markPaidButtons = r.getAllByText('Mark Paid');
    expect(markPaidButtons).toHaveLength(3);
    await act(async () => {
      fireEvent.press(markPaidButtons[1]);
      fireEvent.press(markPaidButtons[1]);
    });

    await waitFor(() => {
      expect(r.getByText('Marked A-03 rent as paid')).toBeTruthy();
      expect(r.queryByText('Neha Verma')).toBeNull();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Paid'));
    });
    expect(r.getByText('Aarav Mehta')).toBeTruthy();
    expect(r.getByText('Neha Verma')).toBeTruthy();
    expect(r.queryByText('Riya Kapoor')).toBeNull();

    await act(async () => {
      fireEvent.press(r.getByText('Aarav Mehta'));
    });
    await waitFor(() => {
      expect(r.getByText('Calculate & Save')).toBeTruthy();
    });
  });

  it('renders Expenses sub-tab banner, rows, and opens AddExpenseSheet from + Add', async () => {
    const r = await mountFinanceScreen();

    await act(async () => {
      fireEvent.press(r.getByText('Expenses'));
    });
    expect(r.getByText('Nov Expenses')).toBeTruthy();
    expect(r.getByText('₹25,650')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByText('+ Add'));
    });
    await waitFor(() => {
      expect(r.getByText('Log Property Expense')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/Water Tank Cleaning/i),
        'Water Tank Cleaning',
      );
      fireEvent.changeText(r.getByPlaceholderText('2500'), '2500');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save Expense'));
    });

    await waitFor(() => {
      expect(r.getByText('Expense added to ledger')).toBeTruthy();
      expect(r.getByText('₹28,150')).toBeTruthy();
      expect(r.getByText('-₹2,500')).toBeTruthy();
    });
  });

  it('supports Utility Splitter live sliders, zero-weight equal fallback, and Send Split Invoices', async () => {
    jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    const r = await mountFinanceScreen();

    await act(async () => {
      fireEvent.press(r.getByText('Splitter'));
    });
    expect(r.getByText('Shared Utility / Maintenance Pool')).toBeTruthy();
    expect(r.getByText('₹6,400')).toBeTruthy();
    expect(r.getByText(/U-101 \(30%\)/)).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(r.getByDisplayValue('6400'), '8000');
    });
    expect(r.getByText('₹8,000')).toBeTruthy();
    expect(r.getByText('₹2,400')).toBeTruthy();

    const sliders = r.getAllByRole('adjustable');
    for (const unitSlider of sliders.slice(1, 5)) {
      await act(async () => {
        fireEvent(unitSlider, 'valueChange', 0);
      });
    }
    expect(r.getAllByText('₹2,000')).toHaveLength(4);

    await act(async () => {
      fireEvent.press(r.getByText('Send Split Invoices'));
    });
    await waitFor(() => {
      expect(r.getByText('Utility invoices shared with 4 units')).toBeTruthy();
    });

    const snap = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db, now: SEED_REFERENCE_NOW },
    );
    expect(snap.activityLogs[0]?.message).toContain('utility split');
  });

  it('renders Reports NOI/margin and handles P&L Share export and dismissal gracefully', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValueOnce({ action: Share.sharedAction, activityType: undefined })
      .mockResolvedValueOnce({ action: Share.dismissedAction, activityType: undefined });

    const r = await mountFinanceScreen();

    await act(async () => {
      fireEvent.press(r.getByText('Reports'));
    });
    expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
    expect(r.getByText('₹2,44,350')).toBeTruthy();
    expect(r.getByText('91% net operating margin')).toBeTruthy();
    expect(r.getByText('₹2,70,000')).toBeTruthy();
    expect(r.getByText('₹25,650')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByText('Export November P&L Statement'));
    });
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledTimes(1);
      expect(r.getByText('Monthly P&L summary exported')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Export November P&L Statement'));
    });
    expect(shareSpy).toHaveBeenCalledTimes(2);
    expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
  });

  it('contains zero raw hex color literals in all M4 UI files', () => {
    const m4Files = [
      path.join(PROJECT_ROOT, 'src', 'screens', 'FinanceScreen.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'modals', 'AddExpenseSheet.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'modals', 'MonthlyBillingSheet.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'finance', 'LedgerSubTab.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'finance', 'ExpensesSubTab.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'finance', 'UtilitySplitterSubTab.tsx'),
      path.join(PROJECT_ROOT, 'src', 'components', 'finance', 'ReportsSubTab.tsx'),
    ];
    const hexRegex = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
    const violations: string[] = [];

    for (const filePath of m4Files) {
      const content = fs.readFileSync(filePath, 'utf8');
      content.split(/\r?\n/).forEach((line, idx) => {
        const matches = line.match(hexRegex);
        if (matches) {
          violations.push(
            `${path.relative(PROJECT_ROOT, filePath)}:${idx + 1}: ${matches.join(', ')}`,
          );
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
