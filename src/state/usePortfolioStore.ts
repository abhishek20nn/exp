import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { computePortfolioKpis } from '../domain/metrics';
import { initializeDatabase, type SQLiteDatabaseAdapter } from '../db/database';
import {
  addPortfolioExpense,
  applyUtilitySplit,
  archiveOrDeleteTenant,
  getMonthlyCashflowSeries,
  getOrBuildRentCycle,
  getPortfolioSnapshot,
  getSplitterDefaults,
  markRentPaid as markRentPaidRepo,
  saveBillComplete,
  updateAppSettings,
  upsertTenant,
  type AddPortfolioExpenseInput,
  type ApplyUtilitySplitInput,
  type ApplyUtilitySplitResult,
  type MarkRentPaidResult,
  type MonthlyCashflowPoint,
  type UpsertTenantInput,
} from '../db/repository';
import {
  DEFAULT_PERIOD_MONTH,
  DEFAULT_PERIOD_YEAR,
  SEED_REFERENCE_NOW,
  SEED_SPLITTER_DEFAULTS,
  type SplitterDefaults,
} from '../db/seed';
import type {
  AppSettings,
  PortfolioExpense,
  PortfolioKpis,
  PortfolioSnapshot,
  RentCycle,
  Tenant,
} from '../types/domain';

const EMPTY_KPIS: PortfolioKpis = {
  collectedRent: 0,
  totalPotentialRent: 0,
  totalUnits: 0,
  occupiedUnits: 0,
  vacantUnits: 0,
  overdueCount: 0,
  occupancyPct: 0,
  totalExpenses: 0,
  netOperatingIncome: 0,
  operatingMarginPct: 0,
};

export interface PortfolioStoreValue {
  snapshot: PortfolioSnapshot | null;
  kpis: PortfolioKpis;
  cashflowSeries: MonthlyCashflowPoint[];
  splitterDefaults: SplitterDefaults;
  activeMonth: number;
  activeYear: number;
  activeRentCycle: RentCycle | null;
  isLoading: boolean;
  isLoadingRentCycle: boolean;
  isSubmitting: boolean;
  error: string | null;
  getLastError: () => string | null;
  setPeriod: (month: number, year: number) => Promise<void>;
  refreshSnapshot: (month?: number, year?: number) => Promise<PortfolioSnapshot | null>;
  loadRentCycle: (
    tenantId: string,
    month?: number,
    year?: number,
  ) => Promise<RentCycle | null>;
  saveBill: (input: RentCycle) => Promise<RentCycle | null>;
  markRentPaid: (unitId: string) => Promise<MarkRentPaidResult | null>;
  logExpense: (input: AddPortfolioExpenseInput) => Promise<PortfolioExpense | null>;
  splitUtility: (
    input: Omit<ApplyUtilitySplitInput, 'month' | 'year'> & {
      month?: number;
      year?: number;
    },
  ) => Promise<ApplyUtilitySplitResult | null>;
  saveTenant: (input: UpsertTenantInput) => Promise<Tenant | null>;
  removeTenant: (tenantId: string, mode: 'archive' | 'delete') => Promise<boolean>;
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings | null>;
  clearError: () => void;
}

const PortfolioStoreContext = createContext<PortfolioStoreValue | null>(null);

export interface PortfolioProviderProps {
  children: React.ReactNode;
  db?: SQLiteDatabaseAdapter;
  initialMonth?: number;
  initialYear?: number;
  now?: Date;
}

