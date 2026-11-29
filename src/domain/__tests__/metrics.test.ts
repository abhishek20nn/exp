import type { PortfolioSnapshot, UnitSnapshot } from '../../types/domain';
import { formatCompactINR } from '../currency';
import {
  computeDynamicTenantBadge,
  computeLeaseDaysLeft,
  computePortfolioKpis,
} from '../metrics';

function makeUnit(
  id: string,
  propertyId: string,
  label: string,
  unitType: string,
  monthlyRent: number,
  status: UnitSnapshot['status'],
): UnitSnapshot {
  return {
    id,
    propertyId,
    label,
    unitType,
    monthlyRent,
    svgX: 0,
    svgY: 0,
    svgW: 125,
    svgH: 86,
    status,
    tenantId: status === 'vacant' ? null : `t-${id}`,
    tenantName: status === 'vacant' ? null : `Tenant ${id}`,
    leaseId: status === 'vacant' ? null : `l-${id}`,
    collectedAmount: status === 'paid' ? monthlyRent : 0,
    pendingAmount: status === 'overdue' ? monthlyRent : 0,
  };
}

function makeSeedBaselineSnapshot(): PortfolioSnapshot {
  return {
    month: 11,
    year: 2026,
    periodLabel: 'Nov 2026',
    properties: [
      {
        id: 'prop-1',
        name: 'PrimeNest Duplex',
        address: 'Indiranagar, Bengaluru',
        createdAt: '2026-01-01',
        totalUnits: 4,
        occupiedUnits: 3,
        units: [
          makeUnit('U-101', 'prop-1', '101', '2 BHK', 28000, 'paid'),
          makeUnit('U-102', 'prop-1', '102', '2 BHK', 26500, 'overdue'),
          makeUnit('U-201', 'prop-1', '201', '3 BHK', 36000, 'paid'),
          makeUnit('U-202', 'prop-1', '202', '1 BHK', 19500, 'vacant'),
        ],
      },
      {
        id: 'prop-2',
        name: 'Aurora Residences',
        address: 'C-Scheme, Jaipur',
        createdAt: '2026-01-01',
        totalUnits: 4,
        occupiedUnits: 4,
        units: [
          makeUnit('A-01', 'prop-2', 'A1', '2 BHK', 24000, 'paid'),
          makeUnit('A-02', 'prop-2', 'A2', '2 BHK', 24000, 'paid'),
          makeUnit('A-03', 'prop-2', 'A3', 'Studio', 16000, 'overdue'),
          makeUnit('A-04', 'prop-2', 'A4', 'Penthouse', 42000, 'paid'),
        ],
      },
      {
        id: 'prop-3',
        name: 'Skyline Suites',
        address: 'Bandra West, Mumbai',
        createdAt: '2026-01-01',
        totalUnits: 4,
        occupiedUnits: 4,
        units: [
          makeUnit('S-11', 'prop-3', 'S11', '1 BHK', 34000, 'paid'),
          makeUnit('S-12', 'prop-3', 'S12', '1 BHK', 34000, 'paid'),
          makeUnit('S-21', 'prop-3', 'S21', '2 BHK', 48000, 'overdue'),
          makeUnit('S-22', 'prop-3', 'S22', '2 BHK', 48000, 'paid'),
        ],
      },
    ],
    tenants: [],
    expenses: [
      {
        id: 'e-1',
        propertyId: 'prop-3',
        title: 'Elevator Annual Servicing',
        category: 'Maintenance',
        amount: 12500,
        expenseDate: '2026-11-24',
        createdAt: '2026-11-24',
      },
      {
        id: 'e-2',
        propertyId: 'prop-1',
        title: 'Common Area Electricity',
        category: 'Electricity',
        amount: 4200,
        expenseDate: '2026-11-21',
        createdAt: '2026-11-21',
      },
      {
        id: 'e-3',
        propertyId: 'prop-2',
        title: 'Plumbing & Sump Pump Repair',
        category: 'Repairs',
        amount: 3150,
        expenseDate: '2026-11-17',
        createdAt: '2026-11-17',
      },
      {
        id: 'e-4',
        propertyId: 'prop-1',
        title: 'Security & Gate CCTV',
        category: 'Operations',
        amount: 5800,
        expenseDate: '2026-11-10',
        createdAt: '2026-11-10',
      },
    ],
    activityLogs: [],
    settings: {
      ownerName: 'Arjun Khurana',
      ownerInitials: 'AK',
      upiVpa: 'arjun@oksbi',
      upiPayeeName: 'Arjun Khurana',
      autoReminders: true,
      expiryAlerts: true,
      cloudBackup: false,
      mpinEnabled: false,
      biometricEnabled: false,
      defaultElectricityRate: 9,
      defaultMotorRate: 9,
      defaultMotorPeople: 2,
    },
  };
}

