import type { PortfolioSnapshot, RentCycle } from '../types/domain';
import { formatINR, formatIndianNumber } from './currency';
import { computePortfolioKpis } from './metrics';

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

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getDaysInMonth(month: number, year: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

function formatReadingDate(dateIso: string | null): string | null {
  if (!dateIso) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(dateIso.trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth(month, year)) {
    return null;
  }
  return `${pad2(day)}-${SHORT_MONTHS[month - 1]}-${year}`;
}

function floorNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

export function generateBillSummary(
  bill: RentCycle,
  tenantName: string,
  unitLabel: string,
): string {
  const safeMonth =
    Number.isFinite(bill.month) && bill.month >= 1 && bill.month <= 12
      ? Math.floor(bill.month)
      : 1;
  const safeYear = Number.isFinite(bill.year) ? Math.floor(bill.year) : 2026;
  const lastDay = getDaysInMonth(safeMonth, safeYear);
  const shortMonth = SHORT_MONTHS[safeMonth - 1];

  const lines: string[] = [`BILL upto ${pad2(lastDay)}-${shortMonth}-${safeYear}`];

  const cleanTenant = tenantName.trim();
  const cleanUnit = unitLabel.trim();
  if (cleanTenant && cleanUnit) {
    lines.push(`${cleanTenant} (${cleanUnit})`);
  } else if (cleanTenant) {
    lines.push(cleanTenant);
  } else if (cleanUnit) {
    lines.push(cleanUnit);
  }

  lines.push(`+ Rs ${formatIndianNumber(floorNonNegative(bill.baseRent))} (rent)`);

  if (bill.utilitySplitAmount > 0) {
    lines.push(
      `+ Rs ${formatIndianNumber(floorNonNegative(bill.utilitySplitAmount))} (Utility Split)`,
    );
  }

  if (bill.electricityEnabled && bill.electricityAmount > 0) {
    lines.push(`+ Rs ${formatIndianNumber(floorNonNegative(bill.electricityAmount))}`);
    lines.push(
      `(Electricity {${formatIndianNumber(bill.electricityFinalReading)}-${formatIndianNumber(bill.electricityInitialReading)}}*${bill.electricityMultiplier})`,
    );
    const elecDate = formatReadingDate(bill.electricityReadingDate);
    if (elecDate) {
      lines.push(`(Reading on ${elecDate})`);
    }
  }

  if (bill.motorEnabled && bill.motorAmount > 0) {
    lines.push(`+ Rs ${formatIndianNumber(floorNonNegative(bill.motorAmount))}`);
    lines.push(
      `(Motor {${formatIndianNumber(bill.motorFinalReading)}-${formatIndianNumber(bill.motorInitialReading)}}/${bill.motorNumberOfPeople}*${bill.motorMultiplier})`,
    );
    const motorDate = formatReadingDate(bill.motorReadingDate);
    if (motorDate) {
      lines.push(`(reading on ${motorDate})`);
    }
  }

  if (bill.waterEnabled && bill.waterAmount > 0) {
    lines.push(`+ Rs ${formatIndianNumber(floorNonNegative(bill.waterAmount))} (Water)`);
  }

  if (bill.maintenanceEnabled && bill.maintenanceAmount > 0) {
    lines.push(
      `+ Rs ${formatIndianNumber(floorNonNegative(bill.maintenanceAmount))} (Maintenance)`,
    );
  }

  for (const exp of bill.additionalExpenses) {
    lines.push(
      `+ Rs ${formatIndianNumber(floorNonNegative(exp.amount))} (${exp.description})`,
    );
  }

  lines.push(`Total Rs ${formatIndianNumber(floorNonNegative(bill.totalDue))} pending`);

  if (bill.amountPaid > 0) {
    lines.push(
      `- RS ${formatIndianNumber(floorNonNegative(bill.amountPaid))} already given`,
    );
  }

  lines.push(
    `Pending ;- Rs ${formatIndianNumber(floorNonNegative(bill.pendingAmount))}`,
  );

  return lines.join('\n');
}

export function generatePnlSummary(
  snapshot: PortfolioSnapshot,
  periodLabel: string,
): string {
  const kpis = computePortfolioKpis(snapshot);
  const label = periodLabel.trim() || snapshot.periodLabel;

  const lines: string[] = [
    `RENTLY. P&L Statement (${label})`,
    `Gross Collected: ${formatINR(kpis.collectedRent)}`,
    `Total Expenses: ${formatINR(kpis.totalExpenses)}`,
    `Net Operating Income: ${formatINR(kpis.netOperatingIncome)}`,
    `Operating Margin: ${kpis.operatingMarginPct}%`,
    `Occupancy: ${kpis.occupiedUnits}/${kpis.totalUnits} (${kpis.occupancyPct}%)`,
  ];

  if (snapshot.expenses.length > 0) {
    lines.push('');
    lines.push('Expense Breakdown:');
    for (const exp of snapshot.expenses) {
      lines.push(`- ${exp.title} [${exp.category}]: ${formatINR(exp.amount)}`);
    }
  }

  return lines.join('\n');
}

export interface UpiPaymentUriInput {
  pa: string;
  pn: string;
  am: number;
  tn: string;
}

export function buildUpiPaymentUri({
  pa,
  pn,
  am,
  tn,
}: UpiPaymentUriInput): string {
  const cleanVpa = pa.trim();
  if (!cleanVpa || !UPI_VPA_REGEX.test(cleanVpa)) {
    throw new Error('Invalid UPI VPA address');
  }

  if (
    !Number.isFinite(am) ||
    am <= 0 ||
    Math.round(am * 100) < 1 ||
    am >= 1e21
  ) {
    throw new Error('UPI payment amount must be a finite decimal >= 0.01');
  }

  const cleanPayee = pn.trim() || 'Landlord';
  const cleanNote = tn.trim() || 'Rent Payment';
  const amountStr = am.toFixed(2);
  if (Number.parseFloat(amountStr) < 0.01 || /[eE]/.test(amountStr)) {
    throw new Error('UPI payment amount must be a finite decimal >= 0.01');
  }

  return `upi://pay?pa=${encodeURIComponent(cleanVpa)}&pn=${encodeURIComponent(cleanPayee)}&am=${encodeURIComponent(amountStr)}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;
}