export function PortfolioProvider({
  children,
  db,
  initialMonth = DEFAULT_PERIOD_MONTH,
  initialYear = DEFAULT_PERIOD_YEAR,
  now,
}: PortfolioProviderProps): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot | null>(null);
  const [cashflowSeries, setCashflowSeries] = useState<MonthlyCashflowPoint[]>([]);
  const [splitterDefaults, setSplitterDefaults] = useState<SplitterDefaults>(
    SEED_SPLITTER_DEFAULTS,
  );
  const [activeMonth, setActiveMonth] = useState<number>(initialMonth);
  const [activeYear, setActiveYear] = useState<number>(initialYear);
  const [activeRentCycle, setActiveRentCycle] = useState<RentCycle | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingRentCycle, setIsLoadingRentCycle] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  const lastErrorRef = useRef<string | null>(null);
  const isSubmittingRef = useRef<boolean>(false);
  const settingsQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const snapshotRequestRef = useRef<number>(0);
  const activeRequestRef = useRef<number>(0);
  const activeMonthRef = useRef<number>(initialMonth);
  const activeYearRef = useRef<number>(initialYear);
  const nowRef = useRef<Date | undefined>(now);
  nowRef.current = now;
  const resolvedDbRef = useRef<SQLiteDatabaseAdapter | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setLastError = useCallback((message: string | null) => {
    lastErrorRef.current = message;
    if (mountedRef.current) {
      setError(message);
    }
  }, []);

  const getLastError = useCallback(() => lastErrorRef.current, []);

  const ensureDatabase = useCallback(async (): Promise<SQLiteDatabaseAdapter> => {
    if (db) {
      await initializeDatabase(db);
      resolvedDbRef.current = db;
      return db;
    }
    if (resolvedDbRef.current) {
      return resolvedDbRef.current;
    }
    const conn = await initializeDatabase();
    resolvedDbRef.current = conn;
    return conn;
  }, [db]);

  const loadPeriodState = useCallback(
    async (month: number, year: number): Promise<PortfolioSnapshot | null> => {
      const requestId = ++snapshotRequestRef.current;
      if (mountedRef.current) {
        setIsLoading(true);
      }

      try {
        const conn = await ensureDatabase();
        const effectiveNow =
          nowRef.current ??
          (month === DEFAULT_PERIOD_MONTH && year === DEFAULT_PERIOD_YEAR
            ? SEED_REFERENCE_NOW
            : undefined);
        const [nextSnapshot, nextCashflow, nextSplitter] = await Promise.all([
          getPortfolioSnapshot(month, year, { db: conn, now: effectiveNow }),
          getMonthlyCashflowSeries(month, year, 6, conn),
          getSplitterDefaults(conn),
        ]);

        if (!mountedRef.current || requestId !== snapshotRequestRef.current) {
          return null;
        }

        setSnapshot(nextSnapshot);
        setCashflowSeries(nextCashflow);
        setSplitterDefaults(nextSplitter);
        setLastError(null);
        return nextSnapshot;
      } catch (err) {
        if (requestId === snapshotRequestRef.current) {
          setLastError(err instanceof Error ? err.message : 'Failed to load portfolio');
        }
        return null;
      } finally {
        if (mountedRef.current && requestId === snapshotRequestRef.current) {
          setIsLoading(false);
        }
      }
    },
    [ensureDatabase],
  );

  useEffect(() => {
    activeMonthRef.current = initialMonth;
    activeYearRef.current = initialYear;
    setActiveMonth(initialMonth);
    setActiveYear(initialYear);
    void loadPeriodState(initialMonth, initialYear);
  }, [db, initialMonth, initialYear, loadPeriodState]);

  const setPeriod = useCallback(
    async (month: number, year: number): Promise<void> => {
      activeMonthRef.current = month;
      activeYearRef.current = year;
      activeRequestRef.current += 1;
      if (mountedRef.current) {
        setIsLoadingRentCycle(false);
        setActiveMonth(month);
        setActiveYear(year);
      }
      await loadPeriodState(month, year);
    },
    [loadPeriodState],
  );

  const refreshSnapshot = useCallback(
    async (month?: number, year?: number): Promise<PortfolioSnapshot | null> => {
      const targetMonth = month ?? activeMonthRef.current;
      const targetYear = year ?? activeYearRef.current;
      return loadPeriodState(targetMonth, targetYear);
    },
    [loadPeriodState],
  );

  const loadRentCycle = useCallback(
    async (
      tenantId: string,
      month?: number,
      year?: number,
    ): Promise<RentCycle | null> => {
      const requestId = ++activeRequestRef.current;
      const targetMonth = month ?? activeMonthRef.current;
      const targetYear = year ?? activeYearRef.current;

      lastErrorRef.current = null;
      if (mountedRef.current) {
        setIsLoadingRentCycle(true);
        setActiveRentCycle(null);
        setError(null);
      }

      try {
        const conn = await ensureDatabase();
        const cycle = await getOrBuildRentCycle(
          tenantId,
          targetMonth,
          targetYear,
          conn,
        );

        if (!mountedRef.current || requestId !== activeRequestRef.current) {
          return null;
        }

        setActiveRentCycle(cycle);
        setLastError(null);
        return cycle;
      } catch (err) {
        if (requestId === activeRequestRef.current) {
          if (mountedRef.current) {
            setActiveRentCycle(null);
          }
          setLastError(err instanceof Error ? err.message : 'Failed to load rent cycle');
        }
        return null;
      } finally {
        if (mountedRef.current && requestId === activeRequestRef.current) {
          setIsLoadingRentCycle(false);
        }
      }
    },
    [ensureDatabase, setLastError],
  );

  const runExclusiveMutation = useCallback(
    async <T,>(
      task: (conn: SQLiteDatabaseAdapter) => Promise<T>,
      fallbackValue: T,
    ): Promise<T> => {
      if (isSubmittingRef.current) {
        return fallbackValue;
      }
      isSubmittingRef.current = true;
      lastErrorRef.current = null;
      if (mountedRef.current) {
        setIsSubmitting(true);
        setError(null);
      }

      try {
        const conn = await ensureDatabase();
        const result = await task(conn);
        await loadPeriodState(activeMonthRef.current, activeYearRef.current);
        return result;
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Operation failed');
        return fallbackValue;
      } finally {
        isSubmittingRef.current = false;
        if (mountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [ensureDatabase, loadPeriodState, setLastError],
  );

  const saveBill = useCallback(
    async (input: RentCycle): Promise<RentCycle | null> =>
      runExclusiveMutation(async (conn) => {
        const requestId = ++activeRequestRef.current;
        if (mountedRef.current) {
          setIsLoadingRentCycle(false);
        }
        const saved = await saveBillComplete(input, conn);
        if (mountedRef.current && requestId === activeRequestRef.current) {
          setActiveRentCycle(saved);
        }
        return saved;
      }, null),
    [runExclusiveMutation],
  );

  const markRentPaid = useCallback(
    async (unitId: string): Promise<MarkRentPaidResult | null> =>
      runExclusiveMutation((conn) => {
        activeRequestRef.current += 1;
        if (mountedRef.current) {
          setIsLoadingRentCycle(false);
        }
        return markRentPaidRepo(
          unitId,
          activeMonthRef.current,
          activeYearRef.current,
          conn,
        );
      }, null),
    [runExclusiveMutation],
  );

  const logExpense = useCallback(
    async (input: AddPortfolioExpenseInput): Promise<PortfolioExpense | null> =>
      runExclusiveMutation((conn) => addPortfolioExpense(input, conn), null),
    [runExclusiveMutation],
  );

  const splitUtility = useCallback(
    async (
      input: Omit<ApplyUtilitySplitInput, 'month' | 'year'> & {
        month?: number;
        year?: number;
      },
    ): Promise<ApplyUtilitySplitResult | null> =>
      runExclusiveMutation((conn) => {
        activeRequestRef.current += 1;
        if (mountedRef.current) {
          setIsLoadingRentCycle(false);
        }
        return applyUtilitySplit(
          {
            ...input,
            month: input.month ?? activeMonthRef.current,
            year: input.year ?? activeYearRef.current,
          },
          conn,
        );
      }, null),
    [runExclusiveMutation],
  );

  const saveTenant = useCallback(
    async (input: UpsertTenantInput): Promise<Tenant | null> =>
      runExclusiveMutation((conn) => upsertTenant(input, conn), null),
    [runExclusiveMutation],
  );

  const removeTenant = useCallback(
    async (tenantId: string, mode: 'archive' | 'delete'): Promise<boolean> =>
      runExclusiveMutation(async (conn) => {
        activeRequestRef.current += 1;
        if (mountedRef.current) {
          setIsLoadingRentCycle(false);
        }
        await archiveOrDeleteTenant(tenantId, mode, conn);
        return true;
      }, false),
    [runExclusiveMutation],
  );

  const saveSettings = useCallback(
    async (partial: Partial<AppSettings>): Promise<AppSettings | null> => {
      const queued = settingsQueueRef.current
        .catch(() => undefined)
        .then(async (): Promise<AppSettings | null> => {
          try {
            lastErrorRef.current = null;
            const conn = await ensureDatabase();
            const saved = await updateAppSettings(partial, conn);
            if (mountedRef.current) {
              setSnapshot((prev) =>
                prev ? { ...prev, settings: saved } : prev,
              );
              setLastError(null);
              await loadPeriodState(
                activeMonthRef.current,
                activeYearRef.current,
              );
            }
            return saved;
          } catch (err) {
            setLastError(err instanceof Error ? err.message : 'Operation failed');
            return null;
          }
        });
      settingsQueueRef.current = queued;
      return queued;
    },
    [ensureDatabase, loadPeriodState, setLastError],
  );

  const clearError = useCallback(() => {
    setLastError(null);
  }, [setLastError]);

  const kpis = useMemo(
    () => (snapshot ? computePortfolioKpis(snapshot) : EMPTY_KPIS),
    [snapshot],
  );

  const value = useMemo<PortfolioStoreValue>(
    () => ({
      snapshot,
      kpis,
      cashflowSeries,
      splitterDefaults,
      activeMonth,
      activeYear,
      activeRentCycle,
      isLoading,
      isLoadingRentCycle,
      isSubmitting,
      error,
      getLastError,
      setPeriod,
      refreshSnapshot,
      loadRentCycle,
      saveBill,
      markRentPaid,
      logExpense,
      splitUtility,
      saveTenant,
      removeTenant,
      saveSettings,
      clearError,
    }),
    [
      snapshot,
      kpis,
      cashflowSeries,
      splitterDefaults,
      activeMonth,
      activeYear,
      activeRentCycle,
      isLoading,
      isLoadingRentCycle,
      isSubmitting,
      error,
      getLastError,
      setPeriod,
      refreshSnapshot,
      loadRentCycle,
      saveBill,
      markRentPaid,
      logExpense,
      splitUtility,
      saveTenant,
      removeTenant,
      saveSettings,
      clearError,
    ],
  );

  return React.createElement(
    PortfolioStoreContext.Provider,
    { value },
    children,
  );
}

export function usePortfolioStore(): PortfolioStoreValue {
  const ctx = useContext(PortfolioStoreContext);
  if (!ctx) {
    throw new Error('usePortfolioStore must be used inside a PortfolioProvider');
  }
  return ctx;
}
