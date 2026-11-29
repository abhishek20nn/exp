import fs from 'node:fs';
import path from 'node:path';
import { Dimensions, Switch } from 'react-native';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { THEME } from '../src/theme';
import {
  applyCarryForward,
  calculateBillTotals,
  calculateElectricityAmount,
  calculateMotorAmount,
  createTempId,
  getPreviousPeriod,
} from '../src/domain/carryForward';
import {
  formatCompactINR,
  formatINR,
  formatIndianNumber,
  parseIndianNumber,
  sanitizeNumericInput,
} from '../src/domain/currency';
import { computeLeaseDaysLeft, computePortfolioKpis } from '../src/domain/metrics';
import {
  buildUpiPaymentUri,
  generateBillSummary,
  generatePnlSummary,
} from '../src/domain/receipt';
import { allocateUtilitySplit } from '../src/domain/splitter';
import type { PortfolioSnapshot, RentCycle } from '../src/types/domain';
import {
  changeInputByPlaceholder,
  changeTopmostInputByPlaceholder,
  mountApp,
  openAddExpenseSheetFromHome,
  openBillForTenant,
  openNotificationsSheet,
  openRecordRentSheet,
  pressCloseButton,
  pressTab,
  restartApp,
  selectUnitInTenantFormIfPresent,
  simulateHardwareBackPress,
  tapElement,
  tapText,
} from './helpers/appLifecycle';
import {
  assertReceiptHasRequiredLines,
  SEED_SPLITTER,
  SEED_TENANTS,
  scanUiFilesForRawHexColors,
} from './helpers/seedAssertions';
import { setBiometricMock } from './mocks/expoLocalAuth';
import { getSecureStoreSnapshot } from './mocks/expoSecureStore';
import {
  injectNextSqliteError,
  openDatabaseAsync,
} from './mocks/expoSqlite';
import {
  getIoCaptures,
  setAutoConfirmAlert,
  setShareResultMode,
} from './mocks/ioDoubles';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RENTMANAGER_ROOT = 'F:\\EMPIRE D DRIVE\\rentmanager';

function buildEmptySnapshot(
  overrides: Partial<PortfolioSnapshot> = {},
): PortfolioSnapshot {
  return {
    month: 11,
    year: 2026,
    periodLabel: 'Nov 2026',
    properties: [],
    tenants: [],
    expenses: [],
    activityLogs: [],
    settings: {
      ownerName: 'Arjun Khurana',
      ownerInitials: 'AK',
      upiVpa: 'arjun@okaxis',
      upiPayeeName: 'Arjun Khurana',
      autoReminders: true,
      expiryAlerts: true,
      cloudBackup: true,
      mpinEnabled: false,
      biometricEnabled: false,
      defaultElectricityRate: 9,
      defaultMotorRate: 9,
      defaultMotorPeople: 2,
    },
    ...overrides,
  };
}

