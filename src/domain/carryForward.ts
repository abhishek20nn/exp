import type {
  AdditionalExpenseItem,
  BillPaymentItem,
  RentCycleStatus,
} from '../types/domain';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

let tempIdCounter = 0;

export function createTempId(prefix = 'temp'): string {
  tempIdCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${tempIdCounter}-${rand}`;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function sanitizeNonNegative(value: number): { value: number; invalid: boolean } {
  if (!Number.isFinite(value) || value < 0) {
    return { value: 0, invalid: true };
  }
  return { value, invalid: false };
}

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ElectricityCalculationResult {
  units: number;
  amount: number;
  clamped: boolean;
}

export function calculateElectricityAmount(
  enabled: boolean,
  initial: number,
  final: number,
  multiplier: number,
): ElectricityCalculationResult {
  if (!enabled) {
    return { units: 0, amount: 0, clamped: false };
  }

  const safeInit = sanitizeNonNegative(initial);
  const safeFinal = sanitizeNonNegative(final);
  const safeMult = sanitizeNonNegative(multiplier);

  const rawDelta = safeFinal.value - safeInit.value;
  const units = Math.max(0, rawDelta);
  const clamped =
    rawDelta < 0 || safeInit.invalid || safeFinal.invalid || safeMult.invalid;
  const amount = roundCurrency(units * safeMult.value);

  return { units, amount, clamped };
}

export interface MotorCalculationResult {
  units: number;
  people: number;
  amount: number;
  clamped: boolean;
}

export function calculateMotorAmount(
  enabled: boolean,
  initial: number,
  final: number,
  people: number,
  multiplier: number,
): MotorCalculationResult {
  const peopleClamped = !Number.isFinite(people) || people < 1;
  const safePeople = peopleClamped ? 1 : Math.floor(people);

  if (!enabled) {
    return { units: 0, people: safePeople, amount: 0, clamped: peopleClamped };
  }

  const safeInit = sanitizeNonNegative(initial);
  const safeFinal = sanitizeNonNegative(final);
  const safeMult = sanitizeNonNegative(multiplier);

  const rawDelta = safeFinal.value - safeInit.value;
  const units = Math.max(0, rawDelta);
  const clamped =
    rawDelta < 0 ||
    peopleClamped ||
    safeInit.invalid ||
    safeFinal.invalid ||
    safeMult.invalid;
  const amount = roundCurrency((units / safePeople) * safeMult.value);

  return { units, people: safePeople, amount, clamped };
}

export interface BillCalculationInput {
  baseRent: number;
  utilitySplitAmount?: number;
  electricityEnabled: boolean;
  electricityInitialReading: number;
  electricityFinalReading: number;
  electricityMultiplier: number;
  motorEnabled: boolean;
  motorInitialReading: number;
  motorFinalReading: number;
  motorMultiplier: number;
  motorNumberOfPeople: number;
  waterEnabled: boolean;
  waterAmount: number;
  maintenanceEnabled: boolean;
  maintenanceAmount: number;
  additionalExpenses: AdditionalExpenseItem[];
  payments: BillPaymentItem[];
  isOverdue?: boolean;
}

export interface BillCalculationTotals {
  electricityUnits: number;
  electricityAmount: number;
  electricityClamped: boolean;
  motorUnits: number;
  motorPeople: number;
  motorAmount: number;
  motorClamped: boolean;
  waterAmount: number;
  maintenanceAmount: number;
  additionalTotal: number;
  totalPayments: number;
  totalDue: number;
  pendingAmount: number;
  status: RentCycleStatus;
}

export function calculateBillTotals(
  input: BillCalculationInput,
): BillCalculationTotals {
  const safeBaseRent = sanitizeNonNegative(input.baseRent).value;
  const safeUtilitySplit = sanitizeNonNegative(input.utilitySplitAmount ?? 0).value;

  const electricity = calculateElectricityAmount(
    input.electricityEnabled,
    input.electricityInitialReading,
    input.electricityFinalReading,
    input.electricityMultiplier,
  );
  const motor = calculateMotorAmount(
    input.motorEnabled,
    input.motorInitialReading,
    input.motorFinalReading,
    input.motorNumberOfPeople,
    input.motorMultiplier,
  );

  const waterAmount = input.waterEnabled
    ? sanitizeNonNegative(input.waterAmount).value
    : 0;
  const maintenanceAmount = input.maintenanceEnabled
    ? sanitizeNonNegative(input.maintenanceAmount).value
    : 0;

  const additionalTotal = roundCurrency(
    input.additionalExpenses.reduce(
      (sum, item) => sum + sanitizeNonNegative(item.amount).value,
      0,
    ),
  );
  const totalPayments = roundCurrency(
    input.payments.reduce(
      (sum, item) => sum + sanitizeNonNegative(item.amount).value,
      0,
    ),
  );

  const totalDue = roundCurrency(
    safeBaseRent +
      safeUtilitySplit +
      electricity.amount +
      motor.amount +
      waterAmount +
      maintenanceAmount +
      additionalTotal,
  );
  const pendingAmount = roundCurrency(totalDue - totalPayments);

  let status: RentCycleStatus;
  if (pendingAmount <= 0) {
    status = 'paid';
  } else if (totalPayments > 0) {
    status = 'partial';
  } else if (input.isOverdue) {
    status = 'overdue';
  } else {
    status = 'pending';
  }

  return {
    electricityUnits: electricity.units,
    electricityAmount: electricity.amount,
    electricityClamped: electricity.clamped,
    motorUnits: motor.units,
    motorPeople: motor.people,
    motorAmount: motor.amount,
    motorClamped: motor.clamped,
    waterAmount,
    maintenanceAmount,
    additionalTotal,
    totalPayments,
    totalDue,
    pendingAmount,
    status,
  };
}

export function getPreviousPeriod(
  month: number,
  year: number,
): { month: number; year: number; monthName: string } {
  const normalizedMonth = Number.isFinite(month) ? Math.floor(month) : 1;
  const normalizedYear = Number.isFinite(year) ? Math.floor(year) : 1970;

  if (normalizedMonth <= 1) {
    return {
      month: 12,
      year: normalizedYear - 1,
      monthName: MONTH_NAMES[11],
    };
  }

  const clampedMonth = Math.min(12, normalizedMonth);
  return {
    month: clampedMonth - 1,
    year: normalizedYear,
    monthName: MONTH_NAMES[clampedMonth - 2],
  };
}

export function applyCarryForward(
  expenses: AdditionalExpenseItem[],
  prevPendingAmount: number,
  prevMonthName: string,
  todayIso?: string,
): AdditionalExpenseItem[] {
  const trimmedMonth = prevMonthName.trim();
  if (!Number.isFinite(prevPendingAmount) || prevPendingAmount <= 0 || !trimmedMonth) {
    return [...expenses];
  }

  const targetDescription = `${trimmedMonth} Left`;
  const targetLower = targetDescription.toLowerCase();
  const prevMonthLower = trimmedMonth.toLowerCase();
  const shortMonthLower = prevMonthLower.slice(0, 3);
  const escapeRegExp = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fullMonthRegex = new RegExp(`\\b${escapeRegExp(prevMonthLower)}\\b`);
  const shortMonthRegex =
    shortMonthLower.length === 3
      ? new RegExp(`\\b${escapeRegExp(shortMonthLower)}\\b`)
      : null;

  const alreadyExists = expenses.some((exp) => {
    const descLower = exp.description.toLowerCase().trim();
    // Match A: exact lowercase trimmed "<PrevMonth> Left"
    if (descLower === targetLower) {
      return true;
    }
    // Match B: near-equal amount and mentions previous month + "left"
    const mentionsMonth =
      fullMonthRegex.test(descLower) ||
      (shortMonthRegex !== null && shortMonthRegex.test(descLower));
    return (
      Math.abs(exp.amount - prevPendingAmount) < 1 &&
      mentionsMonth &&
      descLower.includes('left')
    );
  });

  if (alreadyExists) {
    return [...expenses];
  }

  return [
    ...expenses,
    {
      id: createTempId('temp-carry'),
      description: targetDescription,
      amount: roundCurrency(prevPendingAmount),
      expenseDate: todayIso ?? formatLocalIsoDate(new Date()),
    },
  ];
}
