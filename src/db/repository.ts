import {
  applyCarryForward,
  calculateBillTotals,
  getPreviousPeriod,
} from '../domain/carryForward';
import { formatINR } from '../domain/currency';
import { computeLeaseDaysLeft } from '../domain/metrics';
import { allocateUtilitySplit } from '../domain/splitter';
import type {
  ActivityEntityType,
  ActivityLogItem,
  ActivityTone,
  AdditionalExpenseItem,
  AppSettings,
  BillPaymentItem,
  ExpenseCategory,
  Lease,
  LeaseStatus,
  PaymentType,
  PortfolioExpense,
  PortfolioSnapshot,
  Property,
  PropertySnapshot,
  RentCycle,
  RentCycleStatus,
  Tenant,
  TenantDirectoryEntry,
  Unit,
  UnitSnapshot,
  UtilitySplitAllocation,
} from '../types/domain';
import {
  getDatabase,
  runSerializedOperation,
  runSerializedTransaction,
  type SQLiteDatabaseAdapter,
} from './database';
import {
  DEFAULT_APP_SETTINGS,
  HISTORICAL_CASHFLOW_BASELINE,
  PORTFOLIO_SETTINGS_KEY,
  SEED_SPLITTER_DEFAULTS,
  UTILITY_SPLIT_DEFAULTS_KEY,
  type SplitterDefaults,
} from './seed';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'Maintenance',
  'Electricity',
  'Repairs',
  'Operations',
]);

const VALID_PAYMENT_TYPES = new Set<PaymentType>(['cash', 'online']);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/;

let idSequence = 0;

function createUniqueId(prefix: string): string {
  idSequence += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${idSequence}-${rand}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatPeriodLabel(month: number, year: number): string {
  return `${SHORT_MONTHS[month - 1]} ${year}`;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  return `${y}-${m}-${d}`;
}

function addOneYearIso(startIso: string): string {
  if (!ISO_DATE_REGEX.test(startIso)) {
    return startIso;
  }
  const targetYear = Number.parseInt(startIso.slice(0, 4), 10) + 1;
  const month = Number.parseInt(startIso.slice(5, 7), 10);
  const day = Number.parseInt(startIso.slice(8, 10), 10);
  const daysInTargetMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  return `${targetYear}-${pad2(month)}-${pad2(clampedDay)}`;
}

function normalizeOptionalIsoDate(
  value: string | null | undefined,
  label: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return assertValidIsoDate(trimmed, label);
}

function assertValidLeaseDateRange(startDate: string, endDate: string): void {
  if (endDate < startDate) {
    throw new Error(
      `leaseEndDate (${endDate}) cannot be earlier than leaseStartDate (${startDate})`,
    );
  }
}

function assertValidPeriod(month: number, year: number): void {
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 2000
  ) {
    throw new Error(`Invalid billing period: month=${month}, year=${year}`);
  }
}

function assertValidIsoDate(dateStr: string, label: string): string {
  const trimmed = dateStr.trim();
  if (!ISO_DATE_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${label} (expected YYYY-MM-DD): ${dateStr}`);
  }
  const y = Number.parseInt(trimmed.slice(0, 4), 10);
  const m = Number.parseInt(trimmed.slice(5, 7), 10);
  const d = Number.parseInt(trimmed.slice(8, 10), 10);
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (
    utc.getUTCFullYear() !== y ||
    utc.getUTCMonth() !== m - 1 ||
    utc.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar ${label}: ${dateStr}`);
  }
  return trimmed;
}

function deriveInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) {
    return 'AK';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function sanitizeFiniteNonNegative(value: number, fallback = 0): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

interface PropertyRow {
  id: string;
  name: string;
  address: string;
  floor_plan_config_json: string | null;
  created_at: string;
}

interface UnitRow {
  id: string;
  property_id: string;
  label: string;
  unit_type: string;
  monthly_rent: number;
  svg_x: number;
  svg_y: number;
  svg_w: number;
  svg_h: number;
}

interface TenantRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  property_address: string | null;
  monthly_rent: number;
  move_in_date: string | null;
  kyc_verified: number;
  is_active: number;
  created_at: string;
}

interface LeaseRow {
  id: string;
  unit_id: string;
  tenant_id: string;
  monthly_rent: number;
  security_deposit: number;
  start_date: string;
  end_date: string;
  status: LeaseStatus;
}

interface RentCycleRow {
  id: string;
  lease_id: string | null;
  tenant_id: string;
  month: number;
  year: number;
  base_rent: number;
  utility_split_amount: number;
  electricity_enabled: number;
  electricity_initial_reading: number;
  electricity_final_reading: number;
  electricity_multiplier: number;
  electricity_reading_date: string | null;
  electricity_amount: number;
  motor_enabled: number;
  motor_initial_reading: number;
  motor_final_reading: number;
  motor_multiplier: number;
  motor_number_of_people: number;
  motor_reading_date: string | null;
  motor_amount: number;
  water_enabled: number;
  water_amount: number;
  maintenance_enabled: number;
  maintenance_amount: number;
  total_due: number;
  amount_paid: number;
  pending_amount: number;
  status: RentCycleStatus;
  updated_at: string;
}

interface AdditionalExpenseRow {
  id: string;
  rent_cycle_id: string;
  description: string;
  amount: number;
  expense_date: string;
  created_at: string;
}

interface BillPaymentRow {
  id: string;
  rent_cycle_id: string;
  amount: number;
  payment_date: string;
  payment_type: PaymentType;
  note: string | null;
  created_at: string;
}

interface ExpenseRow {
  id: string;
  property_id: string | null;
  property_name?: string | null;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  created_at: string;
}

interface ActivityLogRow {
  id: string;
  entity_type: ActivityEntityType;
  entity_id: string;
  message: string;
  tone: ActivityTone;
  created_at: string;
}

function mapPropertyRow(row: PropertyRow): Property {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    floorPlanConfigJson: row.floor_plan_config_json,
    createdAt: row.created_at,
  };
}

function mapUnitRow(row: UnitRow): Unit {
  return {
    id: row.id,
    propertyId: row.property_id,
    label: row.label,
    unitType: row.unit_type,
    monthlyRent: row.monthly_rent,
    svgX: row.svg_x,
    svgY: row.svg_y,
    svgW: row.svg_w,
    svgH: row.svg_h,
  };
}

function mapTenantRow(row: TenantRow): Tenant {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    propertyAddress: row.property_address,
    monthlyRent: row.monthly_rent,
    moveInDate: row.move_in_date,
    kycVerified: row.kyc_verified === 1,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
  };
}

function mapLeaseRow(row: LeaseRow): Lease {
  return {
    id: row.id,
    unitId: row.unit_id,
    tenantId: row.tenant_id,
    monthlyRent: row.monthly_rent,
    securityDeposit: row.security_deposit,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
  };
}

function mapAdditionalExpenseRow(row: AdditionalExpenseRow): AdditionalExpenseItem {
  return {
    id: row.id,
    rentCycleId: row.rent_cycle_id,
    description: row.description,
    amount: row.amount,
    expenseDate: row.expense_date,
    createdAt: row.created_at,
  };
}

function mapBillPaymentRow(row: BillPaymentRow): BillPaymentItem {
  return {
    id: row.id,
    rentCycleId: row.rent_cycle_id,
    amount: row.amount,
    paymentDate: row.payment_date,
    paymentType: row.payment_type,
    note: row.note ?? null,
    createdAt: row.created_at,
  };
}

function mapExpenseRow(row: ExpenseRow): PortfolioExpense {
  return {
    id: row.id,
    propertyId: row.property_id,
    ...(row.property_name ? { propertyName: row.property_name } : {}),
    title: row.title,
    category: row.category,
    amount: row.amount,
    expenseDate: row.expense_date,
    createdAt: row.created_at,
  };
}

function mapActivityLogRow(row: ActivityLogRow): ActivityLogItem {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    message: row.message,
    tone: row.tone,
    createdAt: row.created_at,
  };
}

async function resolveDb(db?: SQLiteDatabaseAdapter): Promise<SQLiteDatabaseAdapter> {
  return db ?? getDatabase();
}

