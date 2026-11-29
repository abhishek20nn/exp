import type { PortfolioKpis, PortfolioSnapshot } from '../types/domain';

function parseCalendarDateUtc(dateIso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(dateIso.trim());
  if (!match) {
    return null;
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const verify = new Date(utcMs);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }

  return utcMs;
}

export function computePortfolioKpis(snapshot: PortfolioSnapshot): PortfolioKpis {
  const allUnits = snapshot.properties.flatMap((property) => property.units);
  const totalUnits = allUnits.length;
  const occupiedUnits = allUnits.filter((unit) => unit.status !== 'vacant').length;
  const vacantUnits = totalUnits - occupiedUnits;
  const overdueCount = allUnits.filter((unit) => unit.status === 'overdue').length;

  const totalPotentialRent = allUnits.reduce((sum, unit) => {
    const rent = Number.isFinite(unit.monthlyRent) ? Math.max(0, unit.monthlyRent) : 0;
    return sum + rent;
  }, 0);

  const unitCollectedRent = allUnits.reduce((sum, unit) => {
    if (Number.isFinite(unit.collectedAmount)) {
      return sum + Math.max(0, unit.collectedAmount);
    }
    if (unit.status === 'paid' && Number.isFinite(unit.monthlyRent)) {
      return sum + Math.max(0, unit.monthlyRent);
    }
    return sum;
  }, 0);

  const unassignedCollectedRent = (snapshot.tenants ?? []).reduce((sum, entry) => {
    if (entry.unitId !== null) {
      return sum;
    }
    return sum + (Number.isFinite(entry.collectedAmount) ? Math.max(0, entry.collectedAmount) : 0);
  }, 0);

  const collectedRent = unitCollectedRent + unassignedCollectedRent;

  const occupancyPct =
    totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;

  const totalExpenses = snapshot.expenses.reduce((sum, exp) => {
    const amount = Number.isFinite(exp.amount) ? Math.max(0, exp.amount) : 0;
    return sum + amount;
  }, 0);

  const netOperatingIncome = collectedRent - totalExpenses;
  const operatingMarginPct =
    collectedRent > 0 ? Math.round((netOperatingIncome / collectedRent) * 100) : 0;

  return {
    collectedRent,
    totalPotentialRent,
    totalUnits,
    occupiedUnits,
    vacantUnits,
    overdueCount,
    occupancyPct,
    totalExpenses,
    netOperatingIncome,
    operatingMarginPct,
  };
}

export function computeLeaseDaysLeft(
  endDateIso: string,
  now: Date = new Date(),
): number {
  if (!Number.isFinite(now.getTime())) {
    return 0;
  }
  const endUtc = parseCalendarDateUtc(endDateIso);
  if (endUtc === null) {
    return 0;
  }

  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((endUtc - nowUtc) / 86_400_000);
  return Math.max(0, diffDays);
}

export function computeDynamicTenantBadge(
  pendingAmount: number,
  moveInDate?: string | null,
  now: Date = new Date(),
): 'Paid' | 'Pending' | 'Due Today' | 'Overdue' {
  if (!Number.isFinite(pendingAmount) || pendingAmount <= 0) {
    return 'Paid';
  }

  let billingDay = 5;
  if (moveInDate) {
    const match = /^\d{4}-\d{2}-(\d{2})/.exec(moveInDate.trim());
    if (match) {
      const parsedDay = Number.parseInt(match[1], 10);
      if (parsedDay >= 1 && parsedDay <= 31) {
        billingDay = parsedDay;
      }
    }
  }

  const daysInCurrentMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
  ).getDate();
  const effectiveDueDay = Math.min(billingDay, daysInCurrentMonth);
  const currentDay = now.getDate();

  if (currentDay === effectiveDueDay) {
    return 'Due Today';
  }
  if (currentDay > effectiveDueDay) {
    return 'Overdue';
  }
  return 'Pending';
}