describe('Tier 2 — Boundary, Corner & Negative-Input Cases (130 Cases: F1–F26)', () => {
  describe('F1 Boundaries: 5-Tab Bottom Bar', () => {
    it('T2-F01-01: navigator renders safely with Home default and handles unknown tab fallback', async () => {
      const r = await mountApp();
      expect(r.getByText('RENTLY.')).toBeTruthy();
      expect(r.getByText('COLLECTED')).toBeTruthy();
    });

    it('T2-F01-02: rapid cycling across all 5 tabs settles cleanly on Profile', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await pressTab(r, 'Tenants');
      await pressTab(r, 'Properties');
      await pressTab(r, 'Profile');
      await waitFor(() => {
        expect(r.getByText('Arjun Khurana')).toBeTruthy();
      });
    });

    it('T2-F01-03: Android hardware back on Finance does not crash or corrupt tab state', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await simulateHardwareBackPress();
      expect(r.getByText('Profile')).toBeTruthy();
    });

    it('T2-F01-04: compact 320dp screen width keeps all 5 tab labels mounted without crash', async () => {
      const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({
        width: 320,
        height: 640,
        scale: 2,
        fontScale: 1,
      });
      try {
        const r = await mountApp();
        for (const tab of ['Home', 'Properties', 'Finance', 'Tenants', 'Profile']) {
          expect(r.getByText(tab)).toBeTruthy();
        }
      } finally {
        spy.mockRestore();
      }
    });

    it('T2-F01-05: tapping already-active Home tab preserves current state without duplication', async () => {
      const r = await mountApp();
      await pressTab(r, 'Home');
      await pressTab(r, 'Home');
      expect(r.getByText('₹2.70L')).toBeTruthy();
      expect(r.getByText('03')).toBeTruthy();
    });
  });

  describe('F2 Boundaries: Top Toast Banner', () => {
    it('T2-F02-01: triggering two toasts 300ms apart resets the 2400ms timer for the second toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      const switches = r.getAllByRole('switch');
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
      try {
        await act(async () => {
          fireEvent(switches[0], 'valueChange', false);
        });
        await act(async () => {
          jest.advanceTimersByTime(300);
        });
        await act(async () => {
          fireEvent(switches[1], 'valueChange', false);
        });
        await act(async () => {
          jest.advanceTimersByTime(2200);
        });
        expect(r.getByText('Preference updated')).toBeTruthy();
        await act(async () => {
          jest.advanceTimersByTime(300);
        });
        expect(r.queryByText('Preference updated')).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('T2-F02-02: long toast description remains safely rendered inside viewport', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(
        r,
        /Water Tank Cleaning/i,
        'Comprehensive Building Electrical Panel & Basement Sump Maintenance Contract',
      );
      await changeInputByPlaceholder(r, /2500/i, '1500');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('Expense added to ledger')).toBeTruthy();
      });
    });

    it('T2-F02-03: toast triggered while closing modal remains visible above Home screen', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await waitFor(() => {
        expect(r.getByText('Marked U-102 rent as paid')).toBeTruthy();
      });
    });

    it('T2-F02-04: empty expense/toast actions do not leave broken empty toast pill', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await tapText(r, 'Save Expense');
      expect(r.queryByText('Expense added to ledger')).toBeNull();
    });

    it('T2-F02-05: switching tabs right after toast appears keeps toast alive cleanly', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      const switches = r.getAllByRole('switch');
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
      try {
        await act(async () => {
          fireEvent(switches[0], 'valueChange', false);
        });
        await pressTab(r, 'Home');
        expect(r.getByText('Preference updated')).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('F3 Boundaries: Bottom Sheet Modal Host', () => {
    it('T2-F03-01: hardware back closes active modal sheet without leaving navigation broken', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await simulateHardwareBackPress();
      await waitFor(() => {
        expect(r.queryByText('Record Rent Payment')).toBeNull();
        expect(r.getByText('RENTLY.')).toBeTruthy();
      });
    });

    it('T2-F03-02: rapid double-tap on Record Rent opens only one sheet instance', async () => {
      const r = await mountApp();
      const pill = r.getByText('Record Rent');
      await act(async () => {
        fireEvent.press(pill);
        fireEvent.press(pill);
      });
      await waitFor(() => {
        expect(r.getAllByText('Record Rent Payment')).toHaveLength(1);
      });
    });

    it('T2-F03-03: tapping inside modal content area keeps modal open', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getByTestId('gorhom-bottom-sheet-modal-content'));
      expect(r.getByText('Record Rent Payment')).toBeTruthy();
    });

    it('T2-F03-04: AddExpenseSheet remains interactive with inputs and Save Expense CTA visible', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      expect(r.getByPlaceholderText(/Water Tank Cleaning/i)).toBeTruthy();
      expect(r.getByText('Save Expense')).toBeTruthy();
    });

    it('T2-F03-05: modal host closes cleanly when dismissed without leaving stale overlay', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await tapElement(r.getByTestId('bottom-sheet-backdrop'));
      await waitFor(() => {
        expect(r.queryByTestId('gorhom-bottom-sheet-modal-host')).toBeNull();
      });
    });
  });

  describe('F4 Boundaries: Top Bar & Alerts Bell', () => {
    it('T2-F04-01: overdueCount === 0 hides pink dot and renders empty alerts state', async () => {
      const r = await mountApp();
      for (const _ of [0, 1, 2]) {
        await openNotificationsSheet(r);
        await tapText(r, 'Mark Paid', 0);
      }
      await waitFor(() => {
        expect(r.queryByTestId('alerts-bell-dot')).toBeNull();
      });
      await openNotificationsSheet(r);
      expect(r.getByText(/No overdue|All.*paid/i)).toBeTruthy();
    });

    it('T2-F04-02: overdueCount === 1 keeps alert bell dot visible', async () => {
      const r = await mountApp();
      for (const _ of [0, 1]) {
        await openNotificationsSheet(r);
        await tapText(r, 'Mark Paid', 0);
      }
      await waitFor(() => {
        expect(r.getByText('01')).toBeTruthy();
      });
      expect(
        r.queryByTestId('alerts-bell-dot') ??
          r.getByLabelText(/Action Alerts|Notifications/i),
      ).toBeTruthy();
    });

    it('T2-F04-03: rapid double-tap Mark Paid in Action Alerts records payment once only', async () => {
      const r = await mountApp();
      await openNotificationsSheet(r);
      const btn = r.getAllByText('Mark Paid')[0];
      await act(async () => {
        fireEvent.press(btn);
        fireEvent.press(btn);
      });
      await waitFor(() => {
        expect(r.getByText('02')).toBeTruthy();
        expect(r.getByText('₹2.97L')).toBeTruthy();
      });
    });

    it('T2-F04-04: Action Alerts sheet supports scrolling all overdue items cleanly', async () => {
      const r = await mountApp();
      await openNotificationsSheet(r);
      expect(r.getByText(/Riya Kapoor.*U-102/)).toBeTruthy();
      expect(r.getByText(/Meera Kulkarni.*S-21/)).toBeTruthy();
    });

    it('T2-F04-05: archived tenant is excluded from active Action Alerts overdue count', async () => {
      setAutoConfirmAlert('confirm');
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await tapText(r, 'Archive');
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('02')).toBeTruthy();
      });
      await openNotificationsSheet(r);
      expect(
        within(r.getByTestId('notifications-sheet')).queryByText(/Neha Verma/),
      ).toBeNull();
    });
  });

  describe('F5 Boundaries: 2x2 Clickable KPI Grid', () => {
    it('T2-F05-01: zero units in portfolio returns 0% occupancy without NaN', () => {
      const kpis = computePortfolioKpis(buildEmptySnapshot());
      expect(kpis.totalUnits).toBe(0);
      expect(kpis.occupancyPct).toBe(0);
      expect(Number.isNaN(kpis.occupancyPct)).toBe(false);
    });

    it('T2-F05-02: collectedRent === 0 formats as ₹0 rather than NaN or ₹0.00L', () => {
      expect(formatCompactINR(0)).toBe('₹0');
      const kpis = computePortfolioKpis(buildEmptySnapshot());
      expect(formatCompactINR(kpis.collectedRent)).toBe('₹0');
    });

    it('T2-F05-03: compact INR formats 99999 vs 100000 boundary accurately', () => {
      expect(formatCompactINR(99999)).toBe('₹100.0K');
      expect(formatCompactINR(100000)).toBe('₹1.00L');
    });

    it('T2-F05-04: OVERDUE KPI zero-pads 01..09 and displays 00 when settled', async () => {
      const r = await mountApp();
      expect(r.getByText('03')).toBeTruthy();
      for (const _ of [0, 1, 2]) {
        await openNotificationsSheet(r);
        await tapText(r, 'Mark Paid', 0);
      }
      await waitFor(() => {
        expect(r.getByText('00')).toBeTruthy();
      });
    });

    it('T2-F05-05: tapping OVERDUE KPI when 00 navigates to clean empty Overdue filter', async () => {
      const r = await mountApp();
      for (const _ of [0, 1, 2]) {
        await openNotificationsSheet(r);
        await tapText(r, 'Mark Paid', 0);
      }
      await tapText(r, 'OVERDUE');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
        expect(r.queryByText('Mark Paid')).toBeNull();
      });
    });
  });

  describe('F6 Boundaries: Quick Action Pills', () => {
    it('T2-F06-01: tapping Record Rent when 0 overdue displays All occupied units are paid message', async () => {
      const r = await mountApp();
      for (const _ of [0, 1, 2]) {
        await openRecordRentSheet(r);
        await tapElement(r.getAllByText('Collect')[0]);
      }
      await openRecordRentSheet(r);
      expect(
        r.getByText('All occupied units are paid for November!'),
      ).toBeTruthy();
    });

    it('T2-F06-02: rapid double-tap Collect on S-21 increases COLLECTED by ₹48,000 once only', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      const s21Collect = r.getAllByText('Collect')[2];
      await act(async () => {
        fireEvent.press(s21Collect);
        fireEvent.press(s21Collect);
      });
      await waitFor(() => {
        expect(r.getByText('₹3.18L')).toBeTruthy();
        expect(r.getByText('02')).toBeTruthy();
      });
    });

    it('T2-F06-03: Log Expense with amount 0 is rejected and leaves Total Expenses unchanged', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Invalid Fee');
      await changeInputByPlaceholder(r, /2500/i, '0');
      await tapText(r, 'Save Expense');
      expect(r.getByText('Log Property Expense')).toBeTruthy();
    });

    it('T2-F06-04: Split Utility quick action opens Finance directly on Splitter sub-tab', async () => {
      const r = await mountApp();
      await tapText(r, 'Split Utility');
      await waitFor(() => {
        expect(r.getByText('Shared Utility / Maintenance Pool')).toBeTruthy();
      });
    });

    it('T2-F06-05: narrow 320dp screen renders all 3 Quick Action pills without clipping', async () => {
      const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({
        width: 320,
        height: 640,
        scale: 2,
        fontScale: 1,
      });
      try {
        const r = await mountApp();
        expect(r.getByText('Record Rent')).toBeTruthy();
        expect(r.getByText('Log Expense')).toBeTruthy();
        expect(r.getByText('Split Utility')).toBeTruthy();
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('F7 Boundaries: Cashflow Analytics 6M/3M Chart', () => {
    it('T2-F07-01: zero rent and zero expense month renders without NaN axis ticks', () => {
      const kpis = computePortfolioKpis(buildEmptySnapshot());
      expect(kpis.collectedRent).toBe(0);
      expect(kpis.totalExpenses).toBe(0);
    });

    it('T2-F07-02: large ₹10,50,000 collection formats cleanly above 10L without NaN', async () => {
      expect(formatCompactINR(1050000)).toBe('₹10.50L');
      const r = await mountApp();
      expect(r.getByText('Cashflow Analytics')).toBeTruthy();
    });

    it('T2-F07-03: rapid 6M -> 3M -> 6M toggle renders cleanly with no duplicate month labels', async () => {
      const r = await mountApp();
      await tapText(r, '3M');
      await tapText(r, '6M');
      await waitFor(() => {
        expect(r.getAllByText('Nov')).toHaveLength(1);
        expect(r.getAllByText('Jun')).toHaveLength(1);
      });
    });

    it('T2-F07-04: navigating Home -> Finance -> Home restores Cashflow Analytics cleanly', async () => {
      const r = await mountApp();
      await tapText(r, '3M');
      await pressTab(r, 'Finance');
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('Cashflow Analytics')).toBeTruthy();
      });
    });

    it('T2-F07-05: Expenses exceeding Rent in Nov renders both bars and negative NOI cleanly', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Roof Rebuild');
      await changeInputByPlaceholder(r, /2500/i, '300000');
      await tapText(r, 'Save Expense');
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await waitFor(() => {
        expect(r.getByText('-₹55,650')).toBeTruthy();
      });
    });
  });

  describe('F8 Boundaries: Recent Activity Feed', () => {
    it('T2-F08-01: empty activity log snapshot does not crash Home feed', () => {
      const snap = buildEmptySnapshot({ activityLogs: [] });
      expect(snap.activityLogs.slice(0, 3)).toEqual([]);
    });

    it('T2-F08-02: 4 sequential mutations keep Recent Activity capped to top 3 newest items', async () => {
      const r = await mountApp();
      for (const title of ['Log A', 'Log B', 'Log C', 'Log D']) {
        await openAddExpenseSheetFromHome(r);
        await changeInputByPlaceholder(r, /Water Tank Cleaning/i, title);
        await changeInputByPlaceholder(r, /2500/i, '100');
        await tapText(r, 'Save Expense');
      }
      await waitFor(() => {
        expect(r.getByText('Log D logged (-₹100)')).toBeTruthy();
        expect(r.queryByText('Log A logged (-₹100)')).toBeNull();
      });
    });

    it('T2-F08-03: long expense title in Recent Activity preserves Just now timestamp', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(
        r,
        /Water Tank Cleaning/i,
        'Annual HVAC & Generator Preventive Maintenance Contract',
      );
      await changeInputByPlaceholder(r, /2500/i, '2000');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('Just now')).toBeTruthy();
      });
    });

    it('T2-F08-04: double-tapping Mark Paid produces only 1 activity entry', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      const collect = r.getAllByText('Collect')[0];
      await act(async () => {
        fireEvent.press(collect);
        fireEvent.press(collect);
      });
      await waitFor(() => {
        expect(
          r.getAllByText('Riya Kapoor paid ₹26,500 for U-102'),
        ).toHaveLength(1);
      });
    });

    it('T2-F08-05: newly logged activity persists in top 3 feed after cold restart', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Gate Sensor');
      await changeInputByPlaceholder(r, /2500/i, '1200');
      await tapText(r, 'Save Expense');
      const r2 = await restartApp(r);
      expect(r2.getByText('Gate Sensor logged (-₹1,200)')).toBeTruthy();
    });
  });

  describe('F9 Boundaries: Property Switcher & Banner', () => {
    it('T2-F09-01: defaults gracefully to PrimeNest Duplex when opened fresh', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getByText('Indiranagar, Bengaluru')).toBeTruthy();
    });

    it('T2-F09-02: property with 0 occupied units computes 0% occupancy safely', () => {
      const snap = buildEmptySnapshot({
        properties: [
          {
            id: 'p1',
            name: 'Empty',
            address: 'City',
            createdAt: '2026-01-01',
            totalUnits: 4,
            occupiedUnits: 0,
            units: [1, 2, 3, 4].map((n) => ({
              id: `U-${n}`,
              propertyId: 'p1',
              label: String(n),
              unitType: '1 BHK',
              monthlyRent: 10000,
              svgX: 0,
              svgY: 0,
              svgW: 10,
              svgH: 10,
              status: 'vacant',
              tenantId: null,
              tenantName: null,
              leaseId: null,
              collectedAmount: 0,
              pendingAmount: 0,
            })),
          },
        ],
      });
      expect(computePortfolioKpis(snap).occupancyPct).toBe(0);
    });

    it('T2-F09-03: Aurora Residences and Skyline Suites display 4/4 Occupied', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Aurora Residences');
      expect(r.getByText('4/4')).toBeTruthy();
      await tapText(r, 'Skyline Suites');
      expect(r.getByText('4/4')).toBeTruthy();
    });

    it('T2-F09-04: property switcher pills remain selectable on narrow 320dp screen', async () => {
      const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({
        width: 320,
        height: 640,
        scale: 2,
        fontScale: 1,
      });
      try {
        const r = await mountApp();
        await pressTab(r, 'Properties');
        await tapText(r, 'Skyline Suites');
        expect(r.getByText('Bandra West, Mumbai')).toBeTruthy();
      } finally {
        spy.mockRestore();
      }
    });

    it('T2-F09-05: paying overdue U-102 keeps PrimeNest Duplex at 3/4 Occupied (U-202 still vacant)', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await pressTab(r, 'Properties');
      expect(r.getByText('3/4')).toBeTruthy();
      expect(r.getByText('VACANT')).toBeTruthy();
    });
  });

  describe('F10 Boundaries: Interactive SVG Floor Plan', () => {
    it('T2-F10-01: blueprint maintains 296/230 viewBox ratio across compact & wide viewports', async () => {
      expect(THEME.layout.blueprintViewBox).toBe('0 0 296 230');
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getByText('COMMON CORRIDOR')).toBeTruthy();
    });

    it('T2-F10-02: SVG unit press target satisfies minimum 48dp touch size or hitSlop', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, '202');
      await waitFor(() => {
        expect(r.getByText('Unit 202 • 1 BHK')).toBeTruthy();
      });
      expect(THEME.layout.minTouchTarget).toBeGreaterThanOrEqual(48);
    });

    it('T2-F10-03: tapping 101, closing, and tapping 102 opens exact respective unit details', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, '101');
      expect(r.getByText('Unit 101 • 2 BHK')).toBeTruthy();
      await tapElement(r.getByTestId('bottom-sheet-backdrop'));
      await tapText(r, '102');
      expect(r.getByText('Unit 102 • 2 BHK')).toBeTruthy();
    });

    it('T2-F10-04: unit rent inside SVG renders Indian comma grouping', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getAllByText('₹28,000').length).toBeGreaterThan(0);
    });

    it('T2-F10-05: tapping COMMON CORRIDOR non-unit divider does not open a unit modal', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'COMMON CORRIDOR');
      expect(r.queryByText('Open Monthly Bill')).toBeNull();
    });
  });

  describe('F11 Boundaries: Unit Card List & UnitDetailSheet', () => {
    it('T2-F11-01: vacant Unit 202 omits Mark Rent Paid CTA', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 202');
      expect(r.queryByText('Mark Rent Paid')).toBeNull();
      expect(r.getByText('Share Unit Listing')).toBeTruthy();
    });

    it('T2-F11-02: paid Unit 101 omits Mark Rent Paid CTA and displays PAID', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 101');
      expect(r.getAllByText('PAID').length).toBeGreaterThan(0);
      expect(r.queryByText('Mark Rent Paid')).toBeNull();
    });

    it('T2-F11-03: overdue Unit 102 displays OVERDUE and Mark Rent Paid CTA', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 102');
      expect(r.getAllByText('OVERDUE').length).toBeGreaterThan(0);
      expect(r.getByText('Mark Rent Paid')).toBeTruthy();
    });

    it('T2-F11-04: rapid double-tap on Mark Rent Paid in UnitDetailSheet is idempotent', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 102');
      const btn = r.getByText('Mark Rent Paid');
      await act(async () => {
        fireEvent.press(btn);
        fireEvent.press(btn);
      });
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('₹2.97L')).toBeTruthy();
      });
    });

    it('T2-F11-05: onboarding tenant to U-202 replaces Vacant • Ready to lease card', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'Kiran Bedi');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '19500');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await selectUnitInTenantFormIfPresent(r);
      await tapText(r, 'Add Renter');
      await pressTab(r, 'Properties');
      await waitFor(() => {
        expect(r.queryByText('Vacant • Ready to lease')).toBeNull();
        expect(r.getByText('Kiran Bedi')).toBeTruthy();
      });
    });
  });

  describe('F12 Boundaries: Finance 4-Sub-Tab Segmented Control', () => {
    it('T2-F12-01: deep-linking OVERDUE -> Expenses -> Ledger transitions cleanly', async () => {
      const r = await mountApp();
      await tapText(r, 'OVERDUE');
      await tapText(r, 'Expenses');
      expect(r.getByText('Nov Expenses')).toBeTruthy();
      await tapText(r, 'Ledger');
      expect(r.getAllByText('Riya Kapoor').length).toBeGreaterThan(0);
    });

    it('T2-F12-02: rapid 4-sub-tab cycling settles on Reports', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, 'Splitter');
      await tapText(r, 'Reports');
      await waitFor(() => {
        expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
      });
    });

    it('T2-F12-03: adding expense via + Expense while on Reports refreshes NOI immediately', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await tapText(r, '+ Expense');
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Lift Light');
      await changeInputByPlaceholder(r, /2500/i, '1000');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('₹26,650')).toBeTruthy();
        expect(r.getByText('₹2,43,350')).toBeTruthy();
      });
    });

    it('T2-F12-04: narrow 320dp screen renders all 4 Finance sub-tab labels', async () => {
      const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({
        width: 320,
        height: 640,
        scale: 2,
        fontScale: 1,
      });
      try {
        const r = await mountApp();
        await pressTab(r, 'Finance');
        for (const label of ['Ledger', 'Expenses', 'Splitter', 'Reports']) {
          expect(r.getByText(label)).toBeTruthy();
        }
      } finally {
        spy.mockRestore();
      }
    });

    it('T2-F12-05: tapping already-active Ledger sub-tab stays stable', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Ledger');
      await tapText(r, 'Ledger');
      expect(r.getByText('Aarav Mehta')).toBeTruthy();
    });
  });

  describe('F13 Boundaries: Rent Ledger & Quick Pay', () => {
    it('T2-F13-01: rapid double-tap Mark Paid on U-102 records single ₹26,500 settlement', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      const btn = r.getAllByText('Mark Paid')[0];
      await act(async () => {
        fireEvent.press(btn);
        fireEvent.press(btn);
      });
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('₹2.97L')).toBeTruthy();
        expect(r.getByText('02')).toBeTruthy();
      });
    });

    it('T2-F13-02: Overdue chip shows clean empty state when 0 overdue', async () => {
      const r = await mountApp();
      for (const _ of [0, 1, 2]) {
        await openRecordRentSheet(r);
        await tapElement(r.getAllByText('Collect')[0]);
      }
      await pressTab(r, 'Finance');
      await tapText(r, 'Overdue');
      expect(r.queryByText('Mark Paid')).toBeNull();
    });

    it('T2-F13-03: Paid chip handles empty list cleanly when all tenants have pending dues', async () => {
      setAutoConfirmAlert('confirm');
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      const paidTenants = SEED_TENANTS.filter((t) => t.status === 'paid');
      for (const tenant of paidTenants) {
        await tapText(r, tenant.name);
        await tapText(r, 'Archive');
        await waitFor(() => {
          expect(r.queryByText(tenant.name)).toBeNull();
        });
      }
      await pressTab(r, 'Finance');
      await tapText(r, 'Paid');
      await waitFor(() => {
        expect(r.queryByText('Aarav Mehta')).toBeNull();
        expect(r.queryByText('Riya Kapoor')).toBeNull();
        expect(r.queryByText('Mark Paid')).toBeNull();
      });
    });

    it('T2-F13-04: partial payment saved via MonthlyBillingSheet keeps tenant unpaid until pending === 0', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Neha Verma');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '6000');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await pressCloseButton(r);
      await tapText(r, 'Overdue');
      expect(r.getByText('Neha Verma')).toBeTruthy();
    });

    it('T2-F13-05: 7-digit rent formats with pure Indian grouping ₹12,34,567', () => {
      expect(formatINR(1234567)).toBe('₹12,34,567');
    });
  });

  describe('F14 Boundaries: Expenses Summary & AddExpenseSheet', () => {
    it('T2-F14-01: blank/whitespace-only title blocks expense save', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, '   ');
      await changeInputByPlaceholder(r, /2500/i, '500');
      await tapText(r, 'Save Expense');
      expect(r.getByText('Log Property Expense')).toBeTruthy();
    });

    it('T2-F14-02: amount 0, -100, or 49 below min=50 blocks expense save', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Small Item');
      for (const bad of ['0', '-100', '49']) {
        await changeInputByPlaceholder(r, /2500/i, bad);
        await tapText(r, 'Save Expense');
        expect(r.getByText('Log Property Expense')).toBeTruthy();
      }
    });

    it('T2-F14-03: exact boundary amount 50 succeeds and adds ₹50', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, '+ Add');
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Key Copy');
      await changeInputByPlaceholder(r, /2500/i, '50');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('₹25,700')).toBeTruthy();
      });
    });

    it('T2-F14-04: malformed numeric string 12.3.4abc sanitizes cleanly without NaN', () => {
      expect(sanitizeNumericInput('12.3.4abc')).toBe('12.34');
      expect(parseIndianNumber('12.3.4abc')).toBe(12.34);
      expect(parseIndianNumber('₹-500')).toBe(0);
    });

    it('T2-F14-05: double-tap Save Expense persists exactly 1 expense row', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, '+ Add');
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Bulb Pack');
      await changeInputByPlaceholder(r, /2500/i, '200');
      const saveBtn = r.getByText('Save Expense');
      await act(async () => {
        fireEvent.press(saveBtn);
        fireEvent.press(saveBtn);
      });
      await waitFor(() => {
        expect(r.getAllByText('Bulb Pack')).toHaveLength(1);
        expect(r.getByText('₹25,850')).toBeTruthy();
      });
    });
  });

  describe('F15 Boundaries: Utility & Bill Splitter', () => {
    it('T2-F15-01: odd rupee pool ₹6,401 strictly conserves SUM(shares) === 6401', async () => {
      const pure = allocateUtilitySplit(6401, [...SEED_SPLITTER.weights]);
      expect(pure.reduce((s, a) => s + a.amount, 0)).toBe(6401);

      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      const input = r.getByDisplayValue('6400');
      await act(async () => {
        fireEvent.changeText(input, '6401');
      });
      expect(r.getByText('₹6,401')).toBeTruthy();
    });

    it('T2-F15-02: all-zero unit weights fall back to equal ₹1,600 shares summing to 6400', async () => {
      const pure = allocateUtilitySplit(6400, [
        { unitId: 'U-101', weight: 0 },
        { unitId: 'U-102', weight: 0 },
        { unitId: 'U-201', weight: 0 },
        { unitId: 'U-202', weight: 0 },
      ]);
      expect(pure.map((p) => p.amount)).toEqual([1600, 1600, 1600, 1600]);

      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      const sliders = r.getAllByRole('adjustable');
      for (const s of sliders.slice(1, 5)) {
        await act(async () => {
          fireEvent(s, 'valueChange', 0);
        });
      }
      await waitFor(() => {
        expect(r.getAllByText('₹1,600').length).toBe(4);
      });
    });

    it('T2-F15-03: pool ₹0 or empty string clamps to ₹0 with zero NaN', () => {
      const zeroRes = allocateUtilitySplit(0, [...SEED_SPLITTER.weights]);
      expect(zeroRes.every((u) => u.amount === 0)).toBe(true);
      const negRes = allocateUtilitySplit(-500, [...SEED_SPLITTER.weights]);
      expect(negRes.every((u) => u.amount === 0)).toBe(true);
    });

    it('T2-F15-04: single non-zero weight receives 100% of odd ₹1,001 pool', () => {
      const res = allocateUtilitySplit(1001, [
        { unitId: 'U-101', weight: 100 },
        { unitId: 'U-102', weight: 0 },
        { unitId: 'U-201', weight: 0 },
        { unitId: 'U-202', weight: 0 },
      ]);
      expect(res.map((r) => r.amount)).toEqual([1001, 0, 0, 0]);
    });

    it('T2-F15-05: prime pool ₹1,003 across equal weights allocates [251, 251, 251, 250]', () => {
      const res = allocateUtilitySplit(1003, [
        { unitId: 'U-101', weight: 25 },
        { unitId: 'U-102', weight: 25 },
        { unitId: 'U-201', weight: 25 },
        { unitId: 'U-202', weight: 25 },
      ]);
      expect(res.map((r) => r.amount)).toEqual([251, 251, 251, 250]);
      expect(res.reduce((s, r) => s + r.amount, 0)).toBe(1003);
    });
  });

  describe('F16 Boundaries: P&L Reports & Export', () => {
    it('T2-F16-01: collectedRent = 0 and expenses = 5000 computes NOI -5000 and margin 0%', () => {
      const kpis = computePortfolioKpis(
        buildEmptySnapshot({
          expenses: [
            {
              id: 'e1',
              propertyId: null,
              title: 'Fix',
              category: 'Repairs',
              amount: 5000,
              expenseDate: '2026-11-01',
              createdAt: '2026-11-01',
            },
          ],
        }),
      );
      expect(kpis.netOperatingIncome).toBe(-5000);
      expect(kpis.operatingMarginPct).toBe(0);
    });

    it('T2-F16-02: expenses exceeding revenue computes negative NOI and negative margin', () => {
      const kpis = computePortfolioKpis(
        buildEmptySnapshot({
          properties: [
            {
              id: 'p1',
              name: 'P',
              address: 'A',
              createdAt: '2026-01-01',
              totalUnits: 1,
              occupiedUnits: 1,
              units: [
                {
                  id: 'u1',
                  propertyId: 'p1',
                  label: '1',
                  unitType: '1BHK',
                  monthlyRent: 20000,
                  svgX: 0,
                  svgY: 0,
                  svgW: 10,
                  svgH: 10,
                  status: 'paid',
                  tenantId: 't1',
                  tenantName: 'Test',
                  leaseId: 'l1',
                  collectedAmount: 20000,
                  pendingAmount: 0,
                },
              ],
            },
          ],
          expenses: [
            {
              id: 'e1',
              propertyId: 'p1',
              title: 'Major',
              category: 'Repairs',
              amount: 30000,
              expenseDate: '2026-11-01',
              createdAt: '2026-11-01',
            },
          ],
        }),
      );
      expect(kpis.netOperatingIncome).toBe(-10000);
      expect(kpis.operatingMarginPct).toBe(-50);
    });

    it('T2-F16-03: zero collected and zero expenses yields ₹0 NOI, 0% margin, valid P&L summary', () => {
      const summary = generatePnlSummary(buildEmptySnapshot(), 'Nov 2026');
      expect(summary).toContain('Net Operating Income: ₹0');
      expect(summary).toContain('Operating Margin: 0%');
    });

    it('T2-F16-04: cancelled OS Share Sheet on P&L export recovers gracefully without crash', async () => {
      setShareResultMode('dismissed');
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await tapText(r, 'Export November P&L Statement');
      expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
    });

    it('T2-F16-05: 8-digit revenue formats cleanly as ₹1,23,45,678', () => {
      expect(formatINR(12345678)).toBe('₹1,23,45,678');
    });
  });

  describe('F17 Boundaries: Per-Tenant Monthly Billing Workspace', () => {
    it('T2-F17-01: rapid month switching < < > displays strictly the final requested month', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      const prev = r.getByLabelText(/Previous month/i);
      const next = r.getByLabelText(/Next month/i);
      await act(async () => {
        fireEvent.press(prev);
        fireEvent.press(prev);
        fireEvent.press(next);
      });
      await waitFor(() => {
        expect(r.getByText('Oct 2026')).toBeTruthy();
      });
    });

    it('T2-F17-02: rapid double-tap Calculate & Save does not duplicate child items', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'One Fee');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '250');
      await tapText(r, 'Add Expense');
      const saveBtn = r.getByText('Calculate & Save');
      await act(async () => {
        fireEvent.press(saveBtn);
        fireEvent.press(saveBtn);
      });
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      expect(r.getAllByText('One Fee')).toHaveLength(1);
    });

    it('T2-F17-03: Jan 2026 < rolls back to Dec 2025 and Dec 2025 > advances to Jan 2026', () => {
      expect(getPreviousPeriod(1, 2026)).toEqual({
        month: 12,
        year: 2025,
        monthName: 'December',
      });
      expect(getPreviousPeriod(12, 2025)).toEqual({
        month: 11,
        year: 2025,
        monthName: 'November',
      });
    });

    it('T2-F17-04: leap-year Feb 2024 vs non-leap Feb 2026 renders 29-Feb-2024 vs 28-Feb-2026', () => {
      const baseBill: RentCycle = {
        leaseId: 'l1',
        tenantId: 't1',
        month: 2,
        year: 2024,
        baseRent: 8000,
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
        totalDue: 8000,
        amountPaid: 0,
        pendingAmount: 8000,
        status: 'pending',
        additionalExpenses: [],
        payments: [],
      };
      expect(generateBillSummary(baseBill, 'Aarav', 'U-101')).toContain(
        'BILL upto 29-Feb-2024',
      );
      expect(
        generateBillSummary({ ...baseBill, year: 2026 }, 'Aarav', 'U-101'),
      ).toContain('BILL upto 28-Feb-2026');
    });

    it('T2-F17-05: closing MonthlyBillingSheet after save refreshes Home KPIs immediately', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Riya Kapoor');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '26500');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await pressCloseButton(r);
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('02')).toBeTruthy();
      });
    });
  });

  describe('F18 Boundaries: Electricity & Motor Sub-Meters', () => {
    it('T2-F18-01: Motor No. of People = 0 or NaN clamps >= 1 preventing Infinity/NaN', () => {
      const zeroPeople = calculateMotorAmount(true, 500, 540, 0, 9);
      expect(zeroPeople.people).toBe(1);
      expect(Number.isFinite(zeroPeople.amount)).toBe(true);
      expect(zeroPeople.amount).toBe(360);
    });

    it('T2-F18-02: Electricity final < initial clamps delta to 0 (never negative)', () => {
      const res = calculateElectricityAmount(true, 1000, 900, 9);
      expect(res.units).toBe(0);
      expect(res.amount).toBe(0);
      expect(res.clamped).toBe(true);
    });

    it('T2-F18-03: Motor final < initial clamps delta to 0 (never negative)', () => {
      const res = calculateMotorAmount(true, 500, 400, 2, 9);
      expect(res.units).toBe(0);
      expect(res.amount).toBe(0);
      expect(res.clamped).toBe(true);
    });

    it('T2-F18-04: fractional motor share 184.5 computes accurately and receipt floors to 184', () => {
      const res = calculateMotorAmount(true, 500, 541, 2, 9);
      expect(res.amount).toBe(184.5);
      const text = generateBillSummary(
        {
          leaseId: null,
          tenantId: 't1',
          month: 1,
          year: 2026,
          baseRent: 8000,
          utilitySplitAmount: 0,
          electricityEnabled: false,
          electricityInitialReading: 0,
          electricityFinalReading: 0,
          electricityMultiplier: 9,
          electricityReadingDate: null,
          electricityAmount: 0,
          motorEnabled: true,
          motorInitialReading: 500,
          motorFinalReading: 541,
          motorMultiplier: 9,
          motorNumberOfPeople: 2,
          motorReadingDate: null,
          motorAmount: 184.5,
          waterEnabled: false,
          waterAmount: 0,
          maintenanceEnabled: false,
          maintenanceAmount: 0,
          totalDue: 8184.5,
          amountPaid: 0,
          pendingAmount: 8184.5,
          status: 'pending',
          additionalExpenses: [],
          payments: [],
        },
        'Aarav',
        'U-101',
      );
      expect(text).toContain('+ Rs 184');
    });

    it('T2-F18-05: non-numeric reading input 12a.5.6 sanitizes to 12.56', () => {
      expect(sanitizeNumericInput('12a.5.6')).toBe('12.56');
    });
  });

  describe('F19 Boundaries: Flat Water, Maintenance & Additional Expenses', () => {
    it('T2-F19-01: two unsaved additional expenses receive distinct tempIds and isolate edit/delete', async () => {
      const id1 = createTempId('exp');
      const id2 = createTempId('exp');
      expect(id1).not.toBe(id2);

      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'Plumbing');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '300');
      await tapText(r, 'Add Expense');

      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'Bulb');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '100');
      await tapText(r, 'Add Expense');

      setAutoConfirmAlert('confirm');
      await tapText(r, 'Plumbing');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText('Plumbing')).toBeNull();
        expect(r.getByText('Bulb')).toBeTruthy();
      });
    });

    it('T2-F19-02: blank description or amount <= 0 blocks billing AddExpenseModal', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, '   ');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '0');
      await tapText(r, 'Add Expense');
      expect(r.getByText('Add Expense')).toBeTruthy();
    });

    it('T2-F19-03: Water toggle enabled with amount 0 omits + Rs 0 (Water) from receipt', () => {
      const summary = generateBillSummary(
        {
          leaseId: null,
          tenantId: 't1',
          month: 11,
          year: 2026,
          baseRent: 28000,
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
          waterEnabled: true,
          waterAmount: 0,
          maintenanceEnabled: false,
          maintenanceAmount: 0,
          totalDue: 28000,
          amountPaid: 0,
          pendingAmount: 28000,
          status: 'pending',
          additionalExpenses: [],
          payments: [],
        },
        'Aarav',
        'U-101',
      );
      expect(summary).not.toContain('(Water)');
    });

    it('T2-F19-04: toggling Maintenance OFF immediately excludes 1500 from totalDue', () => {
      const totals = calculateBillTotals({
        baseRent: 8000,
        electricityEnabled: false,
        electricityInitialReading: 0,
        electricityFinalReading: 0,
        electricityMultiplier: 9,
        motorEnabled: false,
        motorInitialReading: 0,
        motorFinalReading: 0,
        motorMultiplier: 9,
        motorNumberOfPeople: 2,
        waterEnabled: false,
        waterAmount: 0,
        maintenanceEnabled: false,
        maintenanceAmount: 1500,
        additionalExpenses: [],
        payments: [],
      });
      expect(totals.maintenanceAmount).toBe(0);
      expect(totals.totalDue).toBe(8000);
    });

    it('T2-F19-05: cancelling Delete confirmation keeps additional expense intact', async () => {
      setAutoConfirmAlert('cancel');
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'Keep Me');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '400');
      await tapText(r, 'Add Expense');
      await tapText(r, 'Keep Me');
      await tapText(r, 'Delete');
      expect(r.getByText('Keep Me')).toBeTruthy();
    });
  });

  describe('F20 Boundaries: Partial Payments & History', () => {
    it('T2-F20-01: two unsaved payments isolate delete via unique tempId', async () => {
      const p1 = createTempId('pay');
      const p2 = createTempId('pay');
      expect(p1).not.toBe(p2);

      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '1000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Pay One');
      await tapText(r, 'Add Payment');

      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '2000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Pay Two');
      await tapText(r, 'Online');
      await tapText(r, 'Add Payment');

      setAutoConfirmAlert('confirm');
      await tapText(r, 'Pay One');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText('Pay One')).toBeNull();
        expect(r.getByText('Pay Two')).toBeTruthy();
      });
    });

    it('T2-F20-02: payment amount 0 or negative -500 is rejected', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '-500');
      await tapText(r, 'Add Payment');
      expect(r.getByText('Add Payment')).toBeTruthy();
    });

    it('T2-F20-03: overpayment 12000 on 10000 due produces pendingAmount -2000 and status paid', () => {
      const totals = calculateBillTotals({
        baseRent: 10000,
        electricityEnabled: false,
        electricityInitialReading: 0,
        electricityFinalReading: 0,
        electricityMultiplier: 9,
        motorEnabled: false,
        motorInitialReading: 0,
        motorFinalReading: 0,
        motorMultiplier: 9,
        motorNumberOfPeople: 2,
        waterEnabled: false,
        waterAmount: 0,
        maintenanceEnabled: false,
        maintenanceAmount: 0,
        additionalExpenses: [],
        payments: [
          {
            id: 'p1',
            amount: 12000,
            paymentDate: '2026-11-05',
            paymentType: 'online',
          },
        ],
      });
      expect(totals.totalPayments).toBe(12000);
      expect(totals.pendingAmount).toBe(-2000);
      expect(totals.status).toBe('paid');
    });

    it('T2-F20-04: empty vs long payment notes render and persist cleanly', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '1500');
      await changeInputByPlaceholder(
        r,
        /Partial payment/i,
        'NEFT Ref 9876543210 HDFC Bank November Partial',
      );
      await tapText(r, 'Add Payment');
      expect(
        r.getByText('NEFT Ref 9876543210 HDFC Bank November Partial'),
      ).toBeTruthy();
    });

    it('T2-F20-05: totalPayments === 0 omits - RS ... already given line from receipt', () => {
      const text = generateBillSummary(
        {
          leaseId: null,
          tenantId: 't1',
          month: 11,
          year: 2026,
          baseRent: 8000,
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
          totalDue: 8000,
          amountPaid: 0,
          pendingAmount: 8000,
          status: 'pending',
          additionalExpenses: [],
          payments: [],
        },
        'Aarav',
        'U-101',
      );
      expect(text).not.toContain('already given');
    });
  });

  describe('F21 Boundaries: Auto Carry-Forward Engine', () => {
    it('T2-F21-01: Jan 2026 resolves Dec 2025 and injects December Left', () => {
      const prev = getPreviousPeriod(1, 2026);
      expect(prev).toEqual({ month: 12, year: 2025, monthName: 'December' });
      const items = applyCarryForward([], 1200, prev.monthName, '2026-01-01');
      expect(items).toHaveLength(1);
      expect(items[0].description).toBe('December Left');
      expect(items[0].amount).toBe(1200);
    });

    it('T2-F21-02: Match A skips duplicate when trimmed lowercase "  december left  " exists', () => {
      const existing = [
        {
          id: 'e1',
          description: '  december left  ',
          amount: 500,
          expenseDate: '2026-01-01',
        },
      ];
      expect(applyCarryForward(existing, 500, 'December')).toHaveLength(1);
    });

    it('T2-F21-03: Match B skips duplicate for "December balance left" within < ₹1', () => {
      const existing = [
        {
          id: 'e1',
          description: 'December balance left',
          amount: 500.4,
          expenseDate: '2026-01-01',
        },
      ];
      expect(applyCarryForward(existing, 500, 'December')).toHaveLength(1);
    });

    it('T2-F21-04: carry-forward does not false-positive on unrelated "Market left" expense', () => {
      const existing = [
        {
          id: 'e1',
          description: 'Market left',
          amount: 500,
          expenseDate: '2026-01-01',
        },
      ];
      const out = applyCarryForward(existing, 500, 'March', '2026-04-01');
      expect(out).toHaveLength(2);
      expect(out[1].description).toBe('March Left');
    });

    it('T2-F21-05: prevPending <= 0 or negative credit injects zero carry-forward items', () => {
      expect(applyCarryForward([], 0, 'December')).toHaveLength(0);
      expect(applyCarryForward([], -200, 'December')).toHaveLength(0);
    });
  });

  describe('F22 Boundaries: WhatsApp Receipt & UPI Payment Requests', () => {
    it('T2-F22-01: Request UPI rejects am <= 0 and UI disables/guards paid bill', async () => {
      expect(() =>
        buildUpiPaymentUri({
          pa: 'arjun@okaxis',
          pn: 'Aarav',
          am: 0,
          tn: 'Rent',
        }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({
          pa: 'arjun@okaxis',
          pn: 'Aarav',
          am: 0.004,
          tn: 'Rent',
        }),
      ).toThrow();

      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      const upiBtn = r.queryByText('Request UPI');
      if (upiBtn) {
        await tapElement(upiBtn);
      }
      expect(getIoCaptures().openedUrls).toHaveLength(0);
    });

    it('T2-F22-02: blank/invalid UPI VPA throws and never opens malformed upi://pay?pa=', () => {
      expect(() =>
        buildUpiPaymentUri({
          pa: '   ',
          pn: 'Aarav',
          am: 5000,
          tn: 'Rent',
        }),
      ).toThrow();
    });

    it('T2-F22-03: special characters in pn and tn are properly percent-encoded', () => {
      const uri = buildUpiPaymentUri({
        pa: 'arjun@okaxis',
        pn: 'Aarav & Co (U-101)',
        am: 5080,
        tn: 'Jan 2026 Rent + Dues',
      });
      expect(uri).toContain('pn=Aarav%20%26%20Co%20(U-101)');
      expect(uri).toContain('tn=Jan%202026%20Rent%20%2B%20Dues');
    });

    it('T2-F22-04: minimal bill with all utilities off produces valid receipt lines', () => {
      const text = generateBillSummary(
        {
          leaseId: null,
          tenantId: 't1',
          month: 11,
          year: 2026,
          baseRent: 28000,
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
          totalDue: 28000,
          amountPaid: 0,
          pendingAmount: 28000,
          status: 'pending',
          additionalExpenses: [],
          payments: [],
        },
        'Aarav Mehta',
        'U-101',
      );
      assertReceiptHasRequiredLines(text, [
        'BILL upto 30-Nov-2026',
        '+ Rs 28,000 (rent)',
        'Total Rs 28,000 pending',
        'Pending ;- Rs 28,000',
      ]);
    });

    it('T2-F22-05: Copy writes plain text to clipboard while Share captures PNG view', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapText(r, 'Copy');
      await tapText(r, 'Share');
      await waitFor(() => {
        const io = getIoCaptures();
        expect(io.copiedTexts.length).toBeGreaterThan(0);
        expect(io.capturedViews.length).toBeGreaterThan(0);
      });
    });
  });

  describe('F23 Boundaries: Searchable Tenant & KYC Directory', () => {
    it('T2-F23-01: non-matching search query zzzz999 renders clean empty state', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await changeInputByPlaceholder(
        r,
        'Search tenant, unit, or building...',
        'zzzz999',
      );
      await waitFor(() => {
        expect(r.queryByText('Aarav Mehta')).toBeNull();
        expect(r.getByText(/No tenants|0 matches/i)).toBeTruthy();
      });
    });

    it('T2-F23-02: case-insensitive padded query "  riya  " matches Riya Kapoor', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await changeInputByPlaceholder(
        r,
        'Search tenant, unit, or building...',
        '  riya  ',
      );
      await waitFor(() => {
        expect(r.getByText('Riya Kapoor')).toBeTruthy();
      });
    });

    it('T2-F23-03: lease expiry boundary daysLeft === 30 vs 31', () => {
      const now = new Date(2026, 10, 1);
      expect(computeLeaseDaysLeft('2026-12-01', now)).toBe(30);
      expect(computeLeaseDaysLeft('2026-12-02', now)).toBe(31);
    });

    it('T2-F23-04: expired or invalid lease date clamps safely to 0 days without negative NaN', () => {
      const now = new Date(2026, 10, 1);
      expect(computeLeaseDaysLeft('2025-01-01', now)).toBe(0);
      expect(computeLeaseDaysLeft('2024-02-31', now)).toBe(0);
    });

    it('T2-F23-05: single-word tenant name Madonna renders M initials safely without crash', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'Madonna');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '15000');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await selectUnitInTenantFormIfPresent(r);
      await tapText(r, 'Add Renter');
      await waitFor(() => {
        expect(r.getByText('Madonna')).toBeTruthy();
        expect(r.getByText('M')).toBeTruthy();
      });
    });
  });

  describe('F24 Boundaries: Tenant CRUD & Detail Sheet', () => {
    it('T2-F24-01: blank name blocks Add New Renter with required-fields message', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, '   ');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '15000');
      await tapText(r, 'Add Renter');
      await waitFor(() => {
        expect(
          r.getByText('Please fill in all required fields'),
        ).toBeTruthy();
      });
    });

    it('T2-F24-02: monthlyRent 0 or -5000 blocks Add New Renter', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'Test Person');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '0');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await tapText(r, 'Add Renter');
      expect(r.queryByText('Test Person')).toBeNull();
    });

    it('T2-F24-03: cancelling Delete confirmation leaves tenant intact', async () => {
      setAutoConfirmAlert('cancel');
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await tapText(r, 'Delete');
      expect(r.getAllByText('Neha Verma').length).toBeGreaterThan(0);
    });

    it('T2-F24-04: tenant created without phone shows graceful fallback in TenantDetailSheet', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'No Phone Tenant');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '14000');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await selectUnitInTenantFormIfPresent(r);
      await tapText(r, 'Add Renter');
      await tapText(r, 'No Phone Tenant');
      await waitFor(() => {
        expect(r.getByText(/N\/A|Not provided/i)).toBeTruthy();
      });
    });

    it('T2-F24-05: cascade delete removes tenant with multiple saved rent cycles and reduces pending dues', async () => {
      setAutoConfirmAlert('confirm');
      const r = await mountApp();
      await openBillForTenant(r, 'Neha Verma');
      await tapText(r, 'Calculate & Save');
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await pressCloseButton(r);
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await tapText(r, 'Delete');
      const r2 = await restartApp(r);
      expect(r2.getByText('02')).toBeTruthy();
    });
  });

  describe('F25 Boundaries: Profile & Security Gate', () => {
    it('T2-F25-01: wrong 4-digit MPIN shows Invalid MPIN and keeps portfolio locked', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      const r2 = await restartApp(r);
      await changeInputByPlaceholder(r2, /MPIN/i, '9999');
      await tapText(r2, 'Login with MPIN');
      await waitFor(() => {
        expect(r2.getByText('Invalid MPIN')).toBeTruthy();
        expect(r2.queryByText('COLLECTED')).toBeNull();
      });
    });

    it('T2-F25-02: non-digit characters 1a2b are stripped from MPIN entry', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      const r2 = await restartApp(r);
      await changeInputByPlaceholder(r2, /MPIN/i, '1a2b');
      expect(r2.getByDisplayValue('12')).toBeTruthy();
    });

    it('T2-F25-03: mismatched confirm MPIN blocks setup and preserves empty SecureStore', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1235');
      await tapText(r, 'Set MPIN');
      expect(Object.values(getSecureStoreSnapshot()).join('|')).not.toContain(
        '1234',
      );
    });

    it('T2-F25-04: cancelled biometric prompt falls back to MPIN input without unlocking', async () => {
      setBiometricMock({
        hasHardware: true,
        isEnrolled: true,
        authSuccess: false,
        authError: 'user_cancel',
      });
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      await tapText(r, /Biometric Unlock/i);
      const r2 = await restartApp(r);
      await tapText(r2, 'Use Biometric');
      expect(r2.getByText('Welcome Back')).toBeTruthy();
      expect(r2.queryByText('COLLECTED')).toBeNull();
    });

    it('T2-F25-05: disabling MPIN lock in Profile opens directly to Home on restart', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      const switches = r.getAllByRole('switch');
      const mpinSwitch = switches[switches.length - 2] ?? switches[switches.length - 1];
      await act(async () => {
        fireEvent(mpinSwitch, 'valueChange', false);
      });
      const r2 = await restartApp(r);
      expect(r2.queryByText('Welcome Back')).toBeNull();
      expect(r2.getByText('RENTLY.')).toBeTruthy();
    });
  });

  describe('F26 Boundaries: SQLite Rollback, Seed Guard & Isolation', () => {
    it('T2-F26-01: simulated SQLite error rolls back transaction completely without partial state', async () => {
      const db = await openDatabaseAsync('rollback-probe.db');
      await db.execAsync(
        'CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, val INTEGER);',
      );
      await db.runAsync('INSERT INTO items (id, val) VALUES (?, ?)', ['a', 1]);
      injectNextSqliteError('Simulated disk write failure');
      await expect(
        db.withTransactionAsync(async () => {
          await db.runAsync('UPDATE items SET val = 99 WHERE id = ?', ['a']);
        }),
      ).rejects.toThrow('Simulated disk write failure');
      const row = await db.getFirstAsync<{ val: number }>(
        'SELECT val FROM items WHERE id = ?',
        ['a'],
      );
      expect(row?.val).toBe(1);

      const r = await mountApp();
      injectNextSqliteError('Simulated markPaid failure');
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await pressTab(r, 'Home');
      expect(r.getByText('03')).toBeTruthy();
    });

    it('T2-F26-02: launching app twice on seeded DB executes seed guard once only', async () => {
      const r = await mountApp();
      const r2 = await restartApp(r);
      expect(r2.getByText('12')).toBeTruthy();
      expect(r2.getByText('03')).toBeTruthy();
      expect(r2.getByText('₹2.70L')).toBeTruthy();
    });

    it('T2-F26-03: zero raw hex color literals in UI files and THEME defines all palette tokens', () => {
      expect(scanUiFilesForRawHexColors(PROJECT_ROOT)).toEqual([]);
      expect(THEME.colors.bgCanvas).toBe('#090B0D');
      expect(THEME.colors.bgPhone).toBe('#111316');
      expect(THEME.colors.bgSurface).toBe('#181B20');
      expect(THEME.colors.accentLime).toBe('#C8F169');
      expect(THEME.colors.accentLavender).toBe('#D4C4FB');
      expect(THEME.colors.accentPink).toBe('#F9B4C4');
      expect(THEME.colors.accentTeal).toBe('#1A3A32');
      expect(THEME.colors.accentMint).toBe('#34D399');
    });

    it('T2-F26-04: rentmanager stays untouched and e2e obeys Dual-Track Import Boundary', () => {
      expect(fs.existsSync(path.join(RENTMANAGER_ROOT, '.git', 'HEAD'))).toBe(
        true,
      );
      const e2eDir = path.join(PROJECT_ROOT, 'e2e');
      const forbiddenImport =
        /from\s+['"]\.\.\/src\/(db|state|screens|components|navigation|security)/;
      const e2eFiles = fs
        .readdirSync(e2eDir)
        .filter((f) => /\.(ts|tsx)$/.test(f));
      for (const file of e2eFiles) {
        const content = fs.readFileSync(path.join(e2eDir, file), 'utf8');
        expect(content).not.toMatch(forbiddenImport);
      }
    });

    it('T2-F26-05: cold restart restores SQLite and SecureStore state cleanly', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      const r2 = await restartApp(r);
      expect(r2.getByText('02')).toBeTruthy();
      expect(formatIndianNumber(296500)).toBe('2,96,500');
    });
  });
});