describe('portfolio metrics engine', () => {
  it('computes prototype seed baseline KPIs accurately', () => {
    const kpis = computePortfolioKpis(makeSeedBaselineSnapshot());

    expect(kpis.collectedRent).toBe(270000);
    expect(kpis.totalPotentialRent).toBe(380000);
    expect(kpis.totalUnits).toBe(12);
    expect(kpis.occupiedUnits).toBe(11);
    expect(kpis.vacantUnits).toBe(1);
    expect(kpis.overdueCount).toBe(3);
    expect(kpis.occupancyPct).toBe(92);
    expect(kpis.totalExpenses).toBe(25650);
    expect(kpis.netOperatingIncome).toBe(244350);
    expect(kpis.operatingMarginPct).toBe(91);
  });

  it('updates KPIs cleanly when S-21 and U-102 are marked paid', () => {
    const snapshot = makeSeedBaselineSnapshot();
    const u102 = snapshot.properties[0].units[1];
    u102.status = 'paid';
    u102.collectedAmount = u102.monthlyRent;
    u102.pendingAmount = 0;

    const s21 = snapshot.properties[2].units[2];
    s21.status = 'paid';
    s21.collectedAmount = s21.monthlyRent;
    s21.pendingAmount = 0;

    const kpis = computePortfolioKpis(snapshot);
    expect(kpis.collectedRent).toBe(344500);
    expect(formatCompactINR(kpis.collectedRent)).toBe('₹3.45L');
    expect(kpis.overdueCount).toBe(1);
  });

  it('guards against zero units and zero revenue without NaN or Infinity', () => {
    const emptySnapshot = makeSeedBaselineSnapshot();
    emptySnapshot.properties = [];
    emptySnapshot.expenses = [];

    const kpis = computePortfolioKpis(emptySnapshot);
    expect(kpis.totalUnits).toBe(0);
    expect(kpis.occupancyPct).toBe(0);
    expect(kpis.operatingMarginPct).toBe(0);
    expect(kpis.netOperatingIncome).toBe(0);
  });

  it('computes lease days left safely across valid, past, and malformed dates', () => {
    const now = new Date(2026, 10, 28, 18, 30, 0); // 2026-11-28 local
    expect(computeLeaseDaysLeft('2026-12-09', now)).toBe(11);
    expect(computeLeaseDaysLeft('2026-12-09T23:30:00-05:00', now)).toBe(11);
    expect(computeLeaseDaysLeft('2024-02-29T23:30:00-05:00', new Date(2024, 1, 20))).toBe(9);
    expect(computeLeaseDaysLeft('2026-11-28', now)).toBe(0);
    expect(computeLeaseDaysLeft('2026-11-01', now)).toBe(0);
    expect(computeLeaseDaysLeft('not-a-date', now)).toBe(0);
    expect(computeLeaseDaysLeft('2026-02-30', now)).toBe(0);
    expect(computeLeaseDaysLeft('2024-02-29garbage', new Date(2024, 1, 20))).toBe(0);
    expect(computeLeaseDaysLeft('2026-12-09', new Date('invalid'))).toBe(0);
  });

  it('computes dynamic tenant badge including Due Today', () => {
    const nov10 = new Date(2026, 10, 10);
    expect(computeDynamicTenantBadge(0, '2026-01-10', nov10)).toBe('Paid');
    expect(computeDynamicTenantBadge(5000, '2026-01-10', nov10)).toBe('Due Today');
    expect(computeDynamicTenantBadge(5000, '2026-01-05', nov10)).toBe('Overdue');
    expect(computeDynamicTenantBadge(5000, '2026-01-15', nov10)).toBe('Pending');
    expect(computeDynamicTenantBadge(5000, null, new Date(2026, 10, 5))).toBe('Due Today');
  });
});