async function readPortfolioSettings(db: SQLiteDatabaseAdapter): Promise<AppSettings> {
  const row = await db.getFirstAsync<{ value_json: string }>(
    'SELECT value_json FROM app_settings WHERE key = ?',
    [PORTFOLIO_SETTINGS_KEY],
  );
  if (!row) {
    return { ...DEFAULT_APP_SETTINGS };
  }
  try {
    const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      defaultMotorPeople: Math.max(
        1,
        Math.floor(
          Number.isFinite(parsed.defaultMotorPeople)
            ? Number(parsed.defaultMotorPeople)
            : DEFAULT_APP_SETTINGS.defaultMotorPeople,
        ),
      ),
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function getSplitterDefaults(
  db?: SQLiteDatabaseAdapter,
): Promise<SplitterDefaults> {
  const conn = await resolveDb(db);
  return runSerializedOperation(conn, async () => {
    const row = await conn.getFirstAsync<{ value_json: string }>(
      'SELECT value_json FROM app_settings WHERE key = ?',
      [UTILITY_SPLIT_DEFAULTS_KEY],
    );
    if (!row) {
      return {
        propertyId: SEED_SPLITTER_DEFAULTS.propertyId,
        utilityTotal: SEED_SPLITTER_DEFAULTS.utilityTotal,
        weights: { ...SEED_SPLITTER_DEFAULTS.weights },
      };
    }
    try {
      const parsed = JSON.parse(row.value_json) as Partial<SplitterDefaults>;
      return {
        propertyId: parsed.propertyId || SEED_SPLITTER_DEFAULTS.propertyId,
        utilityTotal: Number.isFinite(parsed.utilityTotal)
          ? Math.max(0, Number(parsed.utilityTotal))
          : SEED_SPLITTER_DEFAULTS.utilityTotal,
        weights:
          parsed.weights && typeof parsed.weights === 'object'
            ? { ...parsed.weights }
            : { ...SEED_SPLITTER_DEFAULTS.weights },
      };
    } catch {
      return {
        propertyId: SEED_SPLITTER_DEFAULTS.propertyId,
        utilityTotal: SEED_SPLITTER_DEFAULTS.utilityTotal,
        weights: { ...SEED_SPLITTER_DEFAULTS.weights },
      };
    }
  });
}

async function insertActivityLog(
  db: SQLiteDatabaseAdapter,
  params: {
    entityType: ActivityEntityType;
    entityId: string;
    message: string;
    tone: ActivityTone;
    createdAt?: string;
  },
): Promise<ActivityLogItem> {
  const item: ActivityLogItem = {
    id: createUniqueId('act'),
    entityType: params.entityType,
    entityId: params.entityId,
    message: params.message,
    tone: params.tone,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
  await db.runAsync(
    `INSERT INTO activity_logs (id, entity_type, entity_id, message, tone, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.entityType,
      item.entityId,
      item.message,
      item.tone,
      item.createdAt,
    ],
  );
  return item;
}

export interface PortfolioSnapshotOptions {
  now?: Date;
  db?: SQLiteDatabaseAdapter;
}

function resolveSnapshotCycleAmounts(params: {
  tenantId: string;
  fallbackRent: number;
  cycle: RentCycleRow | undefined;
  prevPendingByTenantId: Map<string, number>;
  expensesByCycleId: Map<string, AdditionalExpenseItem[]>;
  paymentsByCycleId: Map<string, BillPaymentItem[]>;
  prevMonthName: string;
  defaultMotorPeople: number;
}): { collectedAmount: number; pendingAmount: number } {
  const prevPending = params.prevPendingByTenantId.get(params.tenantId) ?? 0;

  if (!params.cycle) {
    return {
      collectedAmount: 0,
      pendingAmount: Math.max(0, params.fallbackRent) + Math.max(0, prevPending),
    };
  }

  const rawExpenses = params.expensesByCycleId.get(params.cycle.id) ?? [];
  const payments = params.paymentsByCycleId.get(params.cycle.id) ?? [];
  const additionalExpenses = applyCarryForward(
    rawExpenses,
    prevPending,
    params.prevMonthName,
  );
  const safeMotorPeople = Math.max(
    1,
    Math.floor(params.cycle.motor_number_of_people || params.defaultMotorPeople || 2),
  );

  const totals = calculateBillTotals({
    baseRent: params.cycle.base_rent,
    utilitySplitAmount: params.cycle.utility_split_amount,
    electricityEnabled: params.cycle.electricity_enabled === 1,
    electricityInitialReading: params.cycle.electricity_initial_reading,
    electricityFinalReading: params.cycle.electricity_final_reading,
    electricityMultiplier: params.cycle.electricity_multiplier,
    motorEnabled: params.cycle.motor_enabled === 1,
    motorInitialReading: params.cycle.motor_initial_reading,
    motorFinalReading: params.cycle.motor_final_reading,
    motorMultiplier: params.cycle.motor_multiplier,
    motorNumberOfPeople: safeMotorPeople,
    waterEnabled: params.cycle.water_enabled === 1,
    waterAmount: params.cycle.water_amount,
    maintenanceEnabled: params.cycle.maintenance_enabled === 1,
    maintenanceAmount: params.cycle.maintenance_amount,
    additionalExpenses,
    payments,
    isOverdue: params.cycle.status === 'overdue',
  });

  return {
    collectedAmount: Math.max(0, totals.totalPayments),
    pendingAmount: Math.max(0, totals.pendingAmount),
  };
}

export async function getPortfolioSnapshot(
  month: number,
  year: number,
  options?: PortfolioSnapshotOptions,
): Promise<PortfolioSnapshot> {
  assertValidPeriod(month, year);
  const db = await resolveDb(options?.db);
  const now = options?.now ?? new Date();
  const monthPrefix = `${year}-${pad2(month)}-%`;
  const prevPeriod = getPreviousPeriod(month, year);

  return runSerializedOperation(db, async () => {
    const [
      propertyRows,
      unitRows,
      activeTenantRows,
      activeLeaseRows,
      rentCycleRows,
      prevRentCycleRows,
      additionalExpenseRows,
      billPaymentRows,
      expenseRows,
      activityRows,
      settings,
    ] = await Promise.all([
      db.getAllAsync<PropertyRow>(
        'SELECT * FROM properties ORDER BY created_at ASC, id ASC',
      ),
      db.getAllAsync<UnitRow>('SELECT * FROM units ORDER BY property_id ASC, id ASC'),
      db.getAllAsync<TenantRow>(
        'SELECT * FROM tenants WHERE is_active = 1 ORDER BY monthly_rent DESC, created_at DESC',
      ),
      db.getAllAsync<LeaseRow>(
        `SELECT l.* FROM leases l
         JOIN tenants t ON t.id = l.tenant_id
         WHERE l.status = 'active' AND t.is_active = 1`,
      ),
      db.getAllAsync<RentCycleRow>(
        'SELECT * FROM rent_cycles WHERE month = ? AND year = ?',
        [month, year],
      ),
      db.getAllAsync<{ tenant_id: string; pending_amount: number }>(
        'SELECT tenant_id, pending_amount FROM rent_cycles WHERE month = ? AND year = ?',
        [prevPeriod.month, prevPeriod.year],
      ),
      db.getAllAsync<AdditionalExpenseRow>(
        `SELECT ae.*
         FROM additional_expenses ae
         JOIN rent_cycles rc ON rc.id = ae.rent_cycle_id
         WHERE rc.month = ? AND rc.year = ?
         ORDER BY ae.created_at ASC, ae.id ASC`,
        [month, year],
      ),
      db.getAllAsync<BillPaymentRow>(
        `SELECT bp.*
         FROM bill_payments bp
         JOIN rent_cycles rc ON rc.id = bp.rent_cycle_id
         WHERE rc.month = ? AND rc.year = ?
         ORDER BY bp.payment_date ASC, bp.created_at ASC, bp.id ASC`,
        [month, year],
      ),
      db.getAllAsync<ExpenseRow>(
        `SELECT e.*, p.name AS property_name
         FROM expenses e
         LEFT JOIN properties p ON p.id = e.property_id
         WHERE e.expense_date LIKE ?
         ORDER BY e.expense_date DESC, e.created_at DESC`,
        [monthPrefix],
      ),
      db.getAllAsync<ActivityLogRow>(
        'SELECT * FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 50',
      ),
      readPortfolioSettings(db),
    ]);

    const activeTenantById = new Map<string, TenantRow>();
    for (const tenantRow of activeTenantRows) {
      activeTenantById.set(tenantRow.id, tenantRow);
    }

    const leaseByUnitId = new Map<string, LeaseRow>();
    const leaseByTenantId = new Map<string, LeaseRow>();
    for (const leaseRow of activeLeaseRows) {
      leaseByUnitId.set(leaseRow.unit_id, leaseRow);
      leaseByTenantId.set(leaseRow.tenant_id, leaseRow);
    }

    const cycleByTenantId = new Map<string, RentCycleRow>();
    for (const cycleRow of rentCycleRows) {
      cycleByTenantId.set(cycleRow.tenant_id, cycleRow);
    }

    const prevPendingByTenantId = new Map<string, number>();
    for (const prevRow of prevRentCycleRows) {
      prevPendingByTenantId.set(
        prevRow.tenant_id,
        Math.max(0, prevRow.pending_amount),
      );
    }

    const expensesByCycleId = new Map<string, AdditionalExpenseItem[]>();
    for (const row of additionalExpenseRows) {
      const list = expensesByCycleId.get(row.rent_cycle_id) ?? [];
      list.push(mapAdditionalExpenseRow(row));
      expensesByCycleId.set(row.rent_cycle_id, list);
    }

    const paymentsByCycleId = new Map<string, BillPaymentItem[]>();
    for (const row of billPaymentRows) {
      const list = paymentsByCycleId.get(row.rent_cycle_id) ?? [];
      list.push(mapBillPaymentRow(row));
      paymentsByCycleId.set(row.rent_cycle_id, list);
    }

    const propertyById = new Map<string, PropertyRow>();
    for (const propRow of propertyRows) {
      propertyById.set(propRow.id, propRow);
    }

    const unitById = new Map<string, UnitRow>();
    for (const unitRow of unitRows) {
      unitById.set(unitRow.id, unitRow);
    }

    const unitsByProperty = new Map<string, UnitSnapshot[]>();
    for (const unitRow of unitRows) {
      const unit = mapUnitRow(unitRow);
      const activeLease = leaseByUnitId.get(unit.id);
      const activeTenant = activeLease
        ? activeTenantById.get(activeLease.tenant_id)
        : undefined;

      let unitSnapshot: UnitSnapshot;
      if (activeLease && activeTenant) {
        const cycle = cycleByTenantId.get(activeTenant.id);
        const { collectedAmount, pendingAmount } = resolveSnapshotCycleAmounts({
          tenantId: activeTenant.id,
          fallbackRent: activeLease.monthly_rent,
          cycle,
          prevPendingByTenantId,
          expensesByCycleId,
          paymentsByCycleId,
          prevMonthName: prevPeriod.monthName,
          defaultMotorPeople: settings.defaultMotorPeople,
        });
        const status = pendingAmount <= 0 ? 'paid' : 'overdue';

        unitSnapshot = {
          ...unit,
          monthlyRent: cycle
            ? sanitizeFiniteNonNegative(cycle.base_rent, activeLease.monthly_rent)
            : sanitizeFiniteNonNegative(activeLease.monthly_rent, unit.monthlyRent),
          status,
          tenantId: activeTenant.id,
          tenantName: activeTenant.name,
          leaseId: activeLease.id,
          collectedAmount,
          pendingAmount,
        };
      } else {
        unitSnapshot = {
          ...unit,
          status: 'vacant',
          tenantId: null,
          tenantName: null,
          leaseId: null,
          collectedAmount: 0,
          pendingAmount: 0,
        };
      }

      const list = unitsByProperty.get(unit.propertyId) ?? [];
      list.push(unitSnapshot);
      unitsByProperty.set(unit.propertyId, list);
    }

    const properties: PropertySnapshot[] = propertyRows.map((propRow) => {
      const prop = mapPropertyRow(propRow);
      const propUnits = unitsByProperty.get(prop.id) ?? [];
      const occupiedUnits = propUnits.filter((u) => u.status !== 'vacant').length;
      return {
        ...prop,
        totalUnits: propUnits.length,
        occupiedUnits,
        units: propUnits,
      };
    });

    const tenants: TenantDirectoryEntry[] = activeTenantRows.map((tenantRow) => {
      const tenant = mapTenantRow(tenantRow);
      const leaseRow = leaseByTenantId.get(tenant.id) ?? null;
      const unitRow = leaseRow ? unitById.get(leaseRow.unit_id) ?? null : null;
      const propRow = unitRow ? propertyById.get(unitRow.property_id) ?? null : null;
      const cycle = cycleByTenantId.get(tenant.id);

      const { collectedAmount, pendingAmount } = resolveSnapshotCycleAmounts({
        tenantId: tenant.id,
        fallbackRent: leaseRow?.monthly_rent ?? tenant.monthlyRent,
        cycle,
        prevPendingByTenantId,
        expensesByCycleId,
        paymentsByCycleId,
        prevMonthName: prevPeriod.monthName,
        defaultMotorPeople: settings.defaultMotorPeople,
      });
      const status: 'paid' | 'overdue' = pendingAmount <= 0 ? 'paid' : 'overdue';
      const daysLeft = leaseRow ? computeLeaseDaysLeft(leaseRow.end_date, now) : 0;

      return {
        tenant,
        lease: leaseRow ? mapLeaseRow(leaseRow) : null,
        unitId: unitRow?.id ?? null,
        unitLabel: unitRow?.label ?? null,
        propertyId: propRow?.id ?? null,
        propertyName: propRow?.name ?? null,
        status,
        collectedAmount,
        pendingAmount,
        daysLeft,
      };
    });

    return {
      month,
      year,
      periodLabel: formatPeriodLabel(month, year),
      properties,
      tenants,
      expenses: expenseRows.map(mapExpenseRow),
      activityLogs: activityRows.map(mapActivityLogRow),
      settings,
    };
  });
}

export interface MonthlyCashflowPoint {
  label: string;
  month: number;
  year: number;
  rentCollected: number;
  expensesTotal: number;
}

export async function getMonthlyCashflowSeries(
  endMonth: number,
  endYear: number,
  rangeMonths = 6,
  db?: SQLiteDatabaseAdapter,
): Promise<MonthlyCashflowPoint[]> {
  assertValidPeriod(endMonth, endYear);
  const conn = await resolveDb(db);
  const count = Math.max(1, Math.floor(rangeMonths));

  return runSerializedOperation(conn, async () => {
    const periods: Array<{ month: number; year: number; label: string }> = [];
    let cursorMonth = endMonth;
    let cursorYear = endYear;
    for (let i = 0; i < count; i += 1) {
      periods.unshift({
        month: cursorMonth,
        year: cursorYear,
        label: SHORT_MONTHS[cursorMonth - 1],
      });
      const prev = getPreviousPeriod(cursorMonth, cursorYear);
      cursorMonth = prev.month;
      cursorYear = prev.year;
    }

    const baselineByKey = new Map<string, { rent: number; exp: number }>();
    for (const item of HISTORICAL_CASHFLOW_BASELINE) {
      baselineByKey.set(`${item.year}-${pad2(item.month)}`, {
        rent: item.rentCollected,
        exp: item.expensesTotal,
      });
    }

    const points: MonthlyCashflowPoint[] = [];
    for (const period of periods) {
      const key = `${period.year}-${pad2(period.month)}`;
      const rentRow = await conn.getFirstAsync<{
        cycle_count: number;
        rent_total: number;
      }>(
        `SELECT COUNT(*) AS cycle_count, COALESCE(SUM(rc.amount_paid), 0) AS rent_total
         FROM rent_cycles rc
         JOIN tenants t ON t.id = rc.tenant_id
         WHERE t.is_active = 1 AND rc.month = ? AND rc.year = ?`,
        [period.month, period.year],
      );
      const expenseRow = await conn.getFirstAsync<{
        exp_count: number;
        exp_total: number;
      }>(
        `SELECT COUNT(*) AS exp_count, COALESCE(SUM(amount), 0) AS exp_total
         FROM expenses
         WHERE expense_date LIKE ?`,
        [`${key}-%`],
      );

      const cycleCount = rentRow?.cycle_count ?? 0;
      const expCount = expenseRow?.exp_count ?? 0;
      const baseline = baselineByKey.get(key);

      const rentCollected =
        cycleCount === 0 && baseline
          ? baseline.rent
          : Math.max(0, rentRow?.rent_total ?? 0);
      const expensesTotal =
        expCount === 0 && baseline
          ? baseline.exp
          : Math.max(0, expenseRow?.exp_total ?? 0);

      points.push({
        label: period.label,
        month: period.month,
        year: period.year,
        rentCollected,
        expensesTotal,
      });
    }

    return points;
  });
}

async function getOrBuildRentCycleInTx(
  db: SQLiteDatabaseAdapter,
  tenantId: string,
  month: number,
  year: number,
): Promise<RentCycle> {
  assertValidPeriod(month, year);
  const tenant = await db.getFirstAsync<TenantRow>(
    'SELECT * FROM tenants WHERE id = ?',
    [tenantId],
  );
  if (!tenant) {
    throw new Error(`Tenant not found: ${tenantId}`);
  }

  const activeLease = await db.getFirstAsync<LeaseRow>(
    `SELECT * FROM leases
     WHERE tenant_id = ? AND status = 'active'
     ORDER BY start_date DESC LIMIT 1`,
    [tenantId],
  );
  const settings = await readPortfolioSettings(db);

  const prevPeriod = getPreviousPeriod(month, year);
  const [existingRow, prevRow] = await Promise.all([
    db.getFirstAsync<RentCycleRow>(
      'SELECT * FROM rent_cycles WHERE tenant_id = ? AND month = ? AND year = ?',
      [tenantId, month, year],
    ),
    db.getFirstAsync<RentCycleRow>(
      'SELECT * FROM rent_cycles WHERE tenant_id = ? AND month = ? AND year = ?',
      [tenantId, prevPeriod.month, prevPeriod.year],
    ),
  ]);

  const prevPending = prevRow ? Math.max(0, prevRow.pending_amount) : 0;

  if (existingRow) {
    const [expenseRows, paymentRows] = await Promise.all([
      db.getAllAsync<AdditionalExpenseRow>(
        'SELECT * FROM additional_expenses WHERE rent_cycle_id = ? ORDER BY created_at ASC, id ASC',
        [existingRow.id],
      ),
      db.getAllAsync<BillPaymentRow>(
        'SELECT * FROM bill_payments WHERE rent_cycle_id = ? ORDER BY payment_date ASC, created_at ASC, id ASC',
        [existingRow.id],
      ),
    ]);

    const rawExpenses = expenseRows.map(mapAdditionalExpenseRow);
    const payments = paymentRows.map(mapBillPaymentRow);
    const additionalExpenses = applyCarryForward(
      rawExpenses,
      prevPending,
      prevPeriod.monthName,
    );

    const electricityEnabled = existingRow.electricity_enabled === 1;
    const motorEnabled = existingRow.motor_enabled === 1;
    const waterEnabled = existingRow.water_enabled === 1;
    const maintenanceEnabled = existingRow.maintenance_enabled === 1;
    const safeMotorPeople = Math.max(
      1,
      Math.floor(existingRow.motor_number_of_people || settings.defaultMotorPeople || 2),
    );

    const totals = calculateBillTotals({
      baseRent: existingRow.base_rent,
      utilitySplitAmount: existingRow.utility_split_amount,
      electricityEnabled,
      electricityInitialReading: existingRow.electricity_initial_reading,
      electricityFinalReading: existingRow.electricity_final_reading,
      electricityMultiplier: existingRow.electricity_multiplier,
      motorEnabled,
      motorInitialReading: existingRow.motor_initial_reading,
      motorFinalReading: existingRow.motor_final_reading,
      motorMultiplier: existingRow.motor_multiplier,
      motorNumberOfPeople: safeMotorPeople,
      waterEnabled,
      waterAmount: existingRow.water_amount,
      maintenanceEnabled,
      maintenanceAmount: existingRow.maintenance_amount,
      additionalExpenses,
      payments,
      isOverdue: existingRow.status === 'overdue',
    });

    return {
      id: existingRow.id,
      leaseId: existingRow.lease_id ?? activeLease?.id ?? null,
      tenantId: existingRow.tenant_id,
      month: existingRow.month,
      year: existingRow.year,
      baseRent: sanitizeFiniteNonNegative(existingRow.base_rent),
      utilitySplitAmount: sanitizeFiniteNonNegative(existingRow.utility_split_amount),
      electricityEnabled,
      electricityInitialReading: sanitizeFiniteNonNegative(
        existingRow.electricity_initial_reading,
      ),
      electricityFinalReading: sanitizeFiniteNonNegative(
        existingRow.electricity_final_reading,
      ),
      electricityMultiplier: sanitizeFiniteNonNegative(
        existingRow.electricity_multiplier,
        settings.defaultElectricityRate,
      ),
      electricityReadingDate: existingRow.electricity_reading_date,
      electricityAmount: totals.electricityAmount,
      motorEnabled,
      motorInitialReading: sanitizeFiniteNonNegative(existingRow.motor_initial_reading),
      motorFinalReading: sanitizeFiniteNonNegative(existingRow.motor_final_reading),
      motorMultiplier: sanitizeFiniteNonNegative(
        existingRow.motor_multiplier,
        settings.defaultMotorRate,
      ),
      motorNumberOfPeople: totals.motorPeople,
      motorReadingDate: existingRow.motor_reading_date,
      motorAmount: totals.motorAmount,
      waterEnabled,
      waterAmount: totals.waterAmount,
      maintenanceEnabled,
      maintenanceAmount: totals.maintenanceAmount,
      totalDue: totals.totalDue,
      amountPaid: totals.totalPayments,
      pendingAmount: totals.pendingAmount,
      status: totals.status,
      updatedAt: existingRow.updated_at,
      additionalExpenses,
      payments,
    };
  }

  const prevElecFinal = prevRow
    ? sanitizeFiniteNonNegative(prevRow.electricity_final_reading)
    : 0;
  const prevMotorFinal = prevRow
    ? sanitizeFiniteNonNegative(prevRow.motor_final_reading)
    : 0;
  const baseRent = sanitizeFiniteNonNegative(
    activeLease?.monthly_rent ?? tenant.monthly_rent,
  );
  const additionalExpenses = applyCarryForward([], prevPending, prevPeriod.monthName);
  const safeMotorPeople = Math.max(1, Math.floor(settings.defaultMotorPeople || 2));

  const totals = calculateBillTotals({
    baseRent,
    utilitySplitAmount: 0,
    electricityEnabled: false,
    electricityInitialReading: prevElecFinal,
    electricityFinalReading: prevElecFinal,
    electricityMultiplier: settings.defaultElectricityRate,
    motorEnabled: false,
    motorInitialReading: prevMotorFinal,
    motorFinalReading: prevMotorFinal,
    motorMultiplier: settings.defaultMotorRate,
    motorNumberOfPeople: safeMotorPeople,
    waterEnabled: false,
    waterAmount: 0,
    maintenanceEnabled: false,
    maintenanceAmount: 0,
    additionalExpenses,
    payments: [],
    isOverdue: false,
  });

  return {
    leaseId: activeLease?.id ?? null,
    tenantId,
    month,
    year,
    baseRent,
    utilitySplitAmount: 0,
    electricityEnabled: false,
    electricityInitialReading: prevElecFinal,
    electricityFinalReading: prevElecFinal,
    electricityMultiplier: settings.defaultElectricityRate,
    electricityReadingDate: null,
    electricityAmount: 0,
    motorEnabled: false,
    motorInitialReading: prevMotorFinal,
    motorFinalReading: prevMotorFinal,
    motorMultiplier: settings.defaultMotorRate,
    motorNumberOfPeople: totals.motorPeople,
    motorReadingDate: null,
    motorAmount: 0,
    waterEnabled: false,
    waterAmount: 0,
    maintenanceEnabled: false,
    maintenanceAmount: 0,
    totalDue: totals.totalDue,
    amountPaid: 0,
    pendingAmount: totals.pendingAmount,
    status: totals.status,
    additionalExpenses,
    payments: [],
  };
}

export async function getOrBuildRentCycle(
  tenantId: string,
  month: number,
  year: number,
  db?: SQLiteDatabaseAdapter,
): Promise<RentCycle> {
  const conn = await resolveDb(db);
  return runSerializedOperation(conn, () =>
    getOrBuildRentCycleInTx(conn, tenantId, month, year),
  );
}

async function saveBillCompleteInTx(
  db: SQLiteDatabaseAdapter,
  input: RentCycle,
  options?: { activityMessage?: string; activityTone?: ActivityTone; skipActivityLog?: boolean },
): Promise<RentCycle> {
  assertValidPeriod(input.month, input.year);
  if (!input.tenantId.trim()) {
    throw new Error('tenantId is required');
  }

  const tenant = await db.getFirstAsync<{ id: string; name: string }>(
    'SELECT id, name FROM tenants WHERE id = ?',
    [input.tenantId],
  );
  if (!tenant) {
    throw new Error(`Tenant not found: ${input.tenantId}`);
  }

  let resolvedLeaseId = input.leaseId ?? null;
  if (resolvedLeaseId) {
    const leaseRow = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM leases WHERE id = ?',
      [resolvedLeaseId],
    );
    if (!leaseRow) {
      resolvedLeaseId = null;
    }
  }
  if (!resolvedLeaseId) {
    const activeLease = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM leases WHERE tenant_id = ? AND status = 'active' LIMIT 1`,
      [input.tenantId],
    );
    resolvedLeaseId = activeLease?.id ?? null;
  }

  const normalizedExpenses: AdditionalExpenseItem[] = input.additionalExpenses.map(
    (item) => {
      const desc = item.description.trim();
      if (!desc) {
        throw new Error('Additional expense description cannot be empty');
      }
      if (!Number.isFinite(item.amount) || item.amount < 0) {
        throw new Error(`Invalid additional expense amount: ${item.amount}`);
      }
      const expenseDate = assertValidIsoDate(
        item.expenseDate || getTodayIsoDate(),
        'additional expense date',
      );
      const permanentId =
        item.id && !item.id.startsWith('temp-')
          ? item.id
          : createUniqueId('ae');
      return {
        id: permanentId,
        description: desc,
        amount: item.amount,
        expenseDate,
        createdAt: item.createdAt ?? new Date().toISOString(),
      };
    },
  );

  const normalizedPayments: BillPaymentItem[] = input.payments.map((payment) => {
    if (!Number.isFinite(payment.amount) || payment.amount <= 0) {
      throw new Error(`Payment amount must be > 0, got ${payment.amount}`);
    }
    if (!VALID_PAYMENT_TYPES.has(payment.paymentType)) {
      throw new Error(`Invalid payment type: ${payment.paymentType}`);
    }
    const paymentDate = assertValidIsoDate(
      payment.paymentDate || getTodayIsoDate(),
      'payment date',
    );
    const permanentId =
      payment.id && !payment.id.startsWith('temp-')
        ? payment.id
        : createUniqueId('bp');
    return {
      id: permanentId,
      amount: payment.amount,
      paymentDate,
      paymentType: payment.paymentType,
      note: payment.note ?? null,
      createdAt: payment.createdAt ?? new Date().toISOString(),
    };
  });

  const electricityReadingDate = normalizeOptionalIsoDate(
    input.electricityReadingDate,
    'electricityReadingDate',
  );
  const motorReadingDate = normalizeOptionalIsoDate(
    input.motorReadingDate,
    'motorReadingDate',
  );

  const safeBaseRent = sanitizeFiniteNonNegative(input.baseRent);
  const safeUtilitySplit = sanitizeFiniteNonNegative(input.utilitySplitAmount);
  const safeElecInit = sanitizeFiniteNonNegative(input.electricityInitialReading);
  const safeElecFinal = sanitizeFiniteNonNegative(input.electricityFinalReading);
  const safeElecMult = sanitizeFiniteNonNegative(input.electricityMultiplier);
  const safeMotorInit = sanitizeFiniteNonNegative(input.motorInitialReading);
  const safeMotorFinal = sanitizeFiniteNonNegative(input.motorFinalReading);
  const safeMotorMult = sanitizeFiniteNonNegative(input.motorMultiplier);
  const safeMotorPeople = Math.max(
    1,
    Math.floor(
      Number.isFinite(input.motorNumberOfPeople) ? input.motorNumberOfPeople : 1,
    ),
  );

  const totals = calculateBillTotals({
    baseRent: safeBaseRent,
    utilitySplitAmount: safeUtilitySplit,
    electricityEnabled: Boolean(input.electricityEnabled),
    electricityInitialReading: safeElecInit,
    electricityFinalReading: safeElecFinal,
    electricityMultiplier: safeElecMult,
    motorEnabled: Boolean(input.motorEnabled),
    motorInitialReading: safeMotorInit,
    motorFinalReading: safeMotorFinal,
    motorMultiplier: safeMotorMult,
    motorNumberOfPeople: safeMotorPeople,
    waterEnabled: Boolean(input.waterEnabled),
    waterAmount: sanitizeFiniteNonNegative(input.waterAmount),
    maintenanceEnabled: Boolean(input.maintenanceEnabled),
    maintenanceAmount: sanitizeFiniteNonNegative(input.maintenanceAmount),
    additionalExpenses: normalizedExpenses,
    payments: normalizedPayments,
    isOverdue: input.status === 'overdue',
  });

  const existingCycle = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM rent_cycles WHERE tenant_id = ? AND month = ? AND year = ?',
    [input.tenantId, input.month, input.year],
  );
  const cycleId =
    existingCycle?.id ??
    (input.id && !input.id.startsWith('temp-')
      ? input.id
      : `rc-${input.year}-${pad2(input.month)}-${input.tenantId}`);
  const nowIso = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO rent_cycles (
      id, lease_id, tenant_id, month, year, base_rent, utility_split_amount,
      electricity_enabled, electricity_initial_reading, electricity_final_reading,
      electricity_multiplier, electricity_reading_date, electricity_amount,
      motor_enabled, motor_initial_reading, motor_final_reading,
      motor_multiplier, motor_number_of_people, motor_reading_date, motor_amount,
      water_enabled, water_amount, maintenance_enabled, maintenance_amount,
      total_due, amount_paid, pending_amount, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tenant_id, month, year) DO UPDATE SET
      lease_id = excluded.lease_id,
      base_rent = excluded.base_rent,
      utility_split_amount = excluded.utility_split_amount,
      electricity_enabled = excluded.electricity_enabled,
      electricity_initial_reading = excluded.electricity_initial_reading,
      electricity_final_reading = excluded.electricity_final_reading,
      electricity_multiplier = excluded.electricity_multiplier,
      electricity_reading_date = excluded.electricity_reading_date,
      electricity_amount = excluded.electricity_amount,
      motor_enabled = excluded.motor_enabled,
      motor_initial_reading = excluded.motor_initial_reading,
      motor_final_reading = excluded.motor_final_reading,
      motor_multiplier = excluded.motor_multiplier,
      motor_number_of_people = excluded.motor_number_of_people,
      motor_reading_date = excluded.motor_reading_date,
      motor_amount = excluded.motor_amount,
      water_enabled = excluded.water_enabled,
      water_amount = excluded.water_amount,
      maintenance_enabled = excluded.maintenance_enabled,
      maintenance_amount = excluded.maintenance_amount,
      total_due = excluded.total_due,
      amount_paid = excluded.amount_paid,
      pending_amount = excluded.pending_amount,
      status = excluded.status,
      updated_at = excluded.updated_at`,
    [
      cycleId,
      resolvedLeaseId,
      input.tenantId,
      input.month,
      input.year,
      safeBaseRent,
      safeUtilitySplit,
      input.electricityEnabled ? 1 : 0,
      safeElecInit,
      safeElecFinal,
      safeElecMult,
      electricityReadingDate,
      totals.electricityAmount,
      input.motorEnabled ? 1 : 0,
      safeMotorInit,
      safeMotorFinal,
      safeMotorMult,
      totals.motorPeople,
      motorReadingDate,
      totals.motorAmount,
      input.waterEnabled ? 1 : 0,
      totals.waterAmount,
      input.maintenanceEnabled ? 1 : 0,
      totals.maintenanceAmount,
      totals.totalDue,
      totals.totalPayments,
      totals.pendingAmount,
      totals.status,
      nowIso,
    ],
  );

  await db.runAsync('DELETE FROM additional_expenses WHERE rent_cycle_id = ?', [
    cycleId,
  ]);
  await db.runAsync('DELETE FROM bill_payments WHERE rent_cycle_id = ?', [
    cycleId,
  ]);

  const savedExpenses: AdditionalExpenseItem[] = [];
  for (const exp of normalizedExpenses) {
    const createdAt = exp.createdAt ?? nowIso;
    await db.runAsync(
      `INSERT INTO additional_expenses (id, rent_cycle_id, description, amount, expense_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [exp.id, cycleId, exp.description, exp.amount, exp.expenseDate, createdAt],
    );
    savedExpenses.push({
      id: exp.id,
      rentCycleId: cycleId,
      description: exp.description,
      amount: exp.amount,
      expenseDate: exp.expenseDate,
      createdAt,
    });
  }

  const savedPayments: BillPaymentItem[] = [];
  for (const pay of normalizedPayments) {
    const createdAt = pay.createdAt ?? nowIso;
    await db.runAsync(
      `INSERT INTO bill_payments (id, rent_cycle_id, amount, payment_date, payment_type, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        pay.id,
        cycleId,
        pay.amount,
        pay.paymentDate,
        pay.paymentType,
        pay.note ?? null,
        createdAt,
      ],
    );
    savedPayments.push({
      id: pay.id,
      rentCycleId: cycleId,
      amount: pay.amount,
      paymentDate: pay.paymentDate,
      paymentType: pay.paymentType,
      note: pay.note ?? null,
      createdAt,
    });
  }

  await reconcileSubsequentRentCyclesInTx(
    db,
    input.tenantId,
    input.month,
    input.year,
    Math.max(0, totals.pendingAmount),
  );

  if (!options?.skipActivityLog) {
    const periodLabel = formatPeriodLabel(input.month, input.year);
    const defaultMsg =
      totals.status === 'paid'
        ? `${tenant.name} settled ${periodLabel} bill (${formatINR(totals.totalDue)})`
        : `Updated ${periodLabel} bill for ${tenant.name} (Pending ${formatINR(Math.max(0, totals.pendingAmount))})`;
    await insertActivityLog(db, {
      entityType: 'rent_cycle',
      entityId: cycleId,
      message: options?.activityMessage ?? defaultMsg,
      tone:
        options?.activityTone ??
        (totals.status === 'paid' ? 'lime' : 'lavender'),
    });
  }

  return {
    id: cycleId,
    leaseId: resolvedLeaseId,
    tenantId: input.tenantId,
    month: input.month,
    year: input.year,
    baseRent: safeBaseRent,
    utilitySplitAmount: safeUtilitySplit,
    electricityEnabled: Boolean(input.electricityEnabled),
    electricityInitialReading: safeElecInit,
    electricityFinalReading: safeElecFinal,
    electricityMultiplier: safeElecMult,
    electricityReadingDate,
    electricityAmount: totals.electricityAmount,
    motorEnabled: Boolean(input.motorEnabled),
    motorInitialReading: safeMotorInit,
    motorFinalReading: safeMotorFinal,
    motorMultiplier: safeMotorMult,
    motorNumberOfPeople: totals.motorPeople,
    motorReadingDate,
    motorAmount: totals.motorAmount,
    waterEnabled: Boolean(input.waterEnabled),
    waterAmount: totals.waterAmount,
    maintenanceEnabled: Boolean(input.maintenanceEnabled),
    maintenanceAmount: totals.maintenanceAmount,
    totalDue: totals.totalDue,
    amountPaid: totals.totalPayments,
    pendingAmount: totals.pendingAmount,
    status: totals.status,
    updatedAt: nowIso,
    additionalExpenses: savedExpenses,
    payments: savedPayments,
  };
}

async function reconcileSubsequentRentCyclesInTx(
  db: SQLiteDatabaseAdapter,
  tenantId: string,
  fromMonth: number,
  fromYear: number,
  initialPrevPending: number,
): Promise<void> {
  let prevMonth = fromMonth;
  let prevYear = fromYear;
  let prevPending = Math.max(0, initialPrevPending);

  for (let step = 0; step < 120; step += 1) {
    const nextMonth = prevMonth === 12 ? 1 : prevMonth + 1;
    const nextYear = prevMonth === 12 ? prevYear + 1 : prevYear;

    const nextRow = await db.getFirstAsync<RentCycleRow>(
      'SELECT * FROM rent_cycles WHERE tenant_id = ? AND month = ? AND year = ?',
      [tenantId, nextMonth, nextYear],
    );
    if (!nextRow) {
      break;
    }

    const [expenseRows, paymentRows] = await Promise.all([
      db.getAllAsync<AdditionalExpenseRow>(
        'SELECT * FROM additional_expenses WHERE rent_cycle_id = ? ORDER BY created_at ASC, id ASC',
        [nextRow.id],
      ),
      db.getAllAsync<BillPaymentRow>(
        'SELECT * FROM bill_payments WHERE rent_cycle_id = ? ORDER BY payment_date ASC, created_at ASC, id ASC',
        [nextRow.id],
      ),
    ]);

    const rawExpenses = expenseRows.map(mapAdditionalExpenseRow);
    const payments = paymentRows.map(mapBillPaymentRow);
    const prevPeriod = getPreviousPeriod(nextMonth, nextYear);

    let reconciledExpenses = rawExpenses;
    const targetDescription = `${prevPeriod.monthName} Left`;
    const targetLower = targetDescription.toLowerCase();
    const exactIdx = rawExpenses.findIndex(
      (exp) => exp.description.toLowerCase().trim() === targetLower,
    );

    if (prevPending > 0) {
      if (exactIdx >= 0) {
        const existingItem = rawExpenses[exactIdx];
        const nextAmount = Math.round(prevPending * 100) / 100;
        if (existingItem.amount !== nextAmount) {
          await db.runAsync(
            'UPDATE additional_expenses SET amount = ? WHERE id = ?',
            [nextAmount, existingItem.id],
          );
          reconciledExpenses = rawExpenses.map((exp, idx) =>
            idx === exactIdx ? { ...exp, amount: nextAmount } : exp,
          );
        }
      } else {
        const matchedOrInjected = applyCarryForward(
          rawExpenses,
          prevPending,
          prevPeriod.monthName,
        );
        if (matchedOrInjected.length > rawExpenses.length) {
          const injected = matchedOrInjected[matchedOrInjected.length - 1];
          const permanentId = createUniqueId('ae');
          const createdAt = new Date().toISOString();
          await db.runAsync(
            `INSERT INTO additional_expenses (id, rent_cycle_id, description, amount, expense_date, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              permanentId,
              nextRow.id,
              injected.description,
              injected.amount,
              injected.expenseDate,
              createdAt,
            ],
          );
          reconciledExpenses = [
            ...rawExpenses,
            {
              id: permanentId,
              rentCycleId: nextRow.id,
              description: injected.description,
              amount: injected.amount,
              expenseDate: injected.expenseDate,
              createdAt,
            },
          ];
        }
      }
    } else if (exactIdx >= 0) {
      const existingItem = rawExpenses[exactIdx];
      await db.runAsync('DELETE FROM additional_expenses WHERE id = ?', [
        existingItem.id,
      ]);
      reconciledExpenses = rawExpenses.filter((_, idx) => idx !== exactIdx);
    }

    const totals = calculateBillTotals({
      baseRent: nextRow.base_rent,
      utilitySplitAmount: nextRow.utility_split_amount,
      electricityEnabled: nextRow.electricity_enabled === 1,
      electricityInitialReading: nextRow.electricity_initial_reading,
      electricityFinalReading: nextRow.electricity_final_reading,
      electricityMultiplier: nextRow.electricity_multiplier,
      motorEnabled: nextRow.motor_enabled === 1,
      motorInitialReading: nextRow.motor_initial_reading,
      motorFinalReading: nextRow.motor_final_reading,
      motorMultiplier: nextRow.motor_multiplier,
      motorNumberOfPeople: Math.max(
        1,
        Math.floor(nextRow.motor_number_of_people || 1),
      ),
      waterEnabled: nextRow.water_enabled === 1,
      waterAmount: nextRow.water_amount,
      maintenanceEnabled: nextRow.maintenance_enabled === 1,
      maintenanceAmount: nextRow.maintenance_amount,
      additionalExpenses: reconciledExpenses,
      payments,
      isOverdue: nextRow.status === 'overdue',
    });

    await db.runAsync(
      `UPDATE rent_cycles
       SET total_due = ?, amount_paid = ?, pending_amount = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      [
        totals.totalDue,
        totals.totalPayments,
        totals.pendingAmount,
        totals.status,
        new Date().toISOString(),
        nextRow.id,
      ],
    );

    prevMonth = nextMonth;
    prevYear = nextYear;
    prevPending = Math.max(0, totals.pendingAmount);
  }
}

export async function saveBillComplete(
  input: RentCycle,
  db?: SQLiteDatabaseAdapter,
): Promise<RentCycle> {
  const conn = await resolveDb(db);
  return runSerializedTransaction(conn, () => saveBillCompleteInTx(conn, input));
}

export interface MarkRentPaidResult {
  alreadyPaid: boolean;
  rentCycleId: string;
  amountPaidNow: number;
}

export async function markRentPaid(
  unitId: string,
  month: number,
  year: number,
  db?: SQLiteDatabaseAdapter,
): Promise<MarkRentPaidResult> {
  assertValidPeriod(month, year);
  const conn = await resolveDb(db);

  return runSerializedTransaction(conn, async () => {
    const active = await conn.getFirstAsync<{
      lease_id: string;
      tenant_id: string;
      tenant_name: string;
    }>(
      `SELECT l.id AS lease_id, l.tenant_id, t.name AS tenant_name
       FROM leases l
       JOIN tenants t ON t.id = l.tenant_id
       WHERE l.unit_id = ? AND l.status = 'active' AND t.is_active = 1
       LIMIT 1`,
      [unitId],
    );

    if (!active) {
      throw new Error(`Unit ${unitId} is vacant or has no active tenant`);
    }

    const currentCycle = await getOrBuildRentCycleInTx(
      conn,
      active.tenant_id,
      month,
      year,
    );
    const amountToPay = Math.max(0, currentCycle.pendingAmount);

    if (amountToPay <= 0) {
      if (currentCycle.id) {
        return {
          alreadyPaid: true,
          rentCycleId: currentCycle.id,
          amountPaidNow: 0,
        };
      }
      const saved = await saveBillCompleteInTx(conn, currentCycle, {
        skipActivityLog: true,
      });
      return {
        alreadyPaid: true,
        rentCycleId: saved.id ?? '',
        amountPaidNow: 0,
      };
    }

    const payment: BillPaymentItem = {
      id: createUniqueId('bp'),
      amount: amountToPay,
      paymentDate: getTodayIsoDate(),
      paymentType: 'online',
      note: 'Quick Mark Paid',
    };

    const saved = await saveBillCompleteInTx(
      conn,
      {
        ...currentCycle,
        payments: [...currentCycle.payments, payment],
      },
      {
        activityMessage: `${active.tenant_name} paid ${formatINR(amountToPay)} for ${unitId}`,
        activityTone: 'lime',
      },
    );

    return {
      alreadyPaid: false,
      rentCycleId: saved.id ?? '',
      amountPaidNow: amountToPay,
    };
  });
}

export interface AddPortfolioExpenseInput {
  propertyId: string | null;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
}

export async function addPortfolioExpense(
  input: AddPortfolioExpenseInput,
  db?: SQLiteDatabaseAdapter,
): Promise<PortfolioExpense> {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Expense title cannot be empty');
  }
  if (!Number.isFinite(input.amount) || input.amount < 50) {
    throw new Error('Expense amount must be at least ₹50');
  }
  if (!VALID_EXPENSE_CATEGORIES.has(input.category)) {
    throw new Error(`Invalid expense category: ${input.category}`);
  }
  const expenseDate = assertValidIsoDate(input.expenseDate, 'expenseDate');
  const conn = await resolveDb(db);

  return runSerializedTransaction(conn, async () => {
    let propertyName: string | undefined;
    if (input.propertyId !== null) {
      const prop = await conn.getFirstAsync<{ id: string; name: string }>(
        'SELECT id, name FROM properties WHERE id = ?',
        [input.propertyId],
      );
      if (!prop) {
        throw new Error(`Property not found: ${input.propertyId}`);
      }
      propertyName = prop.name;
    }

    const expense: PortfolioExpense = {
      id: createUniqueId('e'),
      propertyId: input.propertyId,
      ...(propertyName ? { propertyName } : {}),
      title,
      category: input.category,
      amount: Math.round(input.amount * 100) / 100,
      expenseDate,
      createdAt: new Date().toISOString(),
    };

    await conn.runAsync(
      `INSERT INTO expenses (id, property_id, title, category, amount, expense_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        expense.id,
        expense.propertyId,
        expense.title,
        expense.category,
        expense.amount,
        expense.expenseDate,
        expense.createdAt,
      ],
    );

    await insertActivityLog(conn, {
      entityType: 'expense',
      entityId: expense.id,
      message: `${expense.title} logged (-${formatINR(expense.amount)})`,
      tone: 'lavender',
    });

    return expense;
  });
}

