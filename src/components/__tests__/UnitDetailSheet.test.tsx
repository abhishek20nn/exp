import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initializeDatabase, resetDatabaseForTesting, type SQLiteDatabaseAdapter } from '../../db/database';
import { SEED_REFERENCE_NOW } from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import { PortfolioProvider, usePortfolioStore } from '../../state/usePortfolioStore';
import { ToastProvider } from '../ToastBanner';
import { ModalProvider } from '../modals/ModalContext';
import { formatUtcDate, UnitDetailSheet } from '../modals/UnitDetailSheet';

function ReadyGate({ children }: { children: React.ReactNode }): React.JSX.Element | null {
  const { snapshot } = usePortfolioStore();
  if (!snapshot) {
    return null;
  }
  return <>{children}</>;
}

describe('UnitDetailSheet & formatUtcDate', () => {
  let db: SQLiteDatabaseAdapter;

  beforeEach(async () => {
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
  });

  afterEach(async () => {
    await resetDatabaseForTesting();
  });

  it('formats valid UTC dates, respects timezone offsets, and rejects impossible calendar dates', () => {
    expect(formatUtcDate('2024-02-29')).toBe('29 Feb 2024');
    expect(formatUtcDate('2024-12-31T20:00:00-05:00')).toBe('01 Jan 2025');
    expect(formatUtcDate('2025-02-29')).toBe('N/A');
    expect(formatUtcDate('2025-04-31')).toBe('N/A');
    expect(formatUtcDate('')).toBe('N/A');
    expect(formatUtcDate('   ')).toBe('N/A');
    expect(formatUtcDate(null)).toBe('N/A');
    expect(formatUtcDate('not-a-date')).toBe('N/A');
  });

  it.each([
    { leaseEnd: '2024-02-29', expected: '29 Feb 2024' },
    { leaseEnd: '2024-12-31T20:00:00-05:00', expected: '01 Jan 2025' },
    { leaseEnd: '2025-02-29', expected: 'N/A' },
    { leaseEnd: '', expected: 'N/A' },
  ])(
    'renders lease end date "$expected" in UnitDetailSheet for SQLite end_date "$leaseEnd"',
    async ({ leaseEnd, expected }) => {
      await initializeDatabase(db);
      await db.runAsync(
        "UPDATE leases SET end_date = ? WHERE unit_id = ? AND status = 'active'",
        [leaseEnd, 'U-101'],
      );

      const r = await render(
        <SafeAreaProvider>
          <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
            <ToastProvider>
              <ModalProvider>
                <ReadyGate>
                  <UnitDetailSheet
                    payload={{ propertyId: 'prop-1', unitId: 'U-101' }}
                    onClose={() => {}}
                  />
                </ReadyGate>
              </ModalProvider>
            </ToastProvider>
          </PortfolioProvider>
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(r.getByTestId('unit-detail-sheet')).toBeTruthy();
        expect(r.getByText(expected)).toBeTruthy();
      });

      await act(async () => {
        await r.unmount();
      });
    },
  );
});
