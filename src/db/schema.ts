import type { SQLiteDatabaseAdapter } from './database';

export const SCHEMA_VERSION = 1;

export const ALL_TABLES = [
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
] as const;

export const SCHEMA_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS properties (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    floor_plan_config_json TEXT,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS units (
    id TEXT PRIMARY KEY NOT NULL,
    property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    unit_type TEXT NOT NULL,
    monthly_rent REAL NOT NULL CHECK (monthly_rent >= 0),
    svg_x REAL NOT NULL,
    svg_y REAL NOT NULL,
    svg_w REAL NOT NULL,
    svg_h REAL NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    property_address TEXT,
    monthly_rent REAL NOT NULL CHECK (monthly_rent > 0),
    move_in_date TEXT,
    kyc_verified INTEGER NOT NULL DEFAULT 0 CHECK (kyc_verified IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS leases (
    id TEXT PRIMARY KEY NOT NULL,
    unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    monthly_rent REAL NOT NULL CHECK (monthly_rent > 0),
    security_deposit REAL NOT NULL DEFAULT 0 CHECK (security_deposit >= 0),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'terminated'))
  );`,
  `CREATE TABLE IF NOT EXISTS rent_cycles (
    id TEXT PRIMARY KEY NOT NULL,
    lease_id TEXT REFERENCES leases(id) ON DELETE SET NULL,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    year INTEGER NOT NULL CHECK (year >= 2000),
    base_rent REAL NOT NULL DEFAULT 0,
    utility_split_amount REAL NOT NULL DEFAULT 0,
    electricity_enabled INTEGER NOT NULL DEFAULT 0 CHECK (electricity_enabled IN (0, 1)),
    electricity_initial_reading REAL NOT NULL DEFAULT 0,
    electricity_final_reading REAL NOT NULL DEFAULT 0,
    electricity_multiplier REAL NOT NULL DEFAULT 9,
    electricity_reading_date TEXT,
    electricity_amount REAL NOT NULL DEFAULT 0,
    motor_enabled INTEGER NOT NULL DEFAULT 0 CHECK (motor_enabled IN (0, 1)),
    motor_initial_reading REAL NOT NULL DEFAULT 0,
    motor_final_reading REAL NOT NULL DEFAULT 0,
    motor_multiplier REAL NOT NULL DEFAULT 9,
    motor_number_of_people INTEGER NOT NULL DEFAULT 2 CHECK (motor_number_of_people >= 1),
    motor_reading_date TEXT,
    motor_amount REAL NOT NULL DEFAULT 0,
    water_enabled INTEGER NOT NULL DEFAULT 0 CHECK (water_enabled IN (0, 1)),
    water_amount REAL NOT NULL DEFAULT 0,
    maintenance_enabled INTEGER NOT NULL DEFAULT 0 CHECK (maintenance_enabled IN (0, 1)),
    maintenance_amount REAL NOT NULL DEFAULT 0,
    total_due REAL NOT NULL DEFAULT 0,
    amount_paid REAL NOT NULL DEFAULT 0,
    pending_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('paid', 'partial', 'pending', 'overdue')),
    updated_at TEXT NOT NULL,
    UNIQUE (tenant_id, month, year)
  );`,
  `CREATE TABLE IF NOT EXISTS additional_expenses (
    id TEXT PRIMARY KEY NOT NULL,
    rent_cycle_id TEXT NOT NULL REFERENCES rent_cycles(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount >= 0),
    expense_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS bill_payments (
    id TEXT PRIMARY KEY NOT NULL,
    rent_cycle_id TEXT NOT NULL REFERENCES rent_cycles(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount > 0),
    payment_date TEXT NOT NULL,
    payment_type TEXT NOT NULL CHECK (payment_type IN ('cash', 'online')),
    note TEXT,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY NOT NULL,
    property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Maintenance', 'Electricity', 'Repairs', 'Operations')),
    amount REAL NOT NULL CHECK (amount >= 50),
    expense_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('rent_cycle', 'expense', 'lease', 'tenant', 'utility_split', 'system')),
    entity_id TEXT NOT NULL,
    message TEXT NOT NULL,
    tone TEXT NOT NULL CHECK (tone IN ('lime', 'pink', 'lavender')),
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value_json TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_units_property_id ON units(property_id);`,
  `CREATE INDEX IF NOT EXISTS idx_leases_unit_status ON leases(unit_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_leases_tenant_status ON leases(tenant_id, status);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_leases_one_active_per_unit ON leases(unit_id) WHERE status = 'active';`,
  `CREATE INDEX IF NOT EXISTS idx_rent_cycles_period ON rent_cycles(year, month);`,
  `CREATE INDEX IF NOT EXISTS idx_rent_cycles_tenant_period ON rent_cycles(tenant_id, year, month);`,
  `CREATE INDEX IF NOT EXISTS idx_additional_expenses_cycle ON additional_expenses(rent_cycle_id);`,
  `CREATE INDEX IF NOT EXISTS idx_bill_payments_cycle ON bill_payments(rent_cycle_id);`,
  `CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);`,
  `CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);`,
];

export const SCHEMA_SQL = SCHEMA_DDL_STATEMENTS.join('\n');

export async function applySchema(db: SQLiteDatabaseAdapter): Promise<void> {
  await db.execAsync(`PRAGMA foreign_keys = ON;\n${SCHEMA_SQL}`);
}