export interface ApplyUtilitySplitInput {
  propertyId: string;
  month: number;
  year: number;
  utilityTotal: number;
  allocations: Array<{ unitId: string; unitLabel?: string; weight: number }>;
}

export interface ApplyUtilitySplitResult {
  allocations: UtilitySplitAllocation[];
  updatedTenantIds: string[];
}

export async function applyUtilitySplit(
  input: ApplyUtilitySplitInput,
  db?: SQLiteDatabaseAdapter,
): Promise<ApplyUtilitySplitResult> {
  assertValidPeriod(input.month, input.year);
  if (!Number.isFinite(input.utilityTotal) || input.utilityTotal < 0) {
    throw new Error('Utility total must be a finite non-negative number');
  }

  const conn = await resolveDb(db);

  return runSerializedTransaction(conn, async () => {
    const prop = await conn.getFirstAsync<{ id: string; name: string }>(
      'SELECT id, name FROM properties WHERE id = ?',
      [input.propertyId],
    );
    if (!prop) {
      throw new Error(`Property not found: ${input.propertyId}`);
    }

    const activeRows = await conn.getAllAsync<{
      unit_id: string;
      tenant_id: string;
    }>(
      `SELECT l.unit_id, l.tenant_id
       FROM leases l
       JOIN units u ON u.id = l.unit_id
       JOIN tenants t ON t.id = l.tenant_id
       WHERE u.property_id = ? AND l.status = 'active' AND t.is_active = 1`,
      [input.propertyId],
    );

    const tenantByUnitId = new Map<string, string>();
    for (const row of activeRows) {
      tenantByUnitId.set(row.unit_id, row.tenant_id);
    }

    const occupiedAllocations = input.allocations.filter((item) =>
      tenantByUnitId.has(item.unitId),
    );
    const roundedUtilityTotal = Math.max(0, Math.round(input.utilityTotal));
    if (roundedUtilityTotal > 0 && occupiedAllocations.length === 0) {
      throw new Error(
        'Cannot apply non-zero utility split without at least one occupied unit',
      );
    }

    const computedAllocations = allocateUtilitySplit(
      roundedUtilityTotal,
      input.allocations,
    );

    const updatedTenantIds: string[] = [];
    for (const alloc of computedAllocations) {
      const tenantId = tenantByUnitId.get(alloc.unitId);
      if (!tenantId) {
        continue;
      }
      const cycle = await getOrBuildRentCycleInTx(
        conn,
        tenantId,
        input.month,
        input.year,
      );
      await saveBillCompleteInTx(
        conn,
        {
          ...cycle,
          utilitySplitAmount: alloc.amount,
        },
        { skipActivityLog: true },
      );
      updatedTenantIds.push(tenantId);
    }

    const weightsRecord: Record<string, number> = {};
    for (const item of input.allocations) {
      weightsRecord[item.unitId] = Number.isFinite(item.weight)
        ? Math.max(0, item.weight)
        : 0;
    }
    const splitDefaults: SplitterDefaults = {
      propertyId: input.propertyId,
      utilityTotal: roundedUtilityTotal,
      weights: weightsRecord,
    };

    await conn.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)',
      [UTILITY_SPLIT_DEFAULTS_KEY, JSON.stringify(splitDefaults)],
    );

    await insertActivityLog(conn, {
      entityType: 'utility_split',
      entityId: input.propertyId,
      message: `Applied ${formatINR(splitDefaults.utilityTotal)} utility split for ${prop.name}`,
      tone: 'lavender',
    });

    return {
      allocations: computedAllocations,
      updatedTenantIds,
    };
  });
}

