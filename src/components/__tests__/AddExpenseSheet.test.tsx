import React from 'react';
import {
  act,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
import { ToastBanner, ToastProvider } from '../ToastBanner';
import { ModalProvider } from '../modals/ModalContext';
import { AddExpenseSheet } from '../modals/AddExpenseSheet';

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

describe('AddExpenseSheet', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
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

  async function mountSheet(onClose = jest.fn(), propertyId?: string) {
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ModalProvider>
              <ToastBanner />
              <ReadyGate>
                <AddExpenseSheet
                  payload={propertyId ? { propertyId } : undefined}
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
      expect(r.getByText('Log Property Expense')).toBeTruthy();
    });
    return { r, onClose };
  }

  it('blocks blank title and amounts below ₹50 without closing', async () => {
    const onClose = jest.fn();
    const { r } = await mountSheet(onClose);

    await act(async () => {
      fireEvent.changeText(r.getByPlaceholderText(/Water Tank Cleaning/i), '   ');
      fireEvent.changeText(r.getByPlaceholderText('2500'), '500');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save Expense'));
    });
    expect(r.getByText('Enter an expense description.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/Water Tank Cleaning/i),
        'Small Repair',
      );
    });

    for (const badAmount of ['0', '-100', '49']) {
      await act(async () => {
        fireEvent.changeText(r.getByPlaceholderText('2500'), badAmount);
      });
      await act(async () => {
        fireEvent.press(r.getByText('Save Expense'));
      });
      expect(r.getByText('Amount must be at least ₹50.')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    }
  });

  it('blocks invalid calendar date in YYYY-MM-DD input', async () => {
    const onClose = jest.fn();
    const { r } = await mountSheet(onClose);

    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/Water Tank Cleaning/i),
        'Gate Fix',
      );
      fireEvent.changeText(r.getByPlaceholderText('2500'), '500');
      fireEvent.changeText(r.getByPlaceholderText('YYYY-MM-DD'), '2026-02-30');
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save Expense'));
    });

    expect(
      r.getByText('Enter a valid date in YYYY-MM-DD format.'),
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('persists exact boundary amount ₹50 with selected category and property', async () => {
    const onClose = jest.fn();
    const { r } = await mountSheet(onClose, 'prop-1');

    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/Water Tank Cleaning/i),
        'Key Duplicate',
      );
      fireEvent.changeText(r.getByPlaceholderText('2500'), '50');
      fireEvent.press(r.getByText('Repairs'));
    });
    await act(async () => {
      fireEvent.press(r.getByText('Save Expense'));
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(r.getByText('Expense added to ledger')).toBeTruthy();
    });

    const snapshot = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db, now: SEED_REFERENCE_NOW },
    );
    const created = snapshot.expenses.find((e) => e.title === 'Key Duplicate');
    expect(created).toBeDefined();
    expect(created?.amount).toBe(50);
    expect(created?.category).toBe('Repairs');
    expect(created?.propertyId).toBe('prop-1');
  });

  it('prevents duplicate inserts on rapid double-tap of Save Expense', async () => {
    const onClose = jest.fn();
    const { r } = await mountSheet(onClose);

    await act(async () => {
      fireEvent.changeText(
        r.getByPlaceholderText(/Water Tank Cleaning/i),
        'Bulb Pack',
      );
      fireEvent.changeText(r.getByPlaceholderText('2500'), '200');
    });

    const saveBtn = r.getByText('Save Expense');
    await act(async () => {
      fireEvent.press(saveBtn);
      fireEvent.press(saveBtn);
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    const snapshot = await getPortfolioSnapshot(
      DEFAULT_PERIOD_MONTH,
      DEFAULT_PERIOD_YEAR,
      { db, now: SEED_REFERENCE_NOW },
    );
    const matches = snapshot.expenses.filter((e) => e.title === 'Bulb Pack');
    expect(matches).toHaveLength(1);
  });
});
