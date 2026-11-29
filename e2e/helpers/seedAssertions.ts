import fs from 'node:fs';
import path from 'node:path';

export interface SeedPropertySpec {
  id: string;
  name: string;
  location: string;
  occupied: number;
  totalUnits: number;
}

export interface SeedUnitSpec {
  id: string;
  propertyId: string;
  label: string;
  unitType: string;
  rent: number;
  status: 'paid' | 'overdue' | 'vacant';
  tenantId: string | null;
  svg: { x: number; y: number; w: number; h: number };
}

export interface SeedTenantSpec {
  id: string;
  name: string;
  initials: string;
  unitId: string;
  propertyName: string;
  phone: string;
  rent: number;
  deposit: number;
  status: 'paid' | 'overdue';
  leaseEnd: string;
  kyc: boolean;
  daysLeft: number;
}

export const SEED_PROPERTIES: SeedPropertySpec[] = [
  {
    id: 'prop-1',
    name: 'PrimeNest Duplex',
    location: 'Indiranagar, Bengaluru',
    occupied: 3,
    totalUnits: 4,
  },
  {
    id: 'prop-2',
    name: 'Aurora Residences',
    location: 'C-Scheme, Jaipur',
    occupied: 4,
    totalUnits: 4,
  },
  {
    id: 'prop-3',
    name: 'Skyline Suites',
    location: 'Bandra West, Mumbai',
    occupied: 4,
    totalUnits: 4,
  },
];

export const SEED_UNITS: SeedUnitSpec[] = [
  { id: 'U-101', propertyId: 'prop-1', label: '101', unitType: '2 BHK', rent: 28000, status: 'paid', tenantId: 't-1', svg: { x: 16, y: 18, w: 125, h: 86 } },
  { id: 'U-102', propertyId: 'prop-1', label: '102', unitType: '2 BHK', rent: 26500, status: 'overdue', tenantId: 't-2', svg: { x: 155, y: 18, w: 125, h: 86 } },
  { id: 'U-201', propertyId: 'prop-1', label: '201', unitType: '3 BHK', rent: 36000, status: 'paid', tenantId: 't-3', svg: { x: 16, y: 120, w: 125, h: 92 } },
  { id: 'U-202', propertyId: 'prop-1', label: '202', unitType: '1 BHK', rent: 19500, status: 'vacant', tenantId: null, svg: { x: 155, y: 120, w: 125, h: 92 } },
  { id: 'A-01', propertyId: 'prop-2', label: 'A1', unitType: '2 BHK', rent: 24000, status: 'paid', tenantId: 't-4', svg: { x: 16, y: 18, w: 125, h: 86 } },
  { id: 'A-02', propertyId: 'prop-2', label: 'A2', unitType: '2 BHK', rent: 24000, status: 'paid', tenantId: 't-5', svg: { x: 155, y: 18, w: 125, h: 86 } },
  { id: 'A-03', propertyId: 'prop-2', label: 'A3', unitType: 'Studio', rent: 16000, status: 'overdue', tenantId: 't-6', svg: { x: 16, y: 120, w: 125, h: 92 } },
  { id: 'A-04', propertyId: 'prop-2', label: 'A4', unitType: 'Penthouse', rent: 42000, status: 'paid', tenantId: 't-7', svg: { x: 155, y: 120, w: 125, h: 92 } },
  { id: 'S-11', propertyId: 'prop-3', label: 'S11', unitType: '1 BHK', rent: 34000, status: 'paid', tenantId: 't-8', svg: { x: 16, y: 18, w: 125, h: 86 } },
  { id: 'S-12', propertyId: 'prop-3', label: 'S12', unitType: '1 BHK', rent: 34000, status: 'paid', tenantId: 't-9', svg: { x: 155, y: 18, w: 125, h: 86 } },
  { id: 'S-21', propertyId: 'prop-3', label: 'S21', unitType: '2 BHK', rent: 48000, status: 'overdue', tenantId: 't-10', svg: { x: 16, y: 120, w: 125, h: 92 } },
  { id: 'S-22', propertyId: 'prop-3', label: 'S22', unitType: '2 BHK', rent: 48000, status: 'paid', tenantId: 't-11', svg: { x: 155, y: 120, w: 125, h: 92 } },
];

