import type {
  ActivityLogItem,
  AppSettings,
  BillPaymentItem,
  Lease,
  PortfolioExpense,
  Property,
  RentCycle,
  Tenant,
  Unit,
} from '../types/domain';
import type { SQLiteDatabaseAdapter } from './database';

export const DEFAULT_PERIOD_MONTH = 11;
export const DEFAULT_PERIOD_YEAR = 2026;
export const SEED_REFERENCE_NOW = new Date('2026-11-28T00:00:00Z');
export const SEED_VERSION_KEY = 'seed_version';
export const SEED_VERSION_VALUE = '1';
export const PORTFOLIO_SETTINGS_KEY = 'portfolio_settings';
export const UTILITY_SPLIT_DEFAULTS_KEY = 'utility_split_defaults';

export interface SplitterDefaults {
  propertyId: string;
  utilityTotal: number;
  weights: Record<string, number>;
}

export interface HistoricalCashflowEntry {
  label: string;
  month: number;
  year: number;
  rentCollected: number;
  expensesTotal: number;
}

export const SEED_PROPERTIES: readonly Property[] = [
  {
    id: 'prop-1',
    name: 'PrimeNest Duplex',
    address: 'Indiranagar, Bengaluru',
    floorPlanConfigJson: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prop-2',
    name: 'Aurora Residences',
    address: 'C-Scheme, Jaipur',
    floorPlanConfigJson: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prop-3',
    name: 'Skyline Suites',
    address: 'Bandra West, Mumbai',
    floorPlanConfigJson: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export const SEED_UNITS: readonly Unit[] = [
  {
    id: 'U-101',
    propertyId: 'prop-1',
    label: '101',
    unitType: '2 BHK',
    monthlyRent: 28000,
    svgX: 16,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'U-102',
    propertyId: 'prop-1',
    label: '102',
    unitType: '2 BHK',
    monthlyRent: 26500,
    svgX: 155,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'U-201',
    propertyId: 'prop-1',
    label: '201',
    unitType: '3 BHK',
    monthlyRent: 36000,
    svgX: 16,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
  {
    id: 'U-202',
    propertyId: 'prop-1',
    label: '202',
    unitType: '1 BHK',
    monthlyRent: 19500,
    svgX: 155,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
  {
    id: 'A-01',
    propertyId: 'prop-2',
    label: 'A1',
    unitType: '2 BHK',
    monthlyRent: 24000,
    svgX: 16,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'A-02',
    propertyId: 'prop-2',
    label: 'A2',
    unitType: '2 BHK',
    monthlyRent: 24000,
    svgX: 155,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'A-03',
    propertyId: 'prop-2',
    label: 'A3',
    unitType: 'Studio',
    monthlyRent: 16000,
    svgX: 16,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
  {
    id: 'A-04',
    propertyId: 'prop-2',
    label: 'A4',
    unitType: 'Penthouse',
    monthlyRent: 42000,
    svgX: 155,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
  {
    id: 'S-11',
    propertyId: 'prop-3',
    label: 'S11',
    unitType: '1 BHK',
    monthlyRent: 34000,
    svgX: 16,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'S-12',
    propertyId: 'prop-3',
    label: 'S12',
    unitType: '1 BHK',
    monthlyRent: 34000,
    svgX: 155,
    svgY: 18,
    svgW: 125,
    svgH: 86,
  },
  {
    id: 'S-21',
    propertyId: 'prop-3',
    label: 'S21',
    unitType: '2 BHK',
    monthlyRent: 48000,
    svgX: 16,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
  {
    id: 'S-22',
    propertyId: 'prop-3',
    label: 'S22',
    unitType: '2 BHK',
    monthlyRent: 48000,
    svgX: 155,
    svgY: 120,
    svgW: 125,
    svgH: 92,
  },
];

export const SEED_TENANTS: readonly Tenant[] = [
  {
    id: 't-1',
    name: 'Aarav Mehta',
    phone: '+91 98201 44120',
    email: null,
    propertyAddress: 'PrimeNest Duplex, Unit 101',
    monthlyRent: 28000,
    moveInDate: '2026-08-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-08-05T00:00:00.000Z',
  },
  {
    id: 't-2',
    name: 'Riya Kapoor',
    phone: '+91 98112 78234',
    email: null,
    propertyAddress: 'PrimeNest Duplex, Unit 102',
    monthlyRent: 26500,
    moveInDate: '2025-12-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2025-12-05T00:00:00.000Z',
  },
  {
    id: 't-3',
    name: 'Kabir Nair',
    phone: '+91 99004 55109',
    email: null,
    propertyAddress: 'PrimeNest Duplex, Unit 201',
    monthlyRent: 36000,
    moveInDate: '2026-05-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-05-05T00:00:00.000Z',
  },
  {
    id: 't-4',
    name: 'Sneha Joshi',
    phone: '+91 97845 12390',
    email: null,
    propertyAddress: 'Aurora Residences, Unit A1',
    monthlyRent: 24000,
    moveInDate: '2026-04-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-04-05T00:00:00.000Z',
  },
  {
    id: 't-5',
    name: 'Vikram Rathore',
    phone: '+91 94140 88211',
    email: null,
    propertyAddress: 'Aurora Residences, Unit A2',
    monthlyRent: 24000,
    moveInDate: '2026-06-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-06-05T00:00:00.000Z',
  },
  {
    id: 't-6',
    name: 'Neha Verma',
    phone: '+91 98290 61204',
    email: null,
    propertyAddress: 'Aurora Residences, Unit A3',
    monthlyRent: 16000,
    moveInDate: '2026-01-05',
    kycVerified: false,
    isActive: true,
    createdAt: '2026-01-05T00:00:00.000Z',
  },
  {
    id: 't-7',
    name: 'Devansh Sharma',
    phone: '+91 99281 30495',
    email: null,
    propertyAddress: 'Aurora Residences, Unit A4',
    monthlyRent: 42000,
    moveInDate: '2026-11-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-11-05T00:00:00.000Z',
  },
  {
    id: 't-8',
    name: 'Ananya Iyer',
    phone: '+91 98192 77310',
    email: null,
    propertyAddress: 'Skyline Suites, Unit S11',
    monthlyRent: 34000,
    moveInDate: '2026-03-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-03-05T00:00:00.000Z',
  },
  {
    id: 't-9',
    name: 'Rohan Deshmukh',
    phone: '+91 98208 11945',
    email: null,
    propertyAddress: 'Skyline Suites, Unit S12',
    monthlyRent: 34000,
    moveInDate: '2026-07-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-07-05T00:00:00.000Z',
  },
  {
    id: 't-10',
    name: 'Meera Kulkarni',
    phone: '+91 98331 64022',
    email: null,
    propertyAddress: 'Skyline Suites, Unit S21',
    monthlyRent: 48000,
    moveInDate: '2025-12-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2025-12-05T00:00:00.000Z',
  },
  {
    id: 't-11',
    name: 'Siddharth Rao',
    phone: '+91 97690 45128',
    email: null,
    propertyAddress: 'Skyline Suites, Unit S22',
    monthlyRent: 48000,
    moveInDate: '2026-09-05',
    kycVerified: true,
    isActive: true,
    createdAt: '2026-09-05T00:00:00.000Z',
  },
];

export const SEED_LEASES: readonly Lease[] = [
  {
    id: 'lease-1',
    unitId: 'U-101',
    tenantId: 't-1',
    monthlyRent: 28000,
    securityDeposit: 84000,
    startDate: '2026-08-05',
    endDate: '2027-08-14',
    status: 'active',
  },
  {
    id: 'lease-2',
    unitId: 'U-102',
    tenantId: 't-2',
    monthlyRent: 26500,
    securityDeposit: 79500,
    startDate: '2025-12-05',
    endDate: '2026-12-20',
    status: 'active',
  },
  {
    id: 'lease-3',
    unitId: 'U-201',
    tenantId: 't-3',
    monthlyRent: 36000,
    securityDeposit: 108000,
    startDate: '2026-05-05',
    endDate: '2027-05-01',
    status: 'active',
  },
  {
    id: 'lease-4',
    unitId: 'A-01',
    tenantId: 't-4',
    monthlyRent: 24000,
    securityDeposit: 48000,
    startDate: '2026-04-05',
    endDate: '2027-03-30',
    status: 'active',
  },
  {
    id: 'lease-5',
    unitId: 'A-02',
    tenantId: 't-5',
    monthlyRent: 24000,
    securityDeposit: 48000,
    startDate: '2026-06-05',
    endDate: '2027-06-15',
    status: 'active',
  },
  {
    id: 'lease-6',
    unitId: 'A-03',
    tenantId: 't-6',
    monthlyRent: 16000,
    securityDeposit: 32000,
    startDate: '2026-01-05',
    endDate: '2027-01-10',
    status: 'active',
  },
  {
    id: 'lease-7',
    unitId: 'A-04',
    tenantId: 't-7',
    monthlyRent: 42000,
    securityDeposit: 84000,
    startDate: '2026-11-05',
    endDate: '2027-11-05',
    status: 'active',
  },
  {
    id: 'lease-8',
    unitId: 'S-11',
    tenantId: 't-8',
    monthlyRent: 34000,
    securityDeposit: 102000,
    startDate: '2026-03-05',
    endDate: '2027-02-28',
    status: 'active',
  },
  {
    id: 'lease-9',
    unitId: 'S-12',
    tenantId: 't-9',
    monthlyRent: 34000,
    securityDeposit: 102000,
    startDate: '2026-07-05',
    endDate: '2027-07-18',
    status: 'active',
  },
  {
    id: 'lease-10',
    unitId: 'S-21',
    tenantId: 't-10',
    monthlyRent: 48000,
    securityDeposit: 144000,
    startDate: '2025-12-05',
    endDate: '2026-12-09',
    status: 'active',
  },
  {
    id: 'lease-11',
    unitId: 'S-22',
    tenantId: 't-11',
    monthlyRent: 48000,
    securityDeposit: 144000,
    startDate: '2026-09-05',
    endDate: '2027-09-22',
    status: 'active',
  },
];

const OVERDUE_TENANT_IDS = new Set(['t-2', 't-6', 't-10']);

export const SEED_RENT_CYCLES: readonly RentCycle[] = SEED_LEASES.map((lease) => {
  const isOverdue = OVERDUE_TENANT_IDS.has(lease.tenantId);
  const amountPaid = isOverdue ? 0 : lease.monthlyRent;
  const pendingAmount = isOverdue ? lease.monthlyRent : 0;
  return {
    id: `rc-2026-11-${lease.tenantId}`,
    leaseId: lease.id,
    tenantId: lease.tenantId,
    month: DEFAULT_PERIOD_MONTH,
    year: DEFAULT_PERIOD_YEAR,
    baseRent: lease.monthlyRent,
    utilitySplitAmount: 0,
    electricityEnabled: false,
    electricityInitialReading: 0,
    electricityFinalReading: 0,
    electricityMultiplier: 9,
    electricityReadingDate: null,
    electricityAmount: 0,
    motorEnabled: false,
    motorInitialReading: 0,
    motorFinalReading: 0,
    motorMultiplier: 9,
    motorNumberOfPeople: 2,
    motorReadingDate: null,
    motorAmount: 0,
    waterEnabled: false,
    waterAmount: 0,
    maintenanceEnabled: false,
    maintenanceAmount: 0,
    totalDue: lease.monthlyRent,
    amountPaid,
    pendingAmount,
    status: isOverdue ? 'overdue' : 'paid',
    updatedAt: '2026-11-05T10:00:00.000Z',
    additionalExpenses: [],
    payments: isOverdue
      ? []
      : [
          {
            id: `bp-2026-11-${lease.tenantId}`,
            rentCycleId: `rc-2026-11-${lease.tenantId}`,
            amount: lease.monthlyRent,
            paymentDate: '2026-11-05',
            paymentType: 'online',
            note: 'November Rent',
            createdAt: '2026-11-05T10:00:00.000Z',
          },
        ],
  };
});

export const SEED_BILL_PAYMENTS: readonly BillPaymentItem[] = SEED_RENT_CYCLES.flatMap(
  (cycle) => cycle.payments,
);

export const SEED_EXPENSES: readonly PortfolioExpense[] = [
  {
    id: 'e-1',
    propertyId: 'prop-3',
    title: 'Elevator Annual Servicing',
    category: 'Maintenance',
    amount: 12500,
    expenseDate: '2026-11-24',
    createdAt: '2026-11-24T12:00:00.000Z',
  },
  {
    id: 'e-2',
    propertyId: 'prop-1',
    title: 'Common Area Electricity',
    category: 'Electricity',
    amount: 4200,
    expenseDate: '2026-11-21',
    createdAt: '2026-11-21T12:00:00.000Z',
  },
  {
    id: 'e-3',
    propertyId: 'prop-2',
    title: 'Plumbing & Sump Pump Repair',
    category: 'Repairs',
    amount: 3150,
    expenseDate: '2026-11-17',
    createdAt: '2026-11-17T12:00:00.000Z',
  },
  {
    id: 'e-4',
    propertyId: 'prop-1',
    title: 'Security & Gate CCTV',
    category: 'Operations',
    amount: 5800,
    expenseDate: '2026-11-10',
    createdAt: '2026-11-10T12:00:00.000Z',
  },
];

export const SEED_ACTIVITY_LOGS: readonly ActivityLogItem[] = [
  {
    id: 'act-1',
    entityType: 'rent_cycle',
    entityId: 'rc-2026-11-t-1',
    message: 'Aarav Mehta paid ₹28,000 for U-101',
    tone: 'lime',
    createdAt: '2026-11-28T07:41:00.000Z',
  },
  {
    id: 'act-2',
    entityType: 'lease',
    entityId: 'lease-10',
    message: 'Meera Kulkarni lease expires in 11 days',
    tone: 'pink',
    createdAt: '2026-11-28T04:41:00.000Z',
  },
  {
    id: 'act-3',
    entityType: 'expense',
    entityId: 'e-1',
    message: 'Elevator servicing logged (-₹12,500)',
    tone: 'lavender',
    createdAt: '2026-11-24T12:00:00.000Z',
  },
];

export const HISTORICAL_CASHFLOW_BASELINE: readonly HistoricalCashflowEntry[] = [
  { label: 'Jun', month: 6, year: 2026, rentCollected: 215000, expensesTotal: 18000 },
  { label: 'Jul', month: 7, year: 2026, rentCollected: 230000, expensesTotal: 22000 },
  { label: 'Aug', month: 8, year: 2026, rentCollected: 224000, expensesTotal: 15500 },
  { label: 'Sep', month: 9, year: 2026, rentCollected: 248000, expensesTotal: 31000 },
  { label: 'Oct', month: 10, year: 2026, rentCollected: 255000, expensesTotal: 19000 },
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  ownerName: 'Arjun Khurana',
  ownerInitials: 'AK',
  upiVpa: 'arjun.khurana@okicici',
  upiPayeeName: 'Arjun Khurana',
  autoReminders: true,
  expiryAlerts: true,
  cloudBackup: true,
  mpinEnabled: false,
  biometricEnabled: false,
  defaultElectricityRate: 9,
  defaultMotorRate: 9,
  defaultMotorPeople: 2,
};

export const SEED_SPLITTER_DEFAULTS: SplitterDefaults = {
  propertyId: 'prop-1',
  utilityTotal: 6400,
  weights: {
    'U-101': 30,
    'U-102': 25,
    'U-201': 25,
    'U-202': 20,
  },
};

export async function seedDatabaseIfEmptyInTx(
  db: SQLiteDatabaseAdapter,
): Promise<boolean> {
  const marker = await db.getFirstAsync<{ value_json: string }>(
    'SELECT value_json FROM app_settings WHERE key = ?',
    [SEED_VERSION_KEY],
  );
  if (marker !== null) {
    return false;
  }

  const existingProperties = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM properties',
  );
  if ((existingProperties?.count ?? 0) > 0) {
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)',
      [SEED_VERSION_KEY, JSON.stringify(SEED_VERSION_VALUE)],
    );
    return false;
  }

  for (const prop of SEED_PROPERTIES) {
    await db.runAsync(
      `INSERT INTO properties (id, name, address, floor_plan_config_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        prop.id,
        prop.name,
        prop.address,
        prop.floorPlanConfigJson ?? null,
        prop.createdAt,
      ],
    );
  }

  for (const unit of SEED_UNITS) {
    await db.runAsync(
      `INSERT INTO units (id, property_id, label, unit_type, monthly_rent, svg_x, svg_y, svg_w, svg_h)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        unit.id,
        unit.propertyId,
        unit.label,
        unit.unitType,
        unit.monthlyRent,
        unit.svgX,
        unit.svgY,
        unit.svgW,
        unit.svgH,
      ],
    );
  }

  for (const tenant of SEED_TENANTS) {
    await db.runAsync(
      `INSERT INTO tenants (id, name, phone, email, property_address, monthly_rent, move_in_date, kyc_verified, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tenant.id,
        tenant.name,
        tenant.phone,
        tenant.email,
        tenant.propertyAddress,
        tenant.monthlyRent,
        tenant.moveInDate,
        tenant.kycVerified ? 1 : 0,
        tenant.isActive ? 1 : 0,
        tenant.createdAt,
      ],
    );
  }

  for (const lease of SEED_LEASES) {
    await db.runAsync(
      `INSERT INTO leases (id, unit_id, tenant_id, monthly_rent, security_deposit, start_date, end_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        lease.id,
        lease.unitId,
        lease.tenantId,
        lease.monthlyRent,
        lease.securityDeposit,
        lease.startDate,
        lease.endDate,
        lease.status,
      ],
    );
  }

  for (const cycle of SEED_RENT_CYCLES) {
    await db.runAsync(
      `INSERT INTO rent_cycles (
        id, lease_id, tenant_id, month, year, base_rent, utility_split_amount,
        electricity_enabled, electricity_initial_reading, electricity_final_reading,
        electricity_multiplier, electricity_reading_date, electricity_amount,
        motor_enabled, motor_initial_reading, motor_final_reading,
        motor_multiplier, motor_number_of_people, motor_reading_date, motor_amount,
        water_enabled, water_amount, maintenance_enabled, maintenance_amount,
        total_due, amount_paid, pending_amount, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cycle.id ?? `rc-${cycle.year}-${String(cycle.month).padStart(2, '0')}-${cycle.tenantId}`,
        cycle.leaseId,
        cycle.tenantId,
        cycle.month,
        cycle.year,
        cycle.baseRent,
        cycle.utilitySplitAmount,
        cycle.electricityEnabled ? 1 : 0,
        cycle.electricityInitialReading,
        cycle.electricityFinalReading,
        cycle.electricityMultiplier,
        cycle.electricityReadingDate,
        cycle.electricityAmount,
        cycle.motorEnabled ? 1 : 0,
        cycle.motorInitialReading,
        cycle.motorFinalReading,
        cycle.motorMultiplier,
        cycle.motorNumberOfPeople,
        cycle.motorReadingDate,
        cycle.motorAmount,
        cycle.waterEnabled ? 1 : 0,
        cycle.waterAmount,
        cycle.maintenanceEnabled ? 1 : 0,
        cycle.maintenanceAmount,
        cycle.totalDue,
        cycle.amountPaid,
        cycle.pendingAmount,
        cycle.status,
        cycle.updatedAt ?? '2026-11-05T10:00:00.000Z',
      ],
    );
  }

  for (const payment of SEED_BILL_PAYMENTS) {
    await db.runAsync(
      `INSERT INTO bill_payments (id, rent_cycle_id, amount, payment_date, payment_type, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        payment.id,
        payment.rentCycleId ?? '',
        payment.amount,
        payment.paymentDate,
        payment.paymentType,
        payment.note ?? null,
        payment.createdAt ?? '2026-11-05T10:00:00.000Z',
      ],
    );
  }

  for (const expense of SEED_EXPENSES) {
    await db.runAsync(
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
  }

  for (const log of SEED_ACTIVITY_LOGS) {
    await db.runAsync(
      `INSERT INTO activity_logs (id, entity_type, entity_id, message, tone, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        log.id,
        log.entityType,
        log.entityId,
        log.message,
        log.tone,
        log.createdAt,
      ],
    );
  }

  await db.runAsync(
    'INSERT INTO app_settings (key, value_json) VALUES (?, ?)',
    [PORTFOLIO_SETTINGS_KEY, JSON.stringify(DEFAULT_APP_SETTINGS)],
  );
  await db.runAsync(
    'INSERT INTO app_settings (key, value_json) VALUES (?, ?)',
    [UTILITY_SPLIT_DEFAULTS_KEY, JSON.stringify(SEED_SPLITTER_DEFAULTS)],
  );
  await db.runAsync(
    'INSERT INTO app_settings (key, value_json) VALUES (?, ?)',
    [SEED_VERSION_KEY, JSON.stringify(SEED_VERSION_VALUE)],
  );

  return true;
}

export async function seedDatabaseIfEmpty(
  db: SQLiteDatabaseAdapter,
): Promise<boolean> {
  let seeded = false;
  await db.withTransactionAsync(async () => {
    seeded = await seedDatabaseIfEmptyInTx(db);
  });
  return seeded;
}
