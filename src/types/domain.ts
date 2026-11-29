export type UnitStatus = 'paid' | 'overdue' | 'vacant';
export type RentCycleStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type LeaseStatus = 'active' | 'expired' | 'terminated';
export type PaymentType = 'cash' | 'online';
export type ExpenseCategory = 'Maintenance' | 'Electricity' | 'Repairs' | 'Operations';
export type ActivityTone = 'lime' | 'pink' | 'lavender';
export type ActivityEntityType =
  | 'rent_cycle'
  | 'expense'
  | 'lease'
  | 'tenant'
  | 'utility_split'
  | 'system';

export type NavigationTab = 'home' | 'properties' | 'finance' | 'tenants' | 'profile';
export type FinanceSubTab = 'ledger' | 'expenses' | 'splitter' | 'reports';
export type RentFilter = 'all' | 'overdue' | 'paid';
export type ChartRange = '6m' | '3m';

export interface Property {
  id: string;
  name: string;
  address: string;
  floorPlanConfigJson?: string | null;
  createdAt: string;
}

export interface Unit {
  id: string;
  propertyId: string;
  label: string;
  unitType: string;
  monthlyRent: number;
  svgX: number;
  svgY: number;
  svgW: number;
  svgH: number;
}

export interface Tenant {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  propertyAddress: string | null;
  monthlyRent: number;
  moveInDate: string | null;
  kycVerified: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface Lease {
  id: string;
  unitId: string;
  tenantId: string;
  monthlyRent: number;
  securityDeposit: number;
  startDate: string;
  endDate: string;
  status: LeaseStatus;
}

export interface AdditionalExpenseItem {
  id: string;
  rentCycleId?: string;
  description: string;
  amount: number;
  expenseDate: string;
  createdAt?: string;
}

export interface BillPaymentItem {
  id: string;
  rentCycleId?: string;
  amount: number;
  paymentDate: string;
  paymentType: PaymentType;
  note?: string | null;
  createdAt?: string;
}

export interface RentCycle {
  id?: string;
  leaseId: string | null;
  tenantId: string;
  month: number;
  year: number;
  baseRent: number;
  utilitySplitAmount: number;
  electricityEnabled: boolean;
  electricityInitialReading: number;
  electricityFinalReading: number;
  electricityMultiplier: number;
  electricityReadingDate: string | null;
  electricityAmount: number;
  motorEnabled: boolean;
  motorInitialReading: number;
  motorFinalReading: number;
  motorMultiplier: number;
  motorNumberOfPeople: number;
  motorReadingDate: string | null;
  motorAmount: number;
  waterEnabled: boolean;
  waterAmount: number;
  maintenanceEnabled: boolean;
  maintenanceAmount: number;
  totalDue: number;
  amountPaid: number;
  pendingAmount: number;
  status: RentCycleStatus;
  updatedAt?: string;
  additionalExpenses: AdditionalExpenseItem[];
  payments: BillPaymentItem[];
}

export interface PortfolioExpense {
  id: string;
  propertyId: string | null;
  propertyName?: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  entityType: ActivityEntityType;
  entityId: string;
  message: string;
  tone: ActivityTone;
  createdAt: string;
}

export interface AppSettings {
  ownerName: string;
  ownerInitials: string;
  upiVpa: string;
  upiPayeeName: string;
  autoReminders: boolean;
  expiryAlerts: boolean;
  cloudBackup: boolean;
  mpinEnabled: boolean;
  biometricEnabled: boolean;
  defaultElectricityRate: number;
  defaultMotorRate: number;
  defaultMotorPeople: number;
}

export interface UtilitySplitAllocation {
  unitId: string;
  unitLabel?: string;
  weight: number;
  sharePct: number;
  amount: number;
}

export interface UnitSnapshot extends Unit {
  status: UnitStatus;
  tenantId: string | null;
  tenantName: string | null;
  leaseId: string | null;
  collectedAmount: number;
  pendingAmount: number;
}

export interface PropertySnapshot extends Property {
  totalUnits: number;
  occupiedUnits: number;
  units: UnitSnapshot[];
}

export interface TenantDirectoryEntry {
  tenant: Tenant;
  lease: Lease | null;
  unitId: string | null;
  unitLabel: string | null;
  propertyId: string | null;
  propertyName: string | null;
  status: 'paid' | 'overdue';
  collectedAmount: number;
  pendingAmount: number;
  daysLeft: number;
}

export interface PortfolioSnapshot {
  month: number;
  year: number;
  periodLabel: string;
  properties: PropertySnapshot[];
  tenants: TenantDirectoryEntry[];
  expenses: PortfolioExpense[];
  activityLogs: ActivityLogItem[];
  settings: AppSettings;
}

export interface PortfolioKpis {
  collectedRent: number;
  totalPotentialRent: number;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  overdueCount: number;
  occupancyPct: number;
  totalExpenses: number;
  netOperatingIncome: number;
  operatingMarginPct: number;
}

export type ModalType =
  | 'notifications'
  | 'record_rent'
  | 'add_expense'
  | 'unit_detail'
  | 'monthly_billing'
  | 'tenant_detail'
  | 'tenant_form';

export interface ModalPayloadMap {
  notifications: undefined;
  record_rent: { unitId?: string } | undefined;
  add_expense: { propertyId?: string } | undefined;
  unit_detail: { propertyId: string; unitId: string };
  monthly_billing: {
    tenantId: string;
    unitId?: string;
    month?: number;
    year?: number;
  };
  tenant_detail: { tenantId: string };
  tenant_form: { tenantId?: string; unitId?: string } | undefined;
}

export type ModalPayload =
  | { type: 'notifications'; payload?: undefined }
  | { type: 'record_rent'; payload?: ModalPayloadMap['record_rent'] }
  | { type: 'add_expense'; payload?: ModalPayloadMap['add_expense'] }
  | { type: 'unit_detail'; payload: ModalPayloadMap['unit_detail'] }
  | { type: 'monthly_billing'; payload: ModalPayloadMap['monthly_billing'] }
  | { type: 'tenant_detail'; payload: ModalPayloadMap['tenant_detail'] }
  | { type: 'tenant_form'; payload?: ModalPayloadMap['tenant_form'] };