export const SEED_TENANTS: SeedTenantSpec[] = [
  { id: 't-1', name: 'Aarav Mehta', initials: 'AM', unitId: 'U-101', propertyName: 'PrimeNest Duplex', phone: '+91 98201 44120', rent: 28000, deposit: 84000, status: 'paid', leaseEnd: '14 Aug 2027', kyc: true, daysLeft: 259 },
  { id: 't-2', name: 'Riya Kapoor', initials: 'RK', unitId: 'U-102', propertyName: 'PrimeNest Duplex', phone: '+91 98112 78234', rent: 26500, deposit: 79500, status: 'overdue', leaseEnd: '20 Dec 2026', kyc: true, daysLeft: 22 },
  { id: 't-3', name: 'Kabir Nair', initials: 'KN', unitId: 'U-201', propertyName: 'PrimeNest Duplex', phone: '+91 99004 55109', rent: 36000, deposit: 108000, status: 'paid', leaseEnd: '01 May 2027', kyc: true, daysLeft: 154 },
  { id: 't-4', name: 'Sneha Joshi', initials: 'SJ', unitId: 'A-01', propertyName: 'Aurora Residences', phone: '+91 97845 12390', rent: 24000, deposit: 48000, status: 'paid', leaseEnd: '30 Mar 2027', kyc: true, daysLeft: 122 },
  { id: 't-5', name: 'Vikram Rathore', initials: 'VR', unitId: 'A-02', propertyName: 'Aurora Residences', phone: '+91 94140 88211', rent: 24000, deposit: 48000, status: 'paid', leaseEnd: '15 Jun 2027', kyc: true, daysLeft: 199 },
  { id: 't-6', name: 'Neha Verma', initials: 'NV', unitId: 'A-03', propertyName: 'Aurora Residences', phone: '+91 98290 61204', rent: 16000, deposit: 32000, status: 'overdue', leaseEnd: '10 Jan 2027', kyc: false, daysLeft: 43 },
  { id: 't-7', name: 'Devansh Sharma', initials: 'DS', unitId: 'A-04', propertyName: 'Aurora Residences', phone: '+91 99281 30495', rent: 42000, deposit: 84000, status: 'paid', leaseEnd: '05 Nov 2027', kyc: true, daysLeft: 342 },
  { id: 't-8', name: 'Ananya Iyer', initials: 'AI', unitId: 'S-11', propertyName: 'Skyline Suites', phone: '+91 98192 77310', rent: 34000, deposit: 102000, status: 'paid', leaseEnd: '28 Feb 2027', kyc: true, daysLeft: 92 },
  { id: 't-9', name: 'Rohan Deshmukh', initials: 'RD', unitId: 'S-12', propertyName: 'Skyline Suites', phone: '+91 98208 11945', rent: 34000, deposit: 102000, status: 'paid', leaseEnd: '18 Jul 2027', kyc: true, daysLeft: 232 },
  { id: 't-10', name: 'Meera Kulkarni', initials: 'MK', unitId: 'S-21', propertyName: 'Skyline Suites', phone: '+91 98331 64022', rent: 48000, deposit: 144000, status: 'overdue', leaseEnd: '09 Dec 2026', kyc: true, daysLeft: 11 },
  { id: 't-11', name: 'Siddharth Rao', initials: 'SR', unitId: 'S-22', propertyName: 'Skyline Suites', phone: '+91 97690 45128', rent: 48000, deposit: 144000, status: 'paid', leaseEnd: '22 Sep 2027', kyc: true, daysLeft: 298 },
];