export interface UpsertTenantInput {
  id?: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  propertyAddress?: string | null;
  monthlyRent: number;
  moveInDate?: string | null;
  kycVerified?: boolean;
  isActive?: boolean;
  unitId?: string | null;
  securityDeposit?: number;
  leaseStartDate?: string;
  leaseEndDate?: string;
}

export async function upsertTenant(
  input: UpsertTenantInput,
  db?: SQLiteDatabaseAdapter,
): Promise<Tenant> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Tenant name cannot be empty');
  }
  if (!Number.isFinite(input.monthlyRent) || input.monthlyRent <= 0) {
    throw new Error('Tenant monthlyRent must be greater than 0');
  }

  const securityDeposit =
    input.securityDeposit !== undefined
      ? sanitizeFiniteNonNegative(input.securityDeposit)
      : undefined;
  if (
    input.securityDeposit !== undefined &&
    (!Number.isFinite(input.securityDeposit) || input.securityDeposit < 0)
  ) {
    throw new Error('Security deposit must be non-negative');
  }

  const moveInDate =
    input.moveInDate !== undefined && input.moveInDate !== null
      ? assertValidIsoDate(input.moveInDate, 'moveInDate')
      : input.moveInDate ?? null;
  const leaseStart =
    input.leaseStartDate !== undefined
      ? assertValidIsoDate(input.leaseStartDate, 'leaseStartDate')
      : undefined;
  const leaseEnd =
    input.leaseEndDate !== undefined
      ? assertValidIsoDate(input.leaseEndDate, 'leaseEndDate')
      : undefined;
  if (leaseStart && leaseEnd) {
    assertValidLeaseDateRange(leaseStart, leaseEnd);
  }

  const conn = await resolveDb(db);

  return runSerializedTransaction(conn, async () => {
    const existing = input.id
      ? await conn.getFirstAsync<TenantRow>(
          'SELECT * FROM tenants WHERE id = ?',
          [input.id],
        )
      : null;

    if (existing) {
      if (existing.is_active === 0 && input.isActive !== true) {
        throw new Error('Cannot update or assign a unit to an archived tenant');
      }
      if (existing.is_active === 1 && input.isActive === false) {
        throw new Error('Use archiveOrDeleteTenant to archive an active tenant');
      }

      const nextPhone =
        input.phone !== undefined ? input.phone : existing.phone;
      const nextEmail =
        input.email !== undefined ? input.email : existing.email;
      const nextAddress =
        input.propertyAddress !== undefined
          ? input.propertyAddress
          : existing.property_address;
      const nextMoveIn =
        input.moveInDate !== undefined ? moveInDate : existing.move_in_date;
      const nextKyc =
        input.kycVerified !== undefined
          ? input.kycVerified
          : existing.kyc_verified === 1;
      const nextIsActive = input.isActive === true ? 1 : existing.is_active;

      await conn.runAsync(
        `UPDATE tenants
         SET name = ?, phone = ?, email = ?, property_address = ?,
             monthly_rent = ?, move_in_date = ?, kyc_verified = ?, is_active = ?
         WHERE id = ?`,
        [
          name,
          nextPhone ?? null,
          nextEmail ?? null,
          nextAddress ?? null,
          input.monthlyRent,
          nextMoveIn ?? null,
          nextKyc ? 1 : 0,
          nextIsActive,
          existing.id,
        ],
      );

      const currentLease = await conn.getFirstAsync<LeaseRow>(
        `SELECT * FROM leases WHERE tenant_id = ? AND status = 'active' LIMIT 1`,
        [existing.id],
      );

      if (input.unitId === null) {
        if (currentLease) {
          await conn.runAsync(
            `UPDATE leases SET status = 'terminated' WHERE id = ?`,
            [currentLease.id],
          );
        }
      } else if (input.unitId !== undefined) {
        const unitRow = await conn.getFirstAsync<{ id: string }>(
          'SELECT id FROM units WHERE id = ?',
          [input.unitId],
        );
        if (!unitRow) {
          throw new Error(`Unit not found: ${input.unitId}`);
        }

        const conflicting = await conn.getFirstAsync<{
          id: string;
          tenant_id: string;
        }>(
          `SELECT id, tenant_id FROM leases
           WHERE unit_id = ? AND status = 'active' AND tenant_id != ?`,
          [input.unitId, existing.id],
        );
        if (conflicting) {
          throw new Error(`Unit ${input.unitId} is already occupied by an active tenant`);
        }

        if (currentLease && currentLease.unit_id === input.unitId) {
          const effectiveStart = leaseStart ?? currentLease.start_date;
          const effectiveEnd = leaseEnd ?? currentLease.end_date;
          assertValidLeaseDateRange(effectiveStart, effectiveEnd);
          await conn.runAsync(
            `UPDATE leases
             SET monthly_rent = ?, security_deposit = ?, start_date = ?, end_date = ?
             WHERE id = ?`,
            [
              input.monthlyRent,
              securityDeposit ?? currentLease.security_deposit,
              effectiveStart,
              effectiveEnd,
              currentLease.id,
            ],
          );
        } else {
          if (currentLease) {
            await conn.runAsync(
              `UPDATE leases SET status = 'terminated' WHERE id = ?`,
              [currentLease.id],
            );
          }
          const startDate = leaseStart ?? nextMoveIn ?? getTodayIsoDate();
          const endDate = leaseEnd ?? addOneYearIso(startDate);
          assertValidLeaseDateRange(startDate, endDate);
          await conn.runAsync(
            `INSERT INTO leases (id, unit_id, tenant_id, monthly_rent, security_deposit, start_date, end_date, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
            [
              createUniqueId('lease'),
              input.unitId,
              existing.id,
              input.monthlyRent,
              securityDeposit ?? 0,
              startDate,
              endDate,
            ],
          );
        }
      } else if (currentLease) {
        const effectiveStart = leaseStart ?? currentLease.start_date;
        const effectiveEnd = leaseEnd ?? currentLease.end_date;
        assertValidLeaseDateRange(effectiveStart, effectiveEnd);
        await conn.runAsync(
          `UPDATE leases
           SET monthly_rent = ?, security_deposit = ?, start_date = ?, end_date = ?
           WHERE id = ?`,
          [
            input.monthlyRent,
            securityDeposit ?? currentLease.security_deposit,
            effectiveStart,
            effectiveEnd,
            currentLease.id,
          ],
        );
      }

      await insertActivityLog(conn, {
        entityType: 'tenant',
        entityId: existing.id,
        message: `Updated tenant ${name}`,
        tone: 'lavender',
      });

      const updatedRow = await conn.getFirstAsync<TenantRow>(
        'SELECT * FROM tenants WHERE id = ?',
        [existing.id],
      );
      if (!updatedRow) {
        throw new Error(`Failed to read updated tenant: ${existing.id}`);
      }
      return mapTenantRow(updatedRow);
    }

    const newTenantId = input.id?.trim() || createUniqueId('t');
    const nowIso = new Date().toISOString();
    const resolvedMoveIn = moveInDate ?? getTodayIsoDate();

    if (input.unitId) {
      const unitRow = await conn.getFirstAsync<{ id: string }>(
        'SELECT id FROM units WHERE id = ?',
        [input.unitId],
      );
      if (!unitRow) {
        throw new Error(`Unit not found: ${input.unitId}`);
      }
      const conflicting = await conn.getFirstAsync<{ id: string }>(
        `SELECT id FROM leases WHERE unit_id = ? AND status = 'active'`,
        [input.unitId],
      );
      if (conflicting) {
        throw new Error(`Unit ${input.unitId} is already occupied by an active tenant`);
      }
    }

    const newStartDate = leaseStart ?? resolvedMoveIn;
    const newEndDate = leaseEnd ?? addOneYearIso(newStartDate);
    if (input.unitId) {
      assertValidLeaseDateRange(newStartDate, newEndDate);
    }

    await conn.runAsync(
      `INSERT INTO tenants (id, name, phone, email, property_address, monthly_rent, move_in_date, kyc_verified, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        newTenantId,
        name,
        input.phone ?? null,
        input.email ?? null,
        input.propertyAddress ?? null,
        input.monthlyRent,
        resolvedMoveIn,
        input.kycVerified ? 1 : 0,
        nowIso,
      ],
    );

    if (input.unitId) {
      await conn.runAsync(
        `INSERT INTO leases (id, unit_id, tenant_id, monthly_rent, security_deposit, start_date, end_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
        [
          createUniqueId('lease'),
          input.unitId,
          newTenantId,
          input.monthlyRent,
          securityDeposit ?? 0,
          newStartDate,
          newEndDate,
        ],
      );
    }

    await insertActivityLog(conn, {
      entityType: 'tenant',
      entityId: newTenantId,
      message: `Added tenant ${name}`,
      tone: 'lime',
    });

    const insertedRow = await conn.getFirstAsync<TenantRow>(
      'SELECT * FROM tenants WHERE id = ?',
      [newTenantId],
    );
    if (!insertedRow) {
      throw new Error(`Failed to read inserted tenant: ${newTenantId}`);
    }
    return mapTenantRow(insertedRow);
  });
}

export async function archiveOrDeleteTenant(
  tenantId: string,
  mode: 'archive' | 'delete',
  db?: SQLiteDatabaseAdapter,
): Promise<void> {
  const conn = await resolveDb(db);
  await runSerializedTransaction(conn, async () => {
    const tenant = await conn.getFirstAsync<{ id: string; name: string }>(
      'SELECT id, name FROM tenants WHERE id = ?',
      [tenantId],
    );
    if (!tenant) {
      throw new Error(`Tenant not found: ${tenantId}`);
    }

    if (mode === 'archive') {
      await conn.runAsync('UPDATE tenants SET is_active = 0 WHERE id = ?', [
        tenantId,
      ]);
      await conn.runAsync(
        `UPDATE leases SET status = 'terminated' WHERE tenant_id = ? AND status = 'active'`,
        [tenantId],
      );
      await insertActivityLog(conn, {
        entityType: 'tenant',
        entityId: tenantId,
        message: `Archived tenant ${tenant.name}`,
        tone: 'pink',
      });
      return;
    }

    await conn.runAsync('DELETE FROM tenants WHERE id = ?', [tenantId]);
    await insertActivityLog(conn, {
      entityType: 'tenant',
      entityId: tenantId,
      message: `Deleted tenant ${tenant.name}`,
      tone: 'pink',
    });
  });
}

export async function updateAppSettings(
  partialSettings: Partial<AppSettings>,
  db?: SQLiteDatabaseAdapter,
): Promise<AppSettings> {
  const conn = await resolveDb(db);

  return runSerializedTransaction(conn, async () => {
    const current = await readPortfolioSettings(conn);
    const merged: AppSettings = {
      ...current,
      ...partialSettings,
    };

    const ownerName = merged.ownerName.trim();
    if (!ownerName) {
      throw new Error('ownerName cannot be empty');
    }
    const upiVpa = merged.upiVpa.trim();
    if (upiVpa && !UPI_VPA_REGEX.test(upiVpa)) {
      throw new Error(`Invalid UPI VPA: ${upiVpa}`);
    }
    if (
      !Number.isFinite(merged.defaultElectricityRate) ||
      merged.defaultElectricityRate < 0
    ) {
      throw new Error('defaultElectricityRate must be finite and >= 0');
    }
    if (
      !Number.isFinite(merged.defaultMotorRate) ||
      merged.defaultMotorRate < 0
    ) {
      throw new Error('defaultMotorRate must be finite and >= 0');
    }
    if (
      !Number.isFinite(merged.defaultMotorPeople) ||
      merged.defaultMotorPeople < 1
    ) {
      throw new Error('defaultMotorPeople must be >= 1');
    }

    const ownerInitials =
      partialSettings.ownerInitials !== undefined &&
      partialSettings.ownerInitials.trim().length > 0
        ? partialSettings.ownerInitials.trim().toUpperCase().slice(0, 3)
        : partialSettings.ownerName !== undefined
          ? deriveInitials(ownerName)
          : current.ownerInitials;

    const sanitized: AppSettings = {
      ownerName,
      ownerInitials,
      upiVpa,
      upiPayeeName: merged.upiPayeeName.trim() || ownerName,
      autoReminders: Boolean(merged.autoReminders),
      expiryAlerts: Boolean(merged.expiryAlerts),
      cloudBackup: Boolean(merged.cloudBackup),
      mpinEnabled: Boolean(merged.mpinEnabled),
      biometricEnabled: Boolean(merged.biometricEnabled),
      defaultElectricityRate: merged.defaultElectricityRate,
      defaultMotorRate: merged.defaultMotorRate,
      defaultMotorPeople: Math.max(1, Math.floor(merged.defaultMotorPeople)),
    };

    await conn.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)',
      [PORTFOLIO_SETTINGS_KEY, JSON.stringify(sanitized)],
    );

    return sanitized;
  });
}
