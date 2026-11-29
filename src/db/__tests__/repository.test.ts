import { computePortfolioKpis } from '../../domain/metrics';
import { initializeDatabase, resetDatabaseForTesting, type SQLiteDatabaseAdapter } from '../database';
import {
  addPortfolioExpense,
  applyUtilitySplit,
  archiveOrDeleteTenant,
  getMonthlyCashflowSeries,
  getOrBuildRentCycle,
  getPortfolioSnapshot,
  markRentPaid,
  saveBillComplete,
  updateAppSettings,
  upsertTenant,
} from '../repository';
import { SEED_REFERENCE_NOW, seedDatabaseIfEmpty } from '../seed';
import { createNodeSqliteAdapter } from './nodeSqliteAdapter';

describe('SQLite schema, seed, and ACID repository integration', () => {
  let db: SQLiteDatabaseAdapter;

  beforeEach(async () => {
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
    await initializeDatabase(db);
  });

  afterEach(async () => {
    await resetDatabaseForTesting();
  });

  describe('schema constraints and foreign keys', () => {
    it('creates all 10 tables, enables foreign keys, and enforces UNIQUE/CHECK constraints', async () => {
      const fk = await db.getFirstAsync<{ foreign_keys: number }>(
        'PRAGMA foreign_keys;',
      );
      expect(fk?.foreign_keys).toBe(1);

      const tables = await db.getAllAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC`,
      );
      const tableNames = tables.map((t) => t.name);
      expect(tableNames).toEqual(
        expect.arrayContaining([
          'properties',
          'units',
          'tenants',
          'leases',
          'rent_cycles',
          'additional_expenses',
          'bill_payments',
          'expenses',
          'activity_logs',
          'app_settings',
        ]),
      );

      await expect(
        db.runAsync(
          `INSERT INTO rent_cycles (id, lease_id, tenant_id, month, year, status, updated_at)
           VALUES ('dup-rc', 'lease-1', 't-1', 11, 2026, 'paid', '2026-11-28T00:00:00Z')`,
        ),
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO rent_cycles (id, lease_id, tenant_id, month, year, motor_number_of_people, status, updated_at)
           VALUES ('bad-motor', 'lease-1', 't-1', 12, 2026, 0, 'pending', '2026-11-28T00:00:00Z')`,
        ),
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO expenses (id, property_id, title, category, amount, expense_date, created_at)
           VALUES ('bad-exp', 'prop-1', 'Too Small', 'Repairs', 49, '2026-11-20', '2026-11-20T00:00:00Z')`,
        ),
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO bill_payments (id, rent_cycle_id, amount, payment_date, payment_type, note, created_at)
           VALUES ('bad-pay', 'rc-2026-11-t-1', 0, '2026-11-20', 'cash', null, '2026-11-20T00:00:00Z')`,
        ),
      ).rejects.toThrow();
    });
  });

  describe('idempotent seed and prototype baseline metrics', () => {
    it('seeds exact prototype portfolio counts, KPIs, lease daysLeft, and 6M cashflow', async () => {
      const reseeded = await seedDatabaseIfEmpty(db);
      expect(reseeded).toBe(false);

      const snapshot = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });

      expect(snapshot.properties).toHaveLength(3);
      expect(snapshot.tenants).toHaveLength(11);
      expect(snapshot.expenses).toHaveLength(4);
      expect(snapshot.activityLogs).toHaveLength(3);
      expect(snapshot.periodLabel).toBe('Nov 2026');

      const kpis = computePortfolioKpis(snapshot);
      expect(kpis).toEqual({
        collectedRent: 270000,
        totalPotentialRent: 380000,
        totalUnits: 12,
        occupiedUnits: 11,
        vacantUnits: 1,
        overdueCount: 3,
        occupancyPct: 92,
        totalExpenses: 25650,
        netOperatingIncome: 244350,
        operatingMarginPct: 91,
      });

      const overduePendingSum = snapshot.tenants
        .filter((entry) => entry.status === 'overdue')
        .reduce((sum, entry) => sum + entry.pendingAmount, 0);
      expect(overduePendingSum).toBe(90500);

      const daysLeftByTenant = new Map(
        snapshot.tenants.map((entry) => [entry.tenant.id, entry.daysLeft]),
      );
      expect(daysLeftByTenant.get('t-1')).toBe(259);
      expect(daysLeftByTenant.get('t-2')).toBe(22);
      expect(daysLeftByTenant.get('t-6')).toBe(43);
      expect(daysLeftByTenant.get('t-10')).toBe(11);
      expect(daysLeftByTenant.get('t-11')).toBe(298);

      const cashflow = await getMonthlyCashflowSeries(11, 2026, 6, db);
      expect(cashflow.map((c) => c.label)).toEqual([
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
      ]);
      expect(cashflow.map((c) => c.rentCollected)).toEqual([
        215000, 230000, 224000, 248000, 255000, 270000,
      ]);
      expect(cashflow.map((c) => c.expensesTotal)).toEqual([
        18000, 22000, 15500, 31000, 19000, 25650,
      ]);
    });
  });

  describe('ACID transaction rollback', () => {
    it('rolls back parent rent_cycles and child deletions on mid-transaction failure', async () => {
      const initialCycle = await getOrBuildRentCycle('t-2', 11, 2026, db);
      const savedBaseline = await saveBillComplete(
        {
          ...initialCycle,
          electricityEnabled: true,
          electricityInitialReading: 100,
          electricityFinalReading: 120,
          electricityMultiplier: 9,
          additionalExpenses: [
            {
              id: 'temp-ae-1',
              description: 'Gate Key',
              amount: 200,
              expenseDate: '2026-11-10',
            },
          ],
          payments: [
            {
              id: 'temp-bp-1',
              amount: 5000,
              paymentDate: '2026-11-12',
              paymentType: 'cash',
              note: 'Advance',
            },
          ],
        },
        db,
      );

      const originalRunAsync = db.runAsync.bind(db);
      const faultyDb: SQLiteDatabaseAdapter = {
        execAsync: db.execAsync.bind(db),
        getFirstAsync: db.getFirstAsync.bind(db),
        getAllAsync: db.getAllAsync.bind(db),
        withTransactionAsync: db.withTransactionAsync.bind(db),
        runAsync: async (source, params) => {
          if (source.includes('INSERT INTO activity_logs')) {
            throw new Error('Injected mid-transaction failure');
          }
          return originalRunAsync(source, params);
        },
      };

      await expect(
        saveBillComplete(
          {
            ...savedBaseline,
            baseRent: 99999,
            additionalExpenses: [],
            payments: [],
          },
          faultyDb,
        ),
      ).rejects.toThrow('Injected mid-transaction failure');

      const reloaded = await getOrBuildRentCycle('t-2', 11, 2026, db);
      expect(reloaded.baseRent).toBe(26500);
      expect(reloaded.additionalExpenses).toHaveLength(1);
      expect(reloaded.additionalExpenses[0].description).toBe('Gate Key');
      expect(reloaded.payments).toHaveLength(1);
      expect(reloaded.payments[0].amount).toBe(5000);
      expect(reloaded.payments[0].note).toBe('Advance');
    });
  });

  describe('markRentPaid idempotency', () => {
    it('prevents duplicate payments and activity logs on concurrent double-tap', async () => {
      const logsBefore = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM activity_logs',
      );

      const [first, second] = await Promise.all([
        markRentPaid('U-102', 11, 2026, db),
        markRentPaid('U-102', 11, 2026, db),
      ]);

      expect(first.alreadyPaid).toBe(false);
      expect(first.amountPaidNow).toBe(26500);
      expect(second.alreadyPaid).toBe(true);
      expect(second.amountPaidNow).toBe(0);

      const paymentRows = await db.getAllAsync<{ amount: number; note: string | null }>(
        `SELECT bp.amount, bp.note
         FROM bill_payments bp
         JOIN rent_cycles rc ON rc.id = bp.rent_cycle_id
         WHERE rc.tenant_id = 't-2' AND rc.month = 11 AND rc.year = 2026`,
      );
      expect(paymentRows).toHaveLength(1);
      expect(paymentRows[0].amount).toBe(26500);

      const logsAfter = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM activity_logs',
      );
      expect((logsAfter?.count ?? 0) - (logsBefore?.count ?? 0)).toBe(1);
    });
  });

  describe('getOrBuildRentCycle meter inheritance & carry-forward', () => {
    it('carries forward previous readings and "<PrevMonth> Left" on unsaved, saved, and Jan->Dec rollover bills with deduplication', async () => {
      // 1. Save Nov 2026 for t-2 with readings, reading dates, payment note, and unpaid balance
      const novInitial = await getOrBuildRentCycle('t-2', 11, 2026, db);
      await saveBillComplete(
        {
          ...novInitial,
          electricityEnabled: true,
          electricityInitialReading: 100,
          electricityFinalReading: 150,
          electricityMultiplier: 9,
          electricityReadingDate: '2026-11-28',
          motorEnabled: true,
          motorInitialReading: 20,
          motorFinalReading: 40,
          motorMultiplier: 9,
          motorNumberOfPeople: 2,
          motorReadingDate: '2026-11-27',
          payments: [
            {
              id: 'temp-pay-nov',
              amount: 10000,
              paymentDate: '2026-11-10',
              paymentType: 'online',
              note: 'UPI part 1',
            },
          ],
        },
        db,
      );

      // Verify reading dates and payment note round-trip (Bugs #7 & #8)
      const reloadedNov = await getOrBuildRentCycle('t-2', 11, 2026, db);
      expect(reloadedNov.electricityReadingDate).toBe('2026-11-28');
      expect(reloadedNov.motorReadingDate).toBe('2026-11-27');
      expect(reloadedNov.payments[0].note).toBe('UPI part 1');
      // 26500 + (50*9=450) + (20/2*9=90) - 10000 = 17040
      expect(reloadedNov.pendingAmount).toBe(17040);

      // 2. Unsaved Dec 2026 inherits closing readings and "November Left"
      const decUnsaved = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(decUnsaved.electricityInitialReading).toBe(150);
      expect(decUnsaved.motorInitialReading).toBe(40);
      expect(
        decUnsaved.additionalExpenses.some(
          (e) => e.description === 'November Left' && e.amount === 17040,
        ),
      ).toBe(true);

      // 3. Pre-saved Dec 2026 WITHOUT carry-forward still receives "November Left" (Bug #12)
      await db.runAsync(
        `INSERT INTO rent_cycles (
          id, lease_id, tenant_id, month, year, base_rent, total_due, amount_paid, pending_amount, status, updated_at
        ) VALUES ('rc-2026-12-t-2', 'lease-2', 't-2', 12, 2026, 26500, 26500, 0, 26500, 'pending', '2026-12-01T00:00:00Z')`,
      );
      const decSaved = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(
        decSaved.additionalExpenses.filter((e) => e.description === 'November Left'),
      ).toHaveLength(1);
      expect(decSaved.totalDue).toBe(26500 + 17040);

      // 4. Match A & Match B prevent duplicates on saved bill
      await db.runAsync(
        `INSERT INTO additional_expenses (id, rent_cycle_id, description, amount, expense_date, created_at)
         VALUES ('ae-match-a', 'rc-2026-12-t-2', '  november left  ', 17040, '2026-12-01', '2026-12-01T00:00:00Z')`,
      );
      const decDedupA = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(decDedupA.additionalExpenses).toHaveLength(1);

      await db.runAsync(
        `UPDATE additional_expenses SET description = 'Nov left due', amount = 17040.5 WHERE id = 'ae-match-a'`,
      );
      const decDedupB = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(decDedupB.additionalExpenses).toHaveLength(1);

      // 5. January 2026 rolls back to December 2025 ("December Left")
      await db.runAsync(
        `INSERT INTO rent_cycles (
          id, lease_id, tenant_id, month, year, base_rent,
          electricity_final_reading, motor_final_reading,
          total_due, amount_paid, pending_amount, status, updated_at
        ) VALUES ('rc-2025-12-t-2', 'lease-2', 't-2', 12, 2025, 26500, 88, 15, 26500, 20000, 6500, 'partial', '2025-12-15T00:00:00Z')`,
      );
      const jan2026 = await getOrBuildRentCycle('t-2', 1, 2026, db);
      expect(jan2026.electricityInitialReading).toBe(88);
      expect(jan2026.motorInitialReading).toBe(15);
      expect(
        jan2026.additionalExpenses.some(
          (e) => e.description === 'December Left' && e.amount === 6500,
        ),
      ).toBe(true);
    });
  });

  describe('applyUtilitySplit conservation and vacant unit safety', () => {
    it('conserves exact integer rupees across all allocations and persists only to occupied units', async () => {
      const oddResult = await applyUtilitySplit(
        {
          propertyId: 'prop-1',
          month: 11,
          year: 2026,
          utilityTotal: 6401,
          allocations: [
            { unitId: 'U-101', weight: 30 },
            { unitId: 'U-102', weight: 25 },
            { unitId: 'U-201', weight: 25 },
            { unitId: 'U-202', weight: 20 },
          ],
        },
        db,
      );

      const sumOdd = oddResult.allocations.reduce((s, a) => s + a.amount, 0);
      expect(sumOdd).toBe(6401);
      expect(oddResult.updatedTenantIds).toEqual(['t-1', 't-2', 't-3']);
      const u101Odd = oddResult.allocations.find((a) => a.unitId === 'U-101');
      const u102Odd = oddResult.allocations.find((a) => a.unitId === 'U-102');
      const u201Odd = oddResult.allocations.find((a) => a.unitId === 'U-201');
      const u202Odd = oddResult.allocations.find((a) => a.unitId === 'U-202');
      expect(u202Odd).toEqual({
        unitId: 'U-202',
        weight: 20,
        sharePct: 20,
        amount: 1280,
      });

      const t1Cycle = await getOrBuildRentCycle('t-1', 11, 2026, db);
      const t2Cycle = await getOrBuildRentCycle('t-2', 11, 2026, db);
      const t3Cycle = await getOrBuildRentCycle('t-3', 11, 2026, db);
      expect(t1Cycle.utilitySplitAmount).toBe(u101Odd?.amount);
      expect(t2Cycle.utilitySplitAmount).toBe(u102Odd?.amount);
      expect(t3Cycle.utilitySplitAmount).toBe(u201Odd?.amount);
      expect(t1Cycle.totalDue).toBe(28000 + (u101Odd?.amount ?? 0));
      expect(
        t1Cycle.utilitySplitAmount +
          t2Cycle.utilitySplitAmount +
          t3Cycle.utilitySplitAmount +
          (u202Odd?.amount ?? 0),
      ).toBe(6401);

      const u202CyclesAfterOdd = await db.getAllAsync<{ id: string }>(
        `SELECT rc.id
         FROM rent_cycles rc
         JOIN leases l ON l.id = rc.lease_id
         WHERE l.unit_id = 'U-202'`,
      );
      expect(u202CyclesAfterOdd).toHaveLength(0);

      const prop1Standard = await applyUtilitySplit(
        {
          propertyId: 'prop-1',
          month: 11,
          year: 2026,
          utilityTotal: 6400,
          allocations: [
            { unitId: 'U-101', weight: 30 },
            { unitId: 'U-102', weight: 25 },
            { unitId: 'U-201', weight: 25 },
            { unitId: 'U-202', weight: 20 },
          ],
        },
        db,
      );
      expect(
        prop1Standard.allocations.reduce((s, a) => s + a.amount, 0),
      ).toBe(6400);
      const u101Alloc = prop1Standard.allocations.find(
        (a) => a.unitId === 'U-101',
      );
      const u102Alloc = prop1Standard.allocations.find(
        (a) => a.unitId === 'U-102',
      );
      const u201Alloc = prop1Standard.allocations.find(
        (a) => a.unitId === 'U-201',
      );
      const u202Alloc = prop1Standard.allocations.find(
        (a) => a.unitId === 'U-202',
      );
      expect(u101Alloc?.amount).toBe(1920);
      expect(u102Alloc?.amount).toBe(1600);
      expect(u201Alloc?.amount).toBe(1600);
      expect(u202Alloc?.amount).toBe(1280);

      const c1 = await getOrBuildRentCycle('t-1', 11, 2026, db);
      const c2 = await getOrBuildRentCycle('t-2', 11, 2026, db);
      const c3 = await getOrBuildRentCycle('t-3', 11, 2026, db);
      expect(c1.utilitySplitAmount).toBe(u101Alloc?.amount);
      expect(c2.utilitySplitAmount).toBe(u102Alloc?.amount);
      expect(c3.utilitySplitAmount).toBe(u201Alloc?.amount);
      expect(
        c1.utilitySplitAmount +
          c2.utilitySplitAmount +
          c3.utilitySplitAmount +
          (u202Alloc?.amount ?? 0),
      ).toBe(6400);

      const u202CyclesAfterStandard = await db.getAllAsync<{ id: string }>(
        `SELECT rc.id
         FROM rent_cycles rc
         JOIN leases l ON l.id = rc.lease_id
         WHERE l.unit_id = 'U-202'`,
      );
      expect(u202CyclesAfterStandard).toHaveLength(0);

      const zeroWeightResult = await applyUtilitySplit(
        {
          propertyId: 'prop-1',
          month: 11,
          year: 2026,
          utilityTotal: 6401,
          allocations: [
            { unitId: 'U-101', weight: 0 },
            { unitId: 'U-102', weight: 0 },
            { unitId: 'U-201', weight: 0 },
            { unitId: 'U-202', weight: 0 },
          ],
        },
        db,
      );
      expect(
        zeroWeightResult.allocations.reduce((s, a) => s + a.amount, 0),
      ).toBe(6401);

      await archiveOrDeleteTenant('t-1', 'archive', db);
      await archiveOrDeleteTenant('t-2', 'archive', db);
      await archiveOrDeleteTenant('t-3', 'archive', db);

      await expect(
        applyUtilitySplit(
          {
            propertyId: 'prop-1',
            month: 11,
            year: 2026,
            utilityTotal: 1000,
            allocations: [
              { unitId: 'U-101', weight: 30 },
              { unitId: 'U-102', weight: 25 },
              { unitId: 'U-201', weight: 25 },
              { unitId: 'U-202', weight: 20 },
            ],
          },
          db,
        ),
      ).rejects.toThrow(
        'Cannot apply non-zero utility split without at least one occupied unit',
      );
    });
  });

  describe('tenant upsert, archive exclusion, and cascade delete', () => {
    it('supports tenant create/edit, archive exclusion from active dues, and cascade delete', async () => {
      // Create new tenant on vacant U-202
      const created = await upsertTenant(
        {
          name: 'Ishaan Verma',
          phone: '+91 98111 22233',
          monthlyRent: 19500,
          unitId: 'U-202',
          kycVerified: true,
          leaseStartDate: '2026-11-05',
          leaseEndDate: '2027-11-05',
        },
        db,
      );
      expect(created.isActive).toBe(true);

      // Edit t-2
      const updatedT2 = await upsertTenant(
        {
          id: 't-2',
          name: 'Riya Kapoor-Singh',
          monthlyRent: 27000,
          kycVerified: true,
        },
        db,
      );
      expect(updatedT2.name).toBe('Riya Kapoor-Singh');
      expect(updatedT2.monthlyRent).toBe(27000);

      // Archive t-2: must disappear from active snapshot, free U-102 as vacant, and drop overdue arrears
      await archiveOrDeleteTenant('t-2', 'archive', db);
      const afterArchive = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      expect(afterArchive.tenants.some((e) => e.tenant.id === 't-2')).toBe(false);
      const u102 = afterArchive.properties[0].units.find((u) => u.id === 'U-102');
      expect(u102?.status).toBe('vacant');
      expect(u102?.pendingAmount).toBe(0);
      const kpisAfterArchive = computePortfolioKpis(afterArchive);
      // Was 3 overdue (t-2, t-6, t-10) + created t on U-202 (overdue since unpaid Nov) => 3
      expect(kpisAfterArchive.overdueCount).toBe(3);

      // Delete t-6: cascades leases, rent_cycles, additional_expenses, bill_payments while unit A-03 stays intact
      const t6Cycle = await getOrBuildRentCycle('t-6', 11, 2026, db);
      await saveBillComplete(
        {
          ...t6Cycle,
          additionalExpenses: [
            {
              id: 'temp-t6-exp',
              description: 'Repair',
              amount: 300,
              expenseDate: '2026-11-10',
            },
          ],
          payments: [
            {
              id: 'temp-t6-pay',
              amount: 1000,
              paymentDate: '2026-11-12',
              paymentType: 'cash',
            },
          ],
        },
        db,
      );

      await archiveOrDeleteTenant('t-6', 'delete', db);
      expect(
        await db.getFirstAsync('SELECT id FROM tenants WHERE id = ?', ['t-6']),
      ).toBeNull();
      expect(
        await db.getFirstAsync('SELECT id FROM leases WHERE tenant_id = ?', ['t-6']),
      ).toBeNull();
      expect(
        await db.getFirstAsync('SELECT id FROM rent_cycles WHERE tenant_id = ?', ['t-6']),
      ).toBeNull();
      expect(
        await db.getAllAsync(
          'SELECT id FROM additional_expenses WHERE rent_cycle_id = ?',
          ['rc-2026-11-t-6'],
        ),
      ).toHaveLength(0);
      expect(
        await db.getAllAsync(
          'SELECT id FROM bill_payments WHERE rent_cycle_id = ?',
          ['rc-2026-11-t-6'],
        ),
      ).toHaveLength(0);
      const unitA03 = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM units WHERE id = ?',
        ['A-03'],
      );
      expect(unitA03?.id).toBe('A-03');
    });
  });

  describe('expenses and app settings validation', () => {
    it('validates expense inputs and persists app settings safely', async () => {
      await expect(
        addPortfolioExpense(
          {
            propertyId: 'prop-1',
            title: '   ',
            category: 'Maintenance',
            amount: 500,
            expenseDate: '2026-11-25',
          },
          db,
        ),
      ).rejects.toThrow();

      await expect(
        addPortfolioExpense(
          {
            propertyId: 'prop-1',
            title: 'Bulb',
            category: 'Maintenance',
            amount: 40,
            expenseDate: '2026-11-25',
          },
          db,
        ),
      ).rejects.toThrow();

      const added = await addPortfolioExpense(
        {
          propertyId: 'prop-2',
          title: 'Lobby Paint Touchup',
          category: 'Repairs',
          amount: 1350,
          expenseDate: '2026-11-26',
        },
        db,
      );
      expect(added.propertyName).toBe('Aurora Residences');

      await expect(
        updateAppSettings({ defaultMotorPeople: 0 }, db),
      ).rejects.toThrow();
      await expect(
        updateAppSettings({ upiVpa: 'invalid-upi' }, db),
      ).rejects.toThrow();

      const updatedSettings = await updateAppSettings(
        {
          ownerName: 'Arjun K',
          upiVpa: 'arjun.k@ybl',
          defaultElectricityRate: 10,
          defaultMotorPeople: 3,
        },
        db,
      );
      expect(updatedSettings.ownerInitials).toBe('AK');
      expect(updatedSettings.defaultElectricityRate).toBe(10);
      expect(updatedSettings.defaultMotorPeople).toBe(3);
    });
  });

  describe('iteration 2 remediation regressions', () => {
    it('serializes getOrBuildRentCycle against saveBillComplete mid-transaction DELETEs', async () => {
      const t1Cycle = await getOrBuildRentCycle('t-1', 11, 2026, db);
      expect(t1Cycle.payments).toHaveLength(1);

      let reachedDeleteResolve!: () => void;
      const reachedDelete = new Promise<void>((resolve) => {
        reachedDeleteResolve = resolve;
      });
      let releaseSaveResolve!: () => void;
      const releaseSave = new Promise<void>((resolve) => {
        releaseSaveResolve = resolve;
      });

      const originalRunAsync = db.runAsync.bind(db);
      const pausedDb: SQLiteDatabaseAdapter = {
        ...db,
        runAsync: async (source, params) => {
          const res = await originalRunAsync(source, params);
          if (source.includes('DELETE FROM bill_payments')) {
            reachedDeleteResolve();
            await releaseSave;
          }
          return res;
        },
      };

      const savePromise = saveBillComplete(
        {
          ...t1Cycle,
          electricityEnabled: true,
          electricityInitialReading: 0,
          electricityFinalReading: 10,
          electricityMultiplier: 9,
        },
        pausedDb,
      );

      await reachedDelete;
      const concurrentReadPromise = getOrBuildRentCycle('t-1', 11, 2026, pausedDb);
      releaseSaveResolve();

      const [, observedCycle] = await Promise.all([
        savePromise,
        concurrentReadPromise,
      ]);
      expect(observedCycle.payments).toHaveLength(1);
      expect(observedCycle.electricityAmount).toBe(90);
    });

    it('rejects upsertTenant on archived tenant without ghost lease and supports explicit reactivation', async () => {
      await archiveOrDeleteTenant('t-2', 'archive', db);

      await expect(
        upsertTenant(
          {
            id: 't-2',
            name: 'Riya Ghost',
            monthlyRent: 26500,
            unitId: 'U-102',
          },
          db,
        ),
      ).rejects.toThrow('Cannot update or assign a unit to an archived tenant');

      const activeLeasesOnU102 = await db.getAllAsync<{ id: string }>(
        `SELECT id FROM leases WHERE unit_id = 'U-102' AND status = 'active'`,
      );
      expect(activeLeasesOnU102).toHaveLength(0);

      const reactivated = await upsertTenant(
        {
          id: 't-2',
          name: 'Riya Reactivated',
          monthlyRent: 27000,
          unitId: 'U-102',
          isActive: true,
        },
        db,
      );
      expect(reactivated.isActive).toBe(true);

      const snapAfterReactivate = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      const u102 = snapAfterReactivate.properties[0].units.find(
        (u) => u.id === 'U-102',
      );
      expect(u102?.tenantId).toBe('t-2');
      expect(u102?.status).toBe('overdue');
    });

    it('recovers initializeDatabase cleanly after a transient schema failure', async () => {
      await resetDatabaseForTesting();
      const baseDb = createNodeSqliteAdapter(':memory:');
      let shouldFailOnce = true;

      const flakyDb: SQLiteDatabaseAdapter = {
        ...baseDb,
        execAsync: async (source) => {
          if (shouldFailOnce && source.includes('CREATE TABLE')) {
            shouldFailOnce = false;
            throw new Error('TRANSIENT_SCHEMA_ERROR');
          }
          return baseDb.execAsync(source);
        },
      };

      await expect(initializeDatabase(flakyDb)).rejects.toThrow(
        'TRANSIENT_SCHEMA_ERROR',
      );
      await expect(initializeDatabase(flakyDb)).resolves.toBe(flakyDb);

      const snapshot = await getPortfolioSnapshot(11, 2026, {
        db: flakyDb,
        now: SEED_REFERENCE_NOW,
      });
      expect(snapshot.tenants).toHaveLength(11);
      expect(computePortfolioKpis(snapshot).collectedRent).toBe(270000);
      await flakyDb.closeAsync?.();
    });

    it('reconciles getPortfolioSnapshot and markRentPaid with getOrBuildRentCycle carry-forward on pre-saved Dec 2026', async () => {
      await db.runAsync(
        `INSERT INTO rent_cycles (
          id, lease_id, tenant_id, month, year, base_rent, total_due, amount_paid, pending_amount, status, updated_at
        ) VALUES ('rc-2026-12-t-2', 'lease-2', 't-2', 12, 2026, 26500, 26500, 0, 26500, 'pending', '2026-12-01T00:00:00Z')`,
      );

      const builtDec = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(builtDec.pendingAmount).toBe(53000);

      const decSnapshot = await getPortfolioSnapshot(12, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      const u102 = decSnapshot.properties[0].units.find((u) => u.id === 'U-102');
      const t2Entry = decSnapshot.tenants.find((t) => t.tenant.id === 't-2');
      expect(u102?.pendingAmount).toBe(53000);
      expect(u102?.status).toBe('overdue');
      expect(t2Entry?.pendingAmount).toBe(53000);
      expect(t2Entry?.status).toBe('overdue');

      // Also test pre-saved 'paid' Dec cycle that still has Nov carry-forward due
      await saveBillComplete(
        {
          ...builtDec,
          additionalExpenses: [],
          payments: [
            {
              id: 'temp-dec-base',
              amount: 26500,
              paymentDate: '2026-12-01',
              paymentType: 'online',
            },
          ],
        },
        db,
      );
      const decSnapshotAfterBasePay = await getPortfolioSnapshot(12, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      const t2AfterBasePay = decSnapshotAfterBasePay.tenants.find(
        (t) => t.tenant.id === 't-2',
      );
      expect(t2AfterBasePay?.pendingAmount).toBe(26500);
      expect(t2AfterBasePay?.status).toBe('overdue');

      const paidResult = await markRentPaid('U-102', 12, 2026, db);
      expect(paidResult.alreadyPaid).toBe(false);
      expect(paidResult.amountPaidNow).toBe(26500);

      const settledDec = await getOrBuildRentCycle('t-2', 12, 2026, db);
      expect(settledDec.pendingAmount).toBe(0);
      expect(settledDec.status).toBe('paid');
    });

    it('validates reading dates, clamps leap-day addOneYearIso, and rejects inverted lease dates', async () => {
      const t2Cycle = await getOrBuildRentCycle('t-2', 11, 2026, db);

      await expect(
        saveBillComplete(
          {
            ...t2Cycle,
            electricityReadingDate: '2026-02-30',
          },
          db,
        ),
      ).rejects.toThrow('Invalid calendar electricityReadingDate');

      await expect(
        saveBillComplete(
          {
            ...t2Cycle,
            motorReadingDate: '2026-04-31',
          },
          db,
        ),
      ).rejects.toThrow('Invalid calendar motorReadingDate');

      const clearedDates = await saveBillComplete(
        {
          ...t2Cycle,
          electricityReadingDate: '   ',
          motorReadingDate: '',
        },
        db,
      );
      expect(clearedDates.electricityReadingDate).toBeNull();
      expect(clearedDates.motorReadingDate).toBeNull();

      const leapTenant = await upsertTenant(
        {
          name: 'Leap Day Tenant',
          monthlyRent: 19500,
          unitId: 'U-202',
          moveInDate: '2024-02-29',
        },
        db,
      );
      const leapLease = await db.getFirstAsync<{ start_date: string; end_date: string }>(
        `SELECT start_date, end_date FROM leases WHERE tenant_id = ? AND status = 'active'`,
        [leapTenant.id],
      );
      expect(leapLease).toEqual({
        start_date: '2024-02-29',
        end_date: '2025-02-28',
      });

      await expect(
        upsertTenant(
          {
            id: leapTenant.id,
            name: 'Leap Day Tenant',
            monthlyRent: 19500,
            leaseStartDate: '2026-11-10',
            leaseEndDate: '2026-11-01',
          },
          db,
        ),
      ).rejects.toThrow('cannot be earlier than leaseStartDate');

      await expect(
        upsertTenant(
          {
            name: 'Inverted New Tenant',
            monthlyRent: 19500,
            unitId: 'U-202',
            leaseStartDate: '2026-11-10',
            leaseEndDate: '2026-11-01',
          },
          db,
        ),
      ).rejects.toThrow('cannot be earlier than leaseStartDate');
    });

    it('updates occupied unitSnapshot.monthlyRent from rent_cycles.base_rent while preserving seeded totalPotentialRent', async () => {
      const baseline = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      expect(computePortfolioKpis(baseline).totalPotentialRent).toBe(380000);
      const a03Before = baseline.properties[1].units.find((u) => u.id === 'A-03');
      expect(a03Before?.monthlyRent).toBe(16000);

      const cycle = await getOrBuildRentCycle('t-6', 11, 2026, db);
      await saveBillComplete({ ...cycle, baseRent: 17500 }, db);

      const updated = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      const a03After = updated.properties[1].units.find((u) => u.id === 'A-03');
      const u202Vacant = updated.properties[0].units.find((u) => u.id === 'U-202');
      expect(a03After?.monthlyRent).toBe(17500);
      expect(a03After?.pendingAmount).toBe(17500);
      expect(u202Vacant?.status).toBe('vacant');
      expect(u202Vacant?.monthlyRent).toBe(19500);
      expect(computePortfolioKpis(updated).totalPotentialRent).toBe(381500);
    });
  });

  describe('tier 5 cross-month carry-forward propagation and cashflow parity', () => {
    it('propagates retroactive M-1 bill edits through saved M into M+1 and clears when paid', async () => {
      // Save and pay Dec 2026 (28000) for t-1 while Nov 2026 is already paid (pending 0)
      const decInitial = await getOrBuildRentCycle('t-1', 12, 2026, db);
      await saveBillComplete(
        {
          ...decInitial,
          payments: [
            {
              id: 'temp-dec-paid',
              amount: 28000,
              paymentDate: '2026-12-05',
              paymentType: 'online',
            },
          ],
        },
        db,
      );

      // Retroactively add ₹900 electricity to Nov 2026
      const nov = await getOrBuildRentCycle('t-1', 11, 2026, db);
      await saveBillComplete(
        {
          ...nov,
          electricityEnabled: true,
          electricityInitialReading: 0,
          electricityFinalReading: 100,
          electricityMultiplier: 9,
        },
        db,
      );

      const decReloaded = await getOrBuildRentCycle('t-1', 12, 2026, db);
      expect(decReloaded.totalDue).toBe(28900);
      expect(decReloaded.pendingAmount).toBe(900);
      expect(
        decReloaded.additionalExpenses.some(
          (e) => e.description === 'November Left' && e.amount === 900,
        ),
      ).toBe(true);

      const jan2027 = await getOrBuildRentCycle('t-1', 1, 2027, db);
      expect(jan2027.totalDue).toBe(28900);
      expect(
        jan2027.additionalExpenses.some(
          (e) => e.description === 'December Left' && e.amount === 900,
        ),
      ).toBe(true);

      // Retroactively pay off the ₹900 in Nov 2026 -> Dec 2026 and Jan 2027 reconcile back to 28000
      const novWithElectric = await getOrBuildRentCycle('t-1', 11, 2026, db);
      await saveBillComplete(
        {
          ...novWithElectric,
          payments: [
            ...novWithElectric.payments,
            {
              id: 'temp-nov-settle',
              amount: 900,
              paymentDate: '2026-11-29',
              paymentType: 'cash',
            },
          ],
        },
        db,
      );

      const decSettled = await getOrBuildRentCycle('t-1', 12, 2026, db);
      expect(decSettled.totalDue).toBe(28000);
      expect(decSettled.pendingAmount).toBe(0);
      expect(decSettled.additionalExpenses).toHaveLength(0);

      const janSettled = await getOrBuildRentCycle('t-1', 1, 2027, db);
      expect(janSettled.totalDue).toBe(28000);
      expect(janSettled.additionalExpenses).toHaveLength(0);
    });

    it('applies historical cashflow baseline independently per metric and aligns unassigned-tenant collectedRent', async () => {
      await addPortfolioExpense(
        {
          propertyId: 'prop-1',
          title: 'Oct Roof Patch',
          category: 'Repairs',
          amount: 500,
          expenseDate: '2026-10-15',
        },
        db,
      );

      const seriesAfterExp = await getMonthlyCashflowSeries(11, 2026, 6, db);
      const octPoint = seriesAfterExp.find((p) => p.month === 10 && p.year === 2026);
      expect(octPoint).toEqual({
        label: 'Oct',
        month: 10,
        year: 2026,
        rentCollected: 255000,
        expensesTotal: 500,
      });

      const unassigned = await upsertTenant(
        {
          name: 'Unassigned Payer',
          monthlyRent: 15000,
          unitId: null,
        },
        db,
      );
      const unassignedNov = await getOrBuildRentCycle(unassigned.id, 11, 2026, db);
      await saveBillComplete(
        {
          ...unassignedNov,
          payments: [
            {
              id: 'temp-unassigned-pay',
              amount: 15000,
              paymentDate: '2026-11-28',
              paymentType: 'cash',
            },
          ],
        },
        db,
      );

      const snap = await getPortfolioSnapshot(11, 2026, {
        db,
        now: SEED_REFERENCE_NOW,
      });
      const kpis = computePortfolioKpis(snap);
      const series = await getMonthlyCashflowSeries(11, 2026, 6, db);
      const novPoint = series.find((p) => p.month === 11 && p.year === 2026);
      expect(kpis.collectedRent).toBe(285000);
      expect(novPoint?.rentCollected).toBe(285000);
    });
  });
});