export const SEED_EXPENSES = [
  { id: 'e-1', title: 'Elevator Annual Servicing', category: 'Maintenance', propertyName: 'Skyline Suites', amount: 12500, dateLabel: '24 Nov' },
  { id: 'e-2', title: 'Common Area Electricity', category: 'Electricity', propertyName: 'PrimeNest Duplex', amount: 4200, dateLabel: '21 Nov' },
  { id: 'e-3', title: 'Plumbing & Sump Pump Repair', category: 'Repairs', propertyName: 'Aurora Residences', amount: 3150, dateLabel: '17 Nov' },
  { id: 'e-4', title: 'Security & Gate CCTV', category: 'Operations', propertyName: 'PrimeNest Duplex', amount: 5800, dateLabel: '10 Nov' },
] as const;

export const SEED_ACTIVITIES = [
  { id: 'act-1', message: 'Aarav Mehta paid ₹28,000 for U-101', timeLabel: '2h ago', tone: 'lime' },
  { id: 'act-2', message: 'Meera Kulkarni lease expires in 11 days', timeLabel: '5h ago', tone: 'pink' },
  { id: 'act-3', message: 'Elevator servicing logged (-₹12,500)', timeLabel: '24 Nov', tone: 'lavender' },
] as const;

export const SEED_KPIS = {
  collectedRent: 270000,
  collectedLabel: '₹2.70L',
  totalPotentialRent: 360500,
  totalUnits: 12,
  occupiedUnits: 11,
  vacantUnits: 1,
  overdueCount: 3,
  overdueLabel: '03',
  occupancyPct: 92,
  totalExpenses: 25650,
  netOperatingIncome: 244350,
  operatingMarginPct: 91,
} as const;

export const SEED_SPLITTER = {
  utilityTotal: 6400,
  weights: [
    { unitId: 'U-101', weight: 30, sharePct: 30, amount: 1920 },
    { unitId: 'U-102', weight: 25, sharePct: 25, amount: 1600 },
    { unitId: 'U-201', weight: 25, sharePct: 25, amount: 1600 },
    { unitId: 'U-202', weight: 20, sharePct: 20, amount: 1280 },
  ],
} as const;

export function assertUpiUriValid(
  uri: string,
  expected: { pa?: string; pn?: string; am?: number; tn?: string },
): URL {
  expect(uri.startsWith('upi://pay?')).toBe(true);
  const parsed = new URL(uri);
  expect(parsed.searchParams.get('cu')).toBe('INR');
  if (expected.pa !== undefined) {
    expect(parsed.searchParams.get('pa')).toBe(expected.pa);
  }
  if (expected.pn !== undefined) {
    expect(parsed.searchParams.get('pn')).toBe(expected.pn);
  }
  if (expected.am !== undefined) {
    expect(Number(parsed.searchParams.get('am'))).toBeCloseTo(expected.am, 2);
  }
  if (expected.tn !== undefined) {
    expect(parsed.searchParams.get('tn')).toBe(expected.tn);
  }
  return parsed;
}

export function assertReceiptHasRequiredLines(
  receiptText: string,
  expectedLines: Array<string | RegExp>,
): void {
  for (const matcher of expectedLines) {
    if (typeof matcher === 'string') {
      expect(receiptText).toContain(matcher);
    } else {
      expect(receiptText).toMatch(matcher);
    }
  }
}

export function scanUiFilesForRawHexColors(projectRoot: string): string[] {
  const dirsToScan = [
    path.join(projectRoot, 'src', 'screens'),
    path.join(projectRoot, 'src', 'components'),
    path.join(projectRoot, 'src', 'navigation'),
    path.join(projectRoot, 'src', 'security'),
  ];
  const filesToScan: string[] = [];
  const rootApp = path.join(projectRoot, 'App.tsx');
  if (fs.existsSync(rootApp)) {
    filesToScan.push(rootApp);
  }

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) {
      return;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') {
          continue;
        }
        walk(fullPath);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
        filesToScan.push(fullPath);
      }
    }
  };

  for (const dir of dirsToScan) {
    walk(dir);
  }

  const hexRegex = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
  const violations: string[] = [];

  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line: string, idx: number) => {
      const matches = line.match(hexRegex);
      if (matches) {
        violations.push(`${path.relative(projectRoot, filePath)}:${idx + 1}: ${matches.join(', ')}`);
      }
    });
  }
  return violations;
}
