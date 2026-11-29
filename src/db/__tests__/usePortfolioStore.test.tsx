import React, { useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import type { SQLiteBindParams } from 'expo-sqlite';
import {
  PortfolioProvider,
  usePortfolioStore,
  type PortfolioStoreValue,
} from '../../state/usePortfolioStore';
import { resetDatabaseForTesting, type SQLiteDatabaseAdapter } from '../database';
import { getPortfolioSnapshot } from '../repository';
import { SEED_REFERENCE_NOW } from '../seed';
import { createNodeSqliteAdapter } from './nodeSqliteAdapter';

function StoreHarness({
  onStore,
}: {
  onStore: (store: PortfolioStoreValue) => void;
}): null {
  const store = usePortfolioStore();
  useEffect(() => {
    onStore(store);
  }, [onStore, store]);
  return null;
}

describe('usePortfolioStore reactive state, mutex, and race guard', () => {
  let db: SQLiteDatabaseAdapter;

  beforeEach(async () => {
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
  });

  afterEach(async () => {
    await resetDatabaseForTesting();
  });

  it('hydrates baseline portfolio and immediately refreshes KPIs after mutations (Bug #9)', async () => {
    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    expect(latestStore.kpis.collectedRent).toBe(270000);
    expect(latestStore.kpis.overdueCount).toBe(3);
    expect(latestStore.kpis.totalExpenses).toBe(25650);
    expect(latestStore.cashflowSeries).toHaveLength(6);

    await act(async () => {
      const res = await latestStore.markRentPaid('U-102');
      expect(res?.alreadyPaid).toBe(false);
    });

    expect(latestStore.kpis.collectedRent).toBe(296500);
    expect(latestStore.kpis.overdueCount).toBe(2);

    await act(async () => {
      await latestStore.logExpense({
        propertyId: 'prop-1',
        title: 'Water Tank Cleaning',
        category: 'Maintenance',
        amount: 1000,
        expenseDate: '2026-11-28',
      });
    });

    expect(latestStore.kpis.totalExpenses).toBe(26650);
    expect(latestStore.kpis.netOperatingIncome).toBe(269850);
  });

  it('blocks concurrent double-tap mutations via synchronous isSubmitting mutex', async () => {
    const baseDb = db;
    let isInitTx = true;
    let releaseSlowWrite!: () => void;
    const slowWriteStarted = new Promise<void>((resolve) => {
      const originalTx = baseDb.withTransactionAsync.bind(baseDb);
      db = {
        ...baseDb,
        withTransactionAsync: async (task) => {
          if (isInitTx) {
            isInitTx = false;
            return originalTx(task);
          }
          return originalTx(async () => {
            resolve();
            await new Promise<void>((done) => {
              releaseSlowWrite = done;
            });
            await task();
          });
        },
      };
    });

    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    await act(async () => {
      const firstPromise = latestStore.markRentPaid('U-102');
      const secondPromise = latestStore.markRentPaid('A-03');

      expect(await secondPromise).toBeNull();
      await slowWriteStarted;
      releaseSlowWrite();
      const firstRes = await firstPromise;
      expect(firstRes?.alreadyPaid).toBe(false);
    });

    expect(latestStore.isSubmitting).toBe(false);
    expect(latestStore.kpis.overdueCount).toBe(2);
    expect(latestStore.kpis.collectedRent).toBe(296500);
  });

  it('discards stale out-of-order loadRentCycle responses using activeRequestRef', async () => {
    const baseDb = db;
    let slowGateResolve!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      slowGateResolve = resolve;
    });
    let slowReadReachedResolve!: () => void;
    const slowReadReached = new Promise<void>((resolve) => {
      slowReadReachedResolve = resolve;
    });
    let slowReadTriggered = false;

    const raceDb: SQLiteDatabaseAdapter = {
      ...baseDb,
      getFirstAsync: async <T,>(source: string, params?: SQLiteBindParams) => {
        if (
          !slowReadTriggered &&
          source.includes('FROM tenants WHERE id = ?') &&
          Array.isArray(params) &&
          params[0] === 't-1'
        ) {
          slowReadTriggered = true;
          slowReadReachedResolve();
          await slowGate;
        }
        return baseDb.getFirstAsync<T>(source, params);
      },
    };

    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={raceDb} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    let t1Result: unknown;
    let t2Result: unknown;

    await act(async () => {
      const p1 = latestStore.loadRentCycle('t-1', 11, 2026);
      const p2 = latestStore.loadRentCycle('t-2', 11, 2026);
      await slowReadReached;
      slowGateResolve();
      [t1Result, t2Result] = await Promise.all([p1, p2]);
    });

    expect(t1Result).toBeNull();
    expect((t2Result as { tenantId: string } | null)?.tenantId).toBe('t-2');
    expect(latestStore.activeRentCycle?.tenantId).toBe('t-2');
    expect(latestStore.isLoadingRentCycle).toBe(false);
  });

  it('invalidates in-flight loadRentCycle when saveBill executes so late slow load cannot revert activeRentCycle', async () => {
    const baseDb = db;
    let slowGateResolve!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      slowGateResolve = resolve;
    });
    let slowReadReachedResolve!: () => void;
    const slowReadReached = new Promise<void>((resolve) => {
      slowReadReachedResolve = resolve;
    });
    let shouldStall = false;
    let stalledOnce = false;

    const raceDb: SQLiteDatabaseAdapter = {
      ...baseDb,
      getAllAsync: async <T,>(source: string, params?: SQLiteBindParams) => {
        const rows = await baseDb.getAllAsync<T>(source, params);
        if (
          shouldStall &&
          !stalledOnce &&
          source.includes('FROM bill_payments WHERE rent_cycle_id = ?')
        ) {
          stalledOnce = true;
          slowReadReachedResolve();
          await slowGate;
        }
        return rows;
      },
    };

    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={raceDb} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    let initialCycle!: Awaited<ReturnType<PortfolioStoreValue['loadRentCycle']>>;
    await act(async () => {
      initialCycle = await latestStore.loadRentCycle('t-2', 11, 2026);
    });
    expect(initialCycle?.electricityAmount).toBe(0);

    shouldStall = true;
    let lateLoadResult: unknown;
    let savedResult!: Awaited<ReturnType<PortfolioStoreValue['saveBill']>>;

    await act(async () => {
      const slowLoadPromise = latestStore.loadRentCycle('t-2', 11, 2026);
      await slowReadReached;

      const savePromise = latestStore.saveBill({
        ...initialCycle!,
        electricityEnabled: true,
        electricityInitialReading: 0,
        electricityFinalReading: 100,
        electricityMultiplier: 9,
      });

      slowGateResolve();
      [lateLoadResult, savedResult] = await Promise.all([
        slowLoadPromise,
        savePromise,
      ]);
    });

    expect(lateLoadResult).toBeNull();
    expect(savedResult?.electricityAmount).toBe(900);
    expect(latestStore.activeRentCycle?.electricityAmount).toBe(900);
    expect(latestStore.isLoadingRentCycle).toBe(false);
  });

  it('exercises saveBill, splitUtility, saveTenant, removeTenant, saveSettings, and setPeriod with immediate refresh', async () => {
    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    await act(async () => {
      const cycle = await latestStore.loadRentCycle('t-2', 11, 2026);
      expect(cycle).not.toBeNull();
      const saved = await latestStore.saveBill({
        ...cycle!,
        electricityEnabled: true,
        electricityInitialReading: 0,
        electricityFinalReading: 100,
        electricityMultiplier: 9,
      });
      expect(saved?.electricityAmount).toBe(900);
      expect(saved?.totalDue).toBe(27400);
    });

    await act(async () => {
      const splitRes = await latestStore.splitUtility({
        propertyId: 'prop-1',
        utilityTotal: 6400,
        allocations: [
          { unitId: 'U-101', weight: 30 },
          { unitId: 'U-102', weight: 25 },
          { unitId: 'U-201', weight: 25 },
          { unitId: 'U-202', weight: 20 },
        ],
      });
      expect(splitRes?.updatedTenantIds).toEqual(['t-1', 't-2', 't-3']);
    });
    expect(latestStore.splitterDefaults.utilityTotal).toBe(6400);

    let createdTenantId = '';
    await act(async () => {
      const tenant = await latestStore.saveTenant({
        name: 'Karan Malhotra',
        monthlyRent: 19500,
        unitId: 'U-202',
        kycVerified: true,
        leaseStartDate: '2026-11-05',
        leaseEndDate: '2027-11-05',
      });
      expect(tenant).not.toBeNull();
      createdTenantId = tenant!.id;
    });
    expect(latestStore.kpis.occupiedUnits).toBe(12);

    await act(async () => {
      const removed = await latestStore.removeTenant(createdTenantId, 'archive');
      expect(removed).toBe(true);
    });
    expect(latestStore.kpis.occupiedUnits).toBe(11);

    await act(async () => {
      const settings = await latestStore.saveSettings({
        mpinEnabled: true,
        defaultMotorPeople: 3,
      });
      expect(settings?.mpinEnabled).toBe(true);
      expect(settings?.defaultMotorPeople).toBe(3);
    });
    expect(latestStore.snapshot?.settings.mpinEnabled).toBe(true);

    await act(async () => {
      await latestStore.setPeriod(12, 2026);
    });
    expect(latestStore.activeMonth).toBe(12);
    expect(latestStore.activeYear).toBe(2026);
    expect(latestStore.snapshot?.periodLabel).toBe('Dec 2026');
  });

  it('serializes concurrent saveSettings calls without dropping the second toggle', async () => {
    let latestStore!: PortfolioStoreValue;

    await act(async () => {
      render(
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <StoreHarness
            onStore={(s) => {
              latestStore = s;
            }}
          />
        </PortfolioProvider>,
      );
    });

    await waitFor(() => {
      expect(latestStore.isLoading).toBe(false);
      expect(latestStore.snapshot).not.toBeNull();
    });

    let firstRes!: Awaited<ReturnType<PortfolioStoreValue['saveSettings']>>;
    let secondRes!: Awaited<ReturnType<PortfolioStoreValue['saveSettings']>>;

    await act(async () => {
      const p1 = latestStore.saveSettings({ autoReminders: false });
      const p2 = latestStore.saveSettings({ cloudBackup: false });
      [firstRes, secondRes] = await Promise.all([p1, p2]);
    });

    expect(firstRes?.autoReminders).toBe(false);
    expect(secondRes?.autoReminders).toBe(false);
    expect(secondRes?.cloudBackup).toBe(false);
    expect(latestStore.snapshot?.settings.autoReminders).toBe(false);
    expect(latestStore.snapshot?.settings.cloudBackup).toBe(false);

    const persisted = await getPortfolioSnapshot(11, 2026, {
      db,
      now: SEED_REFERENCE_NOW,
    });
    expect(persisted.settings.autoReminders).toBe(false);
    expect(persisted.settings.cloudBackup).toBe(false);
  });
});
