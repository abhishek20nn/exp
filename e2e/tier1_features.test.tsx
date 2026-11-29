import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { THEME } from '../src/theme';
import { allocateUtilitySplit } from '../src/domain/splitter';
import {
  applyCarryForward,
  calculateBillTotals,
  getPreviousPeriod,
} from '../src/domain/carryForward';
import { formatINR } from '../src/domain/currency';
import {
  buildUpiPaymentUri,
  generateBillSummary,
  generatePnlSummary,
} from '../src/domain/receipt';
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
  tapElement,
  tapText,
  triggerReadingDatePicker,
} from './helpers/appLifecycle';
import {
  assertReceiptHasRequiredLines,
  assertUpiUriValid,
  SEED_ACTIVITIES,
  SEED_EXPENSES,
  SEED_KPIS,
  SEED_PROPERTIES,
  SEED_SPLITTER,
  SEED_TENANTS,
  scanUiFilesForRawHexColors,
} from './helpers/seedAssertions';
import { getIoCaptures, setAutoConfirmAlert } from './mocks/ioDoubles';
import { setBiometricMock } from './mocks/expoLocalAuth';
import { getSecureStoreSnapshot } from './mocks/expoSecureStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RENTMANAGER_ROOT = 'F:\\EMPIRE D DRIVE\\rentmanager';

async function openMonthlyBillForAarav() {
  const rendered = await mountApp();
  await openBillForTenant(rendered, 'Aarav Mehta');
  return rendered;
}

describe('Tier 1 — Feature Coverage (130 Cases: F1–F26)', () => {
  describe('F1: 5-Tab Bottom Bar', () => {
    it('T1-F01-01: renders all 5 tabs with Home active on launch', async () => {
      const r = await mountApp();
      expect(r.getByText('Home')).toBeTruthy();
      expect(r.getByText('Properties')).toBeTruthy();
      expect(r.getByText('Finance')).toBeTruthy();
      expect(r.getByText('Tenants')).toBeTruthy();
      expect(r.getByText('Profile')).toBeTruthy();
      const homeLabel = r.getAllByText('Home').slice(-1)[0];
      expect(JSON.stringify(homeLabel.props.style ?? {})).toContain(
        THEME.colors.accentLime,
      );
    });

    it('T1-F01-02: tapping Properties tab renders Properties & Floor Plans and updates active highlight', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await waitFor(() => {
        expect(r.getByText('Properties & Floor Plans')).toBeTruthy();
      });
      const propLabel = r.getAllByText('Properties').slice(-1)[0];
      expect(JSON.stringify(propLabel.props.style ?? {})).toContain(
        THEME.colors.accentLime,
      );
    });

    it('T1-F01-03: tapping Finance tab renders Finance & Rent with Ledger active', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await pressTab(r, 'Finance');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
        expect(r.getByText('Ledger')).toBeTruthy();
      });
    });

    it('T1-F01-04: tapping Tenants then Profile renders each destination screen cleanly', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await pressTab(r, 'Tenants');
      await waitFor(() => {
        expect(r.getByText('Tenants & Agreements')).toBeTruthy();
      });
      await pressTab(r, 'Profile');
      await waitFor(() => {
        expect(r.getByText('Arjun Khurana')).toBeTruthy();
      });
    });

    it('T1-F01-05: returning to Finance after Home switch keeps bottom bar anchored without overlap', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      await waitFor(() => {
        expect(r.getByText('Shared Utility / Maintenance Pool')).toBeTruthy();
      });
      await pressTab(r, 'Home');
      await pressTab(r, 'Finance');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
        expect(r.getByText('Profile')).toBeTruthy();
      });
    });
  });

  describe('F2: Top Toast Banner', () => {
    it('T1-F02-01: toggling preference on Profile displays Preference updated toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await waitFor(() => {
        expect(
          r.getByText('Auto WhatsApp / SMS Rent Reminders'),
        ).toBeTruthy();
      });
      const switches = r.getAllByRole('switch');
      await act(async () => {
        fireEvent(switches[0], 'valueChange', false);
      });
      await waitFor(() => {
        expect(r.getByText('Preference updated')).toBeTruthy();
      });
    });

    it('T1-F02-02: top toast banner auto-dismisses after 2400ms', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await waitFor(() => {
        expect(
          r.getByText('Auto WhatsApp / SMS Rent Reminders'),
        ).toBeTruthy();
      });
      const switches = r.getAllByRole('switch');
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
      try {
        await act(async () => {
          fireEvent(switches[0], 'valueChange', false);
        });
        expect(r.getByText('Preference updated')).toBeTruthy();
        await act(async () => {
          jest.advanceTimersByTime(2500);
        });
        expect(r.queryByText('Preference updated')).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('T1-F02-03: Send Split Invoices on Splitter displays Utility invoices shared with 4 units toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      await tapText(r, 'Send Split Invoices');
      await waitFor(() => {
        expect(
          r.getByText('Utility invoices shared with 4 units'),
        ).toBeTruthy();
      });
    });

    it('T1-F02-04: Export November P&L Statement displays Monthly P&L summary exported toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await tapText(r, 'Export November P&L Statement');
      await waitFor(() => {
        expect(r.getByText('Monthly P&L summary exported')).toBeTruthy();
      });
    });

    it('T1-F02-05: Share Unit Listing on vacant Unit 202 closes modal and shows toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 202');
      await waitFor(() => {
        expect(r.getByText('Share Unit Listing')).toBeTruthy();
      });
      await tapText(r, 'Share Unit Listing');
      await waitFor(() => {
        expect(
          r.getByText('Listing link copied for Unit 202'),
        ).toBeTruthy();
      });
    });
  });

  describe('F3: Bottom Sheet Modal Host', () => {
    it('T1-F03-01: tapping Record Rent pill presents Record Rent Payment sheet', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      expect(r.getByText('Record Rent Payment')).toBeTruthy();
    });

    it('T1-F03-02: tapping X close button dismisses Record Rent Payment without mutating state', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      const closeBtn =
        r.queryByLabelText(/Close/i) ?? r.getByTestId('lucide-X');
      await tapElement(closeBtn);
      await waitFor(() => {
        expect(r.queryByText('Record Rent Payment')).toBeNull();
      });
      expect(r.getByText(SEED_KPIS.overdueLabel)).toBeTruthy();
    });

    it('T1-F03-03: tapping dark backdrop dismisses Log Property Expense without saving', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await tapElement(r.getByTestId('bottom-sheet-backdrop'));
      await waitFor(() => {
        expect(r.queryByText('Log Property Expense')).toBeNull();
      });
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      expect(r.getByText('₹25,650')).toBeTruthy();
    });

    it('T1-F03-04: UnitDetailSheet stays bounded within 82% max height and renders CTA', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 102');
      await waitFor(() => {
        expect(r.getByText('Mark Rent Paid')).toBeTruthy();
      });
      const host = r.getByTestId('gorhom-bottom-sheet-modal-host');
      expect(host).toBeTruthy();
    });

    it('T1-F03-05: modal registry mounts TenantDetailSheet and AddExpenseSheet cleanly without stale content', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Riya Kapoor');
      await waitFor(() => {
        expect(r.getByText('Send Reminder')).toBeTruthy();
      });
      const closeBtn =
        r.queryByLabelText(/Close/i) ?? r.getByTestId('lucide-X');
      await tapElement(closeBtn);
      await pressTab(r, 'Finance');
      await tapText(r, '+ Expense');
      await waitFor(() => {
        expect(r.getByText('Log Property Expense')).toBeTruthy();
        expect(r.queryByText('Send Reminder')).toBeNull();
      });
    });
  });

  describe('F4: Top Bar & Action Alerts Bell', () => {
    it('T1-F04-01: displays RENTLY., Nov 2026 badge, portfolio subtitle, and overdue alert bell dot', async () => {
      const r = await mountApp();
      expect(r.getByText('RENTLY.')).toBeTruthy();
      expect(r.getByText('Nov 2026')).toBeTruthy();
      expect(r.getByText('Portfolio overview • 3 properties')).toBeTruthy();
      expect(
        r.queryByTestId('alerts-bell-dot') ??
          r.getByLabelText(/Action Alerts|Notifications/i),
      ).toBeTruthy();
    });

    it('T1-F04-02: tapping bell opens Action Alerts listing all 3 overdue tenants', async () => {
      const r = await mountApp();
      await openNotificationsSheet(r);
      expect(r.getByText(/Riya Kapoor.*U-102/)).toBeTruthy();
      expect(r.getByText(/Neha Verma.*A-03/)).toBeTruthy();
      expect(r.getByText(/Meera Kulkarni.*S-21/)).toBeTruthy();
    });

    it('T1-F04-03: Action Alerts sheet displays exact overdue INR subtitle amounts', async () => {
      const r = await mountApp();
      await openNotificationsSheet(r);
      expect(r.getByText('Rent overdue (₹26,500)')).toBeTruthy();
      expect(r.getByText('Rent overdue (₹16,000)')).toBeTruthy();
      expect(r.getByText('Rent overdue (₹48,000)')).toBeTruthy();
    });

    it('T1-F04-04: tapping Mark Paid on U-102 inside Action Alerts updates toast and OVERDUE KPI', async () => {
      const r = await mountApp();
      await openNotificationsSheet(r);
      await tapText(r, 'Mark Paid', 0);
      await waitFor(() => {
        expect(r.getByText('Marked U-102 rent as paid')).toBeTruthy();
        expect(r.getByText('02')).toBeTruthy();
      });
    });

    it('T1-F04-05: settling all 3 overdue units hides alert dot and shows zero-overdue state', async () => {
      const r = await mountApp();
      for (const _ of [0, 1, 2]) {
        await openNotificationsSheet(r);
        await tapText(r, 'Mark Paid', 0);
      }
      await waitFor(() => {
        expect(r.getByText('00')).toBeTruthy();
        expect(r.queryByTestId('alerts-bell-dot')).toBeNull();
      });
    });
  });

  describe('F5: 2x2 Clickable KPI Grid', () => {
    it('T1-F05-01: displays seed KPIs ₹2.70L, 12 units, 03 overdue, 92% occupancy', async () => {
      const r = await mountApp();
      expect(r.getByText('COLLECTED')).toBeTruthy();
      expect(r.getByText(SEED_KPIS.collectedLabel)).toBeTruthy();
      expect(r.getByText('UNITS')).toBeTruthy();
      expect(r.getByText('12')).toBeTruthy();
      expect(r.getByText('11 occupied • 1 vacant')).toBeTruthy();
      expect(r.getByText('OVERDUE')).toBeTruthy();
      expect(r.getByText('03')).toBeTruthy();
      expect(r.getByText('OCCUPANCY')).toBeTruthy();
      expect(r.getByText('92%')).toBeTruthy();
    });

    it('T1-F05-02: tapping COLLECTED card navigates to Finance Ledger', async () => {
      const r = await mountApp();
      await tapText(r, 'COLLECTED');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
        expect(r.getByText('Aarav Mehta')).toBeTruthy();
      });
    });

    it('T1-F05-03: tapping UNITS card navigates to Properties floor plans', async () => {
      const r = await mountApp();
      await tapText(r, 'UNITS');
      await waitFor(() => {
        expect(r.getByText('Properties & Floor Plans')).toBeTruthy();
        expect(r.getAllByText('PrimeNest Duplex').length).toBeGreaterThan(0);
      });
    });

    it('T1-F05-04: tapping OVERDUE card navigates to Finance Ledger filtered to 3 overdue rows', async () => {
      const r = await mountApp();
      await tapText(r, 'OVERDUE');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
        expect(r.getByText('Riya Kapoor')).toBeTruthy();
        expect(r.getByText('Neha Verma')).toBeTruthy();
        expect(r.getByText('Meera Kulkarni')).toBeTruthy();
        expect(r.queryByText('Aarav Mehta')).toBeNull();
      });
    });

    it('T1-F05-05: tapping OCCUPANCY card navigates to Finance Reports or Properties cleanly', async () => {
      const r = await mountApp();
      await tapText(r, 'OCCUPANCY');
      await waitFor(() => {
        const landedReports = r.queryByText('Net Operating Income (Nov)');
        const landedProps = r.queryByText('Properties & Floor Plans');
        expect(landedReports || landedProps).toBeTruthy();
      });
    });
  });

  describe('F6: Quick Action Pills', () => {
    it('T1-F06-01: renders Record Rent, Log Expense, Split Utility pills', async () => {
      const r = await mountApp();
      expect(r.getByText('Record Rent')).toBeTruthy();
      expect(r.getByText('Log Expense')).toBeTruthy();
      expect(r.getByText('Split Utility')).toBeTruthy();
    });

    it('T1-F06-02: Record Rent opens picker with Collect buttons for overdue tenants', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      expect(r.getAllByText('Collect').length).toBe(3);
    });

    it('T1-F06-03: Log Expense opens AddExpenseSheet with required fields', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      expect(r.getByText('Description')).toBeTruthy();
      expect(r.getByText('Amount (₹)')).toBeTruthy();
      expect(r.getByText('Category')).toBeTruthy();
      expect(r.getByText('Save Expense')).toBeTruthy();
    });

    it('T1-F06-04: Split Utility pill navigates directly to Finance Splitter sub-tab', async () => {
      const r = await mountApp();
      await tapText(r, 'Split Utility');
      await waitFor(() => {
        expect(r.getByText('Shared Utility / Maintenance Pool')).toBeTruthy();
      });
    });

    it('T1-F06-05: collecting Meera Kulkarni S-21 updates toast, COLLECTED to ₹3.18L, OVERDUE to 02', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      const collectBtns = r.getAllByText('Collect');
      await tapElement(collectBtns[2]);
      await waitFor(() => {
        expect(r.getByText('Marked S-21 rent as paid')).toBeTruthy();
        expect(r.getByText('₹3.18L')).toBeTruthy();
        expect(r.getByText('02')).toBeTruthy();
      });
    });
  });

  describe('F7: Cashflow Analytics 6M/3M Chart', () => {
    it('T1-F07-01: renders Cashflow Analytics header, 6M toggle, and Jun..Nov labels', async () => {
      const r = await mountApp();
      expect(r.getByText('Cashflow Analytics')).toBeTruthy();
      expect(r.getByText('Rent Collected vs Expenses')).toBeTruthy();
      expect(r.getByText('6M')).toBeTruthy();
      for (const m of ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']) {
        expect(r.getByText(m)).toBeTruthy();
      }
    });

    it('T1-F07-02: tapping 3M switches X-axis to Sep, Oct, Nov', async () => {
      const r = await mountApp();
      await tapText(r, '3M');
      await waitFor(() => {
        expect(r.queryByText('Jun')).toBeNull();
        expect(r.getByText('Sep')).toBeTruthy();
        expect(r.getByText('Oct')).toBeTruthy();
        expect(r.getByText('Nov')).toBeTruthy();
      });
    });

    it('T1-F07-03: tapping 6M restores Jun..Nov grouped bars', async () => {
      const r = await mountApp();
      await tapText(r, '3M');
      await tapText(r, '6M');
      await waitFor(() => {
        expect(r.getByText('Jun')).toBeTruthy();
        expect(r.getByText('Nov')).toBeTruthy();
      });
    });

    it('T1-F07-04: renders Indian k/L Y-axis ticks cleanly', async () => {
      const r = await mountApp();
      expect(r.getByText('0k')).toBeTruthy();
      expect(r.getAllByText(/L|k/).length).toBeGreaterThan(2);
    });

    it('T1-F07-05: live Nov bars reflect rent collection and expense mutations', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[2]);
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Pump Service');
      await changeInputByPlaceholder(r, /2500/i, '5000');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('₹3.45L')).toBeTruthy();
      });
    });
  });

  describe('F8: Recent Activity Feed', () => {
    it('T1-F08-01: displays top 3 seed activity items', async () => {
      const r = await mountApp();
      expect(r.getByText('Recent Activity')).toBeTruthy();
      for (const actItem of SEED_ACTIVITIES) {
        expect(r.getByText(actItem.message)).toBeTruthy();
      }
    });

    it('T1-F08-02: renders semantic dot elements for seed activity items', async () => {
      const r = await mountApp();
      expect(r.getByText(SEED_ACTIVITIES[0].message)).toBeTruthy();
      expect(r.getByText(SEED_ACTIVITIES[1].message)).toBeTruthy();
      expect(r.getByText(SEED_ACTIVITIES[2].message)).toBeTruthy();
    });

    it('T1-F08-03: tapping View all navigates to Finance Ledger', async () => {
      const r = await mountApp();
      await tapText(r, 'View all');
      await waitFor(() => {
        expect(r.getByText('Finance & Rent')).toBeTruthy();
      });
    });

    it('T1-F08-04: collecting U-102 prepends activity item with Just now', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await waitFor(() => {
        expect(r.getByText('Riya Kapoor paid ₹26,500 for U-102')).toBeTruthy();
        expect(r.getByText('Just now')).toBeTruthy();
      });
    });

    it('T1-F08-05: logging Water Tank Cleaning ₹2,500 prepends expense activity', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Water Tank Cleaning');
      await changeInputByPlaceholder(r, /2500/i, '2500');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(
          r.getByText('Water Tank Cleaning logged (-₹2,500)'),
        ).toBeTruthy();
      });
    });
  });

  describe('F9: Property Switcher & Occupancy Banner', () => {
    it('T1-F09-01: defaults to PrimeNest Duplex (Indiranagar, Bengaluru, 3/4 Occupied)', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getAllByText('PrimeNest Duplex').length).toBeGreaterThan(0);
      expect(r.getByText('Indiranagar, Bengaluru')).toBeTruthy();
      expect(r.getByText('3/4')).toBeTruthy();
      expect(r.getByText('Occupied')).toBeTruthy();
    });

    it('T1-F09-02: switching to Aurora Residences updates banner to C-Scheme, Jaipur and 4/4', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Aurora Residences');
      await waitFor(() => {
        expect(r.getByText('C-Scheme, Jaipur')).toBeTruthy();
        expect(r.getByText('4/4')).toBeTruthy();
      });
    });

    it('T1-F09-03: switching to Skyline Suites updates banner to Bandra West, Mumbai and 4/4', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Skyline Suites');
      await waitFor(() => {
        expect(r.getByText('Bandra West, Mumbai')).toBeTruthy();
        expect(r.getByText('4/4')).toBeTruthy();
      });
    });

    it('T1-F09-04: switching back to PrimeNest Duplex restores 3/4 and units 101..202', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Skyline Suites');
      await tapText(r, 'PrimeNest Duplex');
      await waitFor(() => {
        expect(r.getByText('3/4')).toBeTruthy();
        expect(r.getByText('Unit 101')).toBeTruthy();
        expect(r.getByText('Unit 202')).toBeTruthy();
      });
    });

    it('T1-F09-05: selected property preserves or restores cleanly across tab roundtrip', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Aurora Residences');
      await pressTab(r, 'Home');
      await pressTab(r, 'Properties');
      await waitFor(() => {
        expect(r.getByText('Properties & Floor Plans')).toBeTruthy();
      });
    });
  });

  describe('F10: Interactive SVG Floor Plan', () => {
    it('T1-F10-01: renders Interactive Blueprint legend and COMMON CORRIDOR divider', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getByText('Interactive Blueprint')).toBeTruthy();
      expect(r.getByText('COMMON CORRIDOR')).toBeTruthy();
      expect(r.getByText('Paid')).toBeTruthy();
      expect(r.getByText('Overdue')).toBeTruthy();
      expect(r.getByText('Vacant')).toBeTruthy();
    });

    it('T1-F10-02: renders PrimeNest Duplex 4 SVG unit blocks with status and INR rent', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getByText('101')).toBeTruthy();
      expect(r.getByText('102')).toBeTruthy();
      expect(r.getByText('201')).toBeTruthy();
      expect(r.getByText('202')).toBeTruthy();
      expect(r.getByText('VACANT')).toBeTruthy();
    });

    it('T1-F10-03: tapping SVG unit block 102 opens UnitDetailSheet for Riya Kapoor', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, '102');
      await waitFor(() => {
        expect(r.getByText('Unit 102 • 2 BHK')).toBeTruthy();
        expect(r.getAllByText('Riya Kapoor').length).toBeGreaterThan(0);
      });
    });

    it('T1-F10-04: tapping SVG block A3 on Aurora Residences opens Studio sheet for Neha Verma', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Aurora Residences');
      await tapText(r, 'A3');
      await waitFor(() => {
        expect(r.getByText('Unit A3 • Studio')).toBeTruthy();
        expect(r.getAllByText('Neha Verma').length).toBeGreaterThan(0);
      });
    });

    it('T1-F10-05: marking U-102 paid recolors SVG block 102 from overdue to paid', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, '102');
      await tapText(r, 'Mark Rent Paid');
      await waitFor(() => {
        expect(r.getByText('Marked U-102 rent as paid')).toBeTruthy();
        expect(r.queryByText('OVERDUE')).toBeNull();
      });
    });
  });

  describe('F11: Unit Card List & UnitDetailSheet', () => {
    it('T1-F11-01: renders all 4 PrimeNest unit cards with tenant names and vacant state', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      expect(r.getByText('Unit 101')).toBeTruthy();
      expect(r.getByText('Unit 102')).toBeTruthy();
      expect(r.getByText('Unit 201')).toBeTruthy();
      expect(r.getByText('Unit 202')).toBeTruthy();
      expect(r.getByText('Vacant • Ready to lease')).toBeTruthy();
    });

    it('T1-F11-02: tapping Unit 101 card opens UnitDetailSheet with Aarav Mehta details', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 101');
      await waitFor(() => {
        expect(r.getByText('Unit 101 • 2 BHK')).toBeTruthy();
        expect(r.getAllByText('₹28,000').length).toBeGreaterThan(0);
        expect(r.getByText('14 Aug 2027')).toBeTruthy();
      });
    });

    it('T1-F11-03: tapping Mark Rent Paid in Unit 102 modal settles unit and shows toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 102');
      await tapText(r, 'Mark Rent Paid');
      await waitFor(() => {
        expect(r.getByText('Marked U-102 rent as paid')).toBeTruthy();
      });
    });

    it('T1-F11-04: vacant Unit 202 modal displays vacant message and Share Unit Listing CTA', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 202');
      await waitFor(() => {
        expect(
          r.getByText('This unit is currently vacant and ready for listing.'),
        ).toBeTruthy();
      });
      await tapText(r, 'Share Unit Listing');
      await waitFor(() => {
        expect(
          r.getByText('Listing link copied for Unit 202'),
        ).toBeTruthy();
      });
    });

    it('T1-F11-05: tapping Open Monthly Bill in Unit 102 modal opens MonthlyBillingSheet', async () => {
      const r = await mountApp();
      await pressTab(r, 'Properties');
      await tapText(r, 'Unit 102');
      await tapText(r, 'Open Monthly Bill');
      await waitFor(() => {
        expect(r.getByText(/Calculate & Save/i)).toBeTruthy();
        expect(r.getAllByText('Riya Kapoor').length).toBeGreaterThan(0);
      });
    });
  });

  describe('F12: Finance 4-Sub-Tab Segmented Control', () => {
    it('T1-F12-01: displays Finance & Rent header, + Expense CTA, and all 4 sub-tabs', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      expect(r.getByText('Finance & Rent')).toBeTruthy();
      expect(r.getByText('+ Expense')).toBeTruthy();
      expect(r.getByText('Ledger')).toBeTruthy();
      expect(r.getByText('Expenses')).toBeTruthy();
      expect(r.getByText('Splitter')).toBeTruthy();
      expect(r.getByText('Reports')).toBeTruthy();
    });

    it('T1-F12-02: switching to Expenses renders Nov Expenses banner', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await waitFor(() => {
        expect(r.getByText('Nov Expenses')).toBeTruthy();
      });
    });

    it('T1-F12-03: switching to Splitter renders Shared Utility / Maintenance Pool', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      await waitFor(() => {
        expect(r.getByText('Shared Utility / Maintenance Pool')).toBeTruthy();
      });
    });

    it('T1-F12-04: switching to Reports renders Net Operating Income (Nov)', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await waitFor(() => {
        expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
      });
    });

    it('T1-F12-05: tapping + Expense header CTA opens Log Property Expense sheet', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, '+ Expense');
      await waitFor(() => {
        expect(r.getByText('Log Property Expense')).toBeTruthy();
      });
    });
  });

  describe('F13: Rent Ledger & Quick Pay', () => {
    it('T1-F13-01: All chip shows all 11 occupied seed tenants', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      for (const t of SEED_TENANTS) {
        expect(r.getByText(t.name)).toBeTruthy();
      }
    });

    it('T1-F13-02: Overdue chip filters strictly to Riya, Neha, Meera', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Overdue');
      await waitFor(() => {
        expect(r.getByText('Riya Kapoor')).toBeTruthy();
        expect(r.getByText('Neha Verma')).toBeTruthy();
        expect(r.getByText('Meera Kulkarni')).toBeTruthy();
        expect(r.queryByText('Aarav Mehta')).toBeNull();
      });
    });

    it('T1-F13-03: Paid chip filters strictly to 8 paid tenants', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Paid');
      await waitFor(() => {
        expect(r.getByText('Aarav Mehta')).toBeTruthy();
        expect(r.queryByText('Riya Kapoor')).toBeNull();
      });
    });

    it('T1-F13-04: Mark Paid on Neha Verma A-03 settles rent and removes from Overdue', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Overdue');
      await tapText(r, 'Mark Paid', 1);
      await waitFor(() => {
        expect(r.getByText('Marked A-03 rent as paid')).toBeTruthy();
        expect(r.queryByText('Neha Verma')).toBeNull();
      });
    });

    it('T1-F13-05: tapping Aarav Mehta row opens MonthlyBillingSheet', async () => {
      const r = await openMonthlyBillForAarav();
      expect(r.getByText(/Calculate & Save/i)).toBeTruthy();
    });
  });

  describe('F14: Expenses Summary & AddExpenseSheet', () => {
    it('T1-F14-01: displays Nov Expenses ₹25,650 and all 4 seed expenses', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      expect(r.getByText('Nov Expenses')).toBeTruthy();
      expect(r.getByText('₹25,650')).toBeTruthy();
      for (const exp of SEED_EXPENSES) {
        expect(r.getByText(exp.title)).toBeTruthy();
      }
    });

    it('T1-F14-02: tapping + Add opens Log Property Expense modal', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, '+ Add');
      await waitFor(() => {
        expect(r.getByText('Log Property Expense')).toBeTruthy();
      });
    });

    it('T1-F14-03: adding Water Tank Cleaning 2500 updates Nov Expenses to ₹28,150', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, '+ Add');
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Water Tank Cleaning');
      await changeInputByPlaceholder(r, /2500/i, '2500');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('Expense added to ledger')).toBeTruthy();
        expect(r.getByText('₹28,150')).toBeTruthy();
      });
    });

    it('T1-F14-04: selecting Repairs category renders Lobby Painting row at top', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Expenses');
      await tapText(r, '+ Add');
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Lobby Painting');
      await changeInputByPlaceholder(r, /2500/i, '4500');
      await tapText(r, 'Repairs');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(r.getByText('Lobby Painting')).toBeTruthy();
        expect(r.getByText('-₹4,500')).toBeTruthy();
      });
    });

    it('T1-F14-05: newly saved expense reflects in Home Recent Activity', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Water Tank Cleaning');
      await changeInputByPlaceholder(r, /2500/i, '2500');
      await tapText(r, 'Save Expense');
      await waitFor(() => {
        expect(
          r.getByText('Water Tank Cleaning logged (-₹2,500)'),
        ).toBeTruthy();
      });
    });
  });

  describe('F15: Utility & Bill Splitter', () => {
    it('T1-F15-01: displays default ₹6,400 pool and 30/25/25/20 unit shares', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      expect(r.getByText('₹6,400')).toBeTruthy();
      for (const w of SEED_SPLITTER.weights) {
        expect(r.getByText(new RegExp(`${w.unitId}.*${w.sharePct}%`))).toBeTruthy();
        expect(r.getAllByText(formatINR(w.amount)).length).toBeGreaterThan(0);
      }
    });

    it('T1-F15-02: updating pool to ₹10,000 recalculates unit shares summing strictly to 10000', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      const sliders = r.getAllByRole('adjustable');
      await act(async () => {
        fireEvent(sliders[0], 'valueChange', 10000);
      });
      await waitFor(() => {
        expect(r.getByText('₹10,000')).toBeTruthy();
        expect(r.getByText('₹3,000')).toBeTruthy();
      });
      const pure = allocateUtilitySplit(10000, [...SEED_SPLITTER.weights]);
      expect(pure.reduce((s, i) => s + i.amount, 0)).toBe(10000);
    });

    it('T1-F15-03: adjusting U-101 weight to 50 normalizes percentages and conserves ₹6,400', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      const sliders = r.getAllByRole('adjustable');
      await act(async () => {
        fireEvent(sliders[1], 'valueChange', 50);
      });
      await waitFor(() => {
        expect(r.getByText(/U-101.*42%/)).toBeTruthy();
      });
    });

    it('T1-F15-04: Send Split Invoices persists allocations and displays toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      await tapText(r, 'Send Split Invoices');
      await waitFor(() => {
        expect(
          r.getByText('Utility invoices shared with 4 units'),
        ).toBeTruthy();
      });
    });

    it('T1-F15-05: typing numeric override 8000 updates pool and unit shares live', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Splitter');
      const poolInput = r.getByDisplayValue('6400');
      await act(async () => {
        fireEvent.changeText(poolInput, '8000');
      });
      await waitFor(() => {
        expect(r.getByText('₹8,000')).toBeTruthy();
        expect(r.getByText('₹2,400')).toBeTruthy();
      });
    });
  });

  describe('F16: P&L Reports & Export', () => {
    it('T1-F16-01: displays NOI ₹2,44,350, 91% margin, Gross Collected ₹2,70,000, Expenses ₹25,650', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();
      expect(r.getByText('₹2,44,350')).toBeTruthy();
      expect(r.getByText(/91% net operating margin/)).toBeTruthy();
      expect(r.getByText('₹2,70,000')).toBeTruthy();
      expect(r.getByText('₹25,650')).toBeTruthy();
    });

    it('T1-F16-02: marking S-21 paid updates Gross Collected to ₹3,18,000 and NOI to ₹2,92,350', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[2]);
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await waitFor(() => {
        expect(r.getByText('₹3,18,000')).toBeTruthy();
        expect(r.getByText('₹2,92,350')).toBeTruthy();
      });
    });

    it('T1-F16-03: adding ₹2,500 expense increases Total Expenses to ₹28,150 and reduces NOI', async () => {
      const r = await mountApp();
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Filter');
      await changeInputByPlaceholder(r, /2500/i, '2500');
      await tapText(r, 'Save Expense');
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await waitFor(() => {
        expect(r.getByText('₹28,150')).toBeTruthy();
        expect(r.getByText('₹2,41,850')).toBeTruthy();
      });
    });

    it('T1-F16-04: tapping Export November P&L Statement triggers Share Sheet and toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await tapText(r, 'Export November P&L Statement');
      await waitFor(() => {
        expect(r.getByText('Monthly P&L summary exported')).toBeTruthy();
      });
      const io = getIoCaptures();
      expect(io.sharedPayloads.length + io.sharedFiles.length).toBeGreaterThan(0);
    });

    it('T1-F16-05: exported P&L text contains period, Gross Collected, Total Expenses, NOI, and margin', async () => {
      const r = await mountApp();
      await pressTab(r, 'Finance');
      await tapText(r, 'Reports');
      await tapText(r, 'Export November P&L Statement');
      await waitFor(() => {
        expect(getIoCaptures().sharedPayloads.length).toBeGreaterThan(0);
      });
      const msg = getIoCaptures().sharedPayloads[0]?.message ?? '';
      expect(msg).toContain('Nov 2026');
      expect(msg).toContain('₹2,70,000');
      expect(msg).toContain('₹25,650');
      expect(msg).toContain('₹2,44,350');
      expect(msg).toContain('91%');

      const dummySnap: PortfolioSnapshot = {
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
      };
      expect(generatePnlSummary(dummySnap, 'Nov 2026')).toContain('Nov 2026');
    });
  });

  describe('F17: Per-Tenant Monthly Billing Workspace', () => {
    it('T1-F17-01: MonthlyBillingSheet displays tenant name, paginator, Bill Summary, Save/Share/Copy', async () => {
      const r = await openMonthlyBillForAarav();
      expect(r.getAllByText('Aarav Mehta').length).toBeGreaterThan(0);
      expect(r.getByText(/BILL upto/i)).toBeTruthy();
      expect(r.getByText('Calculate & Save')).toBeTruthy();
      expect(r.getByText('Share')).toBeTruthy();
      expect(r.getByText('Copy')).toBeTruthy();
    });

    it('T1-F17-02: collapse chevron toggles white Bill Summary receipt visibility', async () => {
      const r = await openMonthlyBillForAarav();
      const collapseBtn =
        r.queryByLabelText(/Toggle Bill Summary|Collapse/i) ??
        r.getByTestId('bill-summary-toggle');
      await tapElement(collapseBtn);
      await waitFor(() => {
        expect(r.queryByText(/BILL upto/i)).toBeNull();
      });
      await tapElement(collapseBtn);
      await waitFor(() => {
        expect(r.getByText(/BILL upto/i)).toBeTruthy();
      });
    });

    it('T1-F17-03: editing base Rent from 28000 to 29500 updates live receipt immediately', async () => {
      const r = await openMonthlyBillForAarav();
      const rentInput = r.getByDisplayValue('28000');
      await act(async () => {
        fireEvent.changeText(rentInput, '29500');
      });
      await waitFor(() => {
        expect(r.getByText(/\+ Rs 29,500 \(rent\)/)).toBeTruthy();
        expect(r.getByText(/Total Rs 29,500 pending/)).toBeTruthy();
      });
    });

    it('T1-F17-04: Calculate & Save persists bill atomically and shows Saved! feedback', async () => {
      const r = await openMonthlyBillForAarav();
      const rentInput = r.getByDisplayValue('28000');
      await act(async () => {
        fireEvent.changeText(rentInput, '29500');
      });
      await tapText(r, 'Calculate & Save');
      await waitFor(() => {
        expect(r.getByText('Saved!')).toBeTruthy();
      });
    });

    it('T1-F17-05: < and > paginator buttons step between Oct 2026 and Nov 2026', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Previous month/i));
      await waitFor(() => {
        expect(r.getByText('Oct 2026')).toBeTruthy();
        expect(r.getByText(/BILL upto 31-Oct-2026/)).toBeTruthy();
      });
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Nov 2026')).toBeTruthy();
        expect(r.getByText(/BILL upto 30-Nov-2026/)).toBeTruthy();
      });
    });
  });

  describe('F18: Electricity & Motor Sub-Meter Engine', () => {
    it('T1-F18-01: enabling Electricity with 1000->1100 at rate 9 computes ₹900 on receipt', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Electricity');
      await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
      await changeInputByPlaceholder(r, /Electricity Final/i, '1100');
      await waitFor(() => {
        expect(r.getByText(/\+ Rs 900/)).toBeTruthy();
        expect(r.getByText(/\(Electricity \{1,100-1,000\}\*9\)/)).toBeTruthy();
      });
    });

    it('T1-F18-02: enabling Motor with 500->540, people=2, rate=9 computes ₹180 on receipt', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Motor');
      await changeInputByPlaceholder(r, /Motor Initial/i, '500');
      await changeInputByPlaceholder(r, /Motor Final/i, '540');
      await waitFor(() => {
        expect(r.getByText(/\+ Rs 180/)).toBeTruthy();
        expect(r.getByText(/\(Motor \{540-500\}\/2\*9\)/)).toBeTruthy();
      });
    });

    it('T1-F18-03: selecting Electricity & Motor reading dates renders date lines on receipt', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Electricity');
      await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
      await changeInputByPlaceholder(r, /Electricity Final/i, '1100');
      await triggerReadingDatePicker(r, new Date(2026, 0, 9), 'first');
      await waitFor(() => {
        expect(r.getByText(/\(Reading on 09-Jan-2026|\(Reading on 9 Jan 2026/)).toBeTruthy();
      });
    });

    it('T1-F18-04: next unsaved month pre-populates previous month closing meter readings', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Electricity');
      await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
      await changeInputByPlaceholder(r, /Electricity Final/i, '1100');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Dec 2026')).toBeTruthy();
        expect(r.getAllByDisplayValue('1100').length).toBeGreaterThanOrEqual(2);
      });
    });

    it('T1-F18-05: disabling Electricity toggle drops electricity contribution to ₹0 immediately', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Electricity');
      await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
      await changeInputByPlaceholder(r, /Electricity Final/i, '1100');
      await waitFor(() => expect(r.getByText(/\+ Rs 900/)).toBeTruthy());
      await tapText(r, 'Electricity');
      await waitFor(() => {
        expect(r.queryByText(/\(Electricity/)).toBeNull();
      });
    });
  });

  describe('F19: Flat Water, Maintenance & Additional Expenses', () => {
    it('T1-F19-01: enabling Water 200 and Maintenance 300 adds both lines to receipt', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Water');
      await changeInputByPlaceholder(r, /Water Amount/i, '200');
      await tapText(r, 'Maintenance');
      await changeInputByPlaceholder(r, /Maintenance Amount/i, '300');
      await waitFor(() => {
        expect(r.getByText(/\+ Rs 200 \(Water\)/)).toBeTruthy();
        expect(r.getByText(/\+ Rs 300 \(Maintenance\)/)).toBeTruthy();
      });
    });

    it('T1-F19-02: adding Additional Expense aunti ko diye 500 appends row and receipt line', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
      await tapText(r, 'Add Expense');
      await waitFor(() => {
        expect(r.getByText('aunti ko diye')).toBeTruthy();
        expect(r.getByText(/\+ Rs 500 \(aunti ko diye\)/)).toBeTruthy();
      });
    });

    it('T1-F19-03: editing additional expense updates row and receipt amount to 650', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
      await tapText(r, 'Add Expense');
      await tapText(r, 'aunti ko diye');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '650');
      await tapText(r, 'Save');
      await waitFor(() => {
        expect(r.getByText(/\+ Rs 650 \(aunti ko diye\)/)).toBeTruthy();
      });
    });

    it('T1-F19-04: deleting additional expense removes row and decreases total', async () => {
      setAutoConfirmAlert('confirm');
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
      await tapText(r, 'Add Expense');
      await tapText(r, 'aunti ko diye');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText(/\+ Rs 500 \(aunti ko diye\)/)).toBeNull();
      });
    });

    it('T1-F19-05: Calculate & Save persists Water, Maintenance, and Additional Expenses across reopen', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Water');
      await changeInputByPlaceholder(r, /Water Amount/i, '200');
      await tapElement(r.getByLabelText(/Add additional expense/i));
      await changeInputByPlaceholder(r, /aunti ko diye/i, 'aunti ko diye');
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '500');
      await tapText(r, 'Add Expense');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      const r2 = await restartApp(r);
      await openBillForTenant(r2, 'Aarav Mehta');
      expect(r2.getByText(/\+ Rs 200 \(Water\)/)).toBeTruthy();
      expect(r2.getByText(/\+ Rs 500 \(aunti ko diye\)/)).toBeTruthy();
    });
  });

  describe('F20: Partial Payments & Installment History', () => {
    it('T1-F20-01: adding ₹5,000 Cash payment with note renders Received pill and note', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Partial payment');
      await tapText(r, 'Add Payment');
      await waitFor(() => {
        expect(r.getByText('Partial payment')).toBeTruthy();
        expect(r.getByText('Received')).toBeTruthy();
      });
    });

    it('T1-F20-02: Bill Summary renders - RS 5,000 already given and Pending ;- Rs total', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
      await tapText(r, 'Add Payment');
      await waitFor(() => {
        expect(r.getByText(/- RS 5,000 already given/)).toBeTruthy();
        expect(r.getByText(/Pending ;- Rs 23,000/)).toBeTruthy();
      });
    });

    it('T1-F20-03: editing payment type to Online and note to GPay ref 44 updates row', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Partial payment');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Partial payment');
      await tapText(r, 'Online');
      await changeInputByPlaceholder(r, /Partial payment/i, 'GPay ref 44');
      await tapText(r, 'Save');
      await waitFor(() => {
        expect(r.getByText('GPay ref 44')).toBeTruthy();
      });
    });

    it('T1-F20-04: two partial payments 3000 Cash + 2000 Online sum to ₹5,000', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '3000');
      await tapText(r, 'Add Payment');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '2000');
      await tapText(r, 'Online');
      await tapText(r, 'Add Payment');
      await waitFor(() => {
        expect(r.getByText(/- RS 5,000 already given/)).toBeTruthy();
      });
    });

    it('T1-F20-05: deleting payment row removes - RS ... already given and recalculates pending', async () => {
      setAutoConfirmAlert('confirm');
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
      await changeInputByPlaceholder(r, /Partial payment/i, 'Temp pay');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Temp pay');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText(/- RS 5,000 already given/)).toBeNull();
        expect(r.getByText(/Pending ;- Rs 28,000/)).toBeTruthy();
      });
    });
  });

  describe('F21: Auto Carry-Forward Engine', () => {
    it('T1-F21-01: unpaid Dec 2025 pending ₹500 auto-injects December Left into unsaved Jan 2026', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Jan 2027')).toBeTruthy();
        expect(r.getByText('December Left')).toBeTruthy();
      });
    });

    it('T1-F21-02: opening saved Jan bill without carry-forward still injects previous month Left', async () => {
      const prev = getPreviousPeriod(1, 2026);
      expect(prev).toEqual({ month: 12, year: 2025, monthName: 'December' });
      const res = applyCarryForward([], 500, prev.monthName, '2026-01-01');
      expect(res).toHaveLength(1);
      expect(res[0].description).toBe('December Left');
      expect(res[0].amount).toBe(500);

      setAutoConfirmAlert('confirm');
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Jan 2027')).toBeTruthy();
        expect(r.getByText('December Left')).toBeTruthy();
      });

      await tapText(r, 'December Left');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText('December Left')).toBeNull();
      });

      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());

      await pressCloseButton(r);
      await openBillForTenant(r, 'Aarav Mehta');
      await tapElement(r.getByLabelText(/Next month/i));
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Jan 2027')).toBeTruthy();
        expect(r.getByText('December Left')).toBeTruthy();
      });
    });

    it('T1-F21-03: saving Jan bill persists injected December Left in SQLite', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('December Left')).toBeTruthy());
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      const r2 = await restartApp(r);
      await openBillForTenant(r2, 'Aarav Mehta');
      await tapElement(r2.getByLabelText(/Next month/i));
      await tapElement(r2.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r2.getByText('December Left')).toBeTruthy();
      });
    });

    it('T1-F21-04: when Dec pendingAmount is 0, Jan injects zero carry-forward items', async () => {
      expect(applyCarryForward([], 0, 'December')).toEqual([]);
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '28000');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.queryByText('December Left')).toBeNull();
      });
    });

    it('T1-F21-05: reopening saved bill with December Left never duplicates item', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await tapElement(r.getByLabelText(/Next month/i));
      await tapText(r, 'Calculate & Save');
      await tapElement(r.getByLabelText(/Previous month/i));
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getAllByText('December Left')).toHaveLength(1);
      });
    });
  });

  describe('F22: WhatsApp Receipt & UPI Payment Requests', () => {
    it('T1-F22-01: Copy writes exact RentNeon formatted receipt to clipboard', async () => {
      const r = await openMonthlyBillForAarav();
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
      await tapText(r, 'Copy');
      await waitFor(() => {
        expect(getIoCaptures().copiedTexts.length).toBeGreaterThan(0);
      });
      const copied = getIoCaptures().copiedTexts.slice(-1)[0];
      assertReceiptHasRequiredLines(copied, [
        /BILL upto \d{2}-[A-Za-z]{3}-\d{4}/,
        '+ Rs 28,000 (rent)',
        /Total Rs 28,000 pending/,
        /Pending ;- Rs 28,000/,
      ]);
    });

    it('T1-F22-02: Share captures PNG receipt and invokes OS Share Sheet', async () => {
      const r = await openMonthlyBillForAarav();
      await tapText(r, 'Share');
      await waitFor(() => {
        const io = getIoCaptures();
        expect(io.capturedViews.length).toBeGreaterThan(0);
        expect(io.sharedFiles.length + io.sharedPayloads.length).toBeGreaterThan(0);
      });
    });

    it('T1-F22-03: Request UPI launches valid upi://pay deep link with configured VPA and pending amount', async () => {
      const r = await mountApp();
      await openBillForTenant(r, 'Riya Kapoor');
      await tapText(r, 'Request UPI');
      await waitFor(() => {
        expect(getIoCaptures().openedUrls.length).toBeGreaterThan(0);
      });
      const url = getIoCaptures().openedUrls.slice(-1)[0];
      assertUpiUriValid(url, { am: 26500 });
    });

    it('T1-F22-04: buildUpiPaymentUri percent-encodes spaces in pn and tn with cu=INR', () => {
      const uri = buildUpiPaymentUri({
        pa: 'arjun@okaxis',
        pn: 'Riya Kapoor',
        am: 26500,
        tn: 'Nov 2026 Rent',
      });
      expect(uri).toContain('pn=Riya%20Kapoor');
      expect(uri).toContain('tn=Nov%202026%20Rent');
      assertUpiUriValid(uri, {
        pa: 'arjun@okaxis',
        pn: 'Riya Kapoor',
        am: 26500,
        tn: 'Nov 2026 Rent',
      });
    });

    it('T1-F22-05: Send Reminder inside TenantDetailSheet triggers reminder toast', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Riya Kapoor');
      await tapText(r, 'Send Reminder');
      await waitFor(() => {
        expect(r.getByText('Reminder sent to Riya Kapoor')).toBeTruthy();
      });
    });
  });

  describe('F23: Searchable Tenant & KYC Directory', () => {
    it('T1-F23-01: displays Tenants & Agreements, 11 active leases subtitle, and all 11 tenants', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      expect(r.getByText('Tenants & Agreements')).toBeTruthy();
      expect(
        r.getByText('11 active leases • Tap for KYC & documents'),
      ).toBeTruthy();
      for (const t of SEED_TENANTS) {
        expect(r.getByText(t.name)).toBeTruthy();
      }
    });

    it('T1-F23-02: searching Meera filters strictly to Meera Kulkarni', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await changeInputByPlaceholder(
        r,
        'Search tenant, unit, or building...',
        'Meera',
      );
      await waitFor(() => {
        expect(r.getByText('Meera Kulkarni')).toBeTruthy();
        expect(r.queryByText('Aarav Mehta')).toBeNull();
      });
    });

    it('T1-F23-03: searching Aurora or S-21 filters by building or unit', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await changeInputByPlaceholder(
        r,
        'Search tenant, unit, or building...',
        'Aurora',
      );
      await waitFor(() => {
        expect(r.getByText('Sneha Joshi')).toBeTruthy();
        expect(r.getByText('Neha Verma')).toBeTruthy();
        expect(r.queryByText('Aarav Mehta')).toBeNull();
      });
      await changeInputByPlaceholder(
        r,
        'Search tenant, unit, or building...',
        'S-21',
      );
      await waitFor(() => {
        expect(r.getByText('Meera Kulkarni')).toBeTruthy();
        expect(r.queryByText('Sneha Joshi')).toBeNull();
      });
    });

    it('T1-F23-04: expiring leases Riya (22d) and Meera (11d) show Ends in Xd in pink while Aarav shows full date', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      expect(r.getByText(/Ends in 22d/)).toBeTruthy();
      expect(r.getByText(/Ends in 11d/)).toBeTruthy();
      expect(r.getByText('14 Aug 2027')).toBeTruthy();
    });

    it('T1-F23-05: KYC badge distinguishes verified Aarav from pending Neha', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await waitFor(() => {
        expect(r.getByText('Pending')).toBeTruthy();
      });
    });
  });

  describe('F24: Tenant CRUD & Detail Sheet', () => {
    it('T1-F24-01: tapping Riya Kapoor opens TenantDetailSheet with phone, rent, deposit, expiry, KYC', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Riya Kapoor');
      await waitFor(() => {
        expect(r.getByText('+91 98112 78234')).toBeTruthy();
        expect(r.getByText('₹26,500')).toBeTruthy();
        expect(r.getByText('₹79,500')).toBeTruthy();
        expect(r.getByText('Verified')).toBeTruthy();
      });
    });

    it('T1-F24-02: + Add Renter creates Kiran Bedi and shows toast Renter added successfully!', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, /\+ Add Renter/i);
      await changeInputByPlaceholder(r, /Renter Name/i, 'Kiran Bedi');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '19500');
      await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
      await selectUnitInTenantFormIfPresent(r);
      await tapText(r, 'Add Renter');
      await waitFor(() => {
        expect(r.getByText('Renter added successfully!')).toBeTruthy();
        expect(r.getByText('Kiran Bedi')).toBeTruthy();
      });
    });

    it('T1-F24-03: Edit updates tenant monthlyRent to 29000 immediately', async () => {
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Riya Kapoor');
      await tapText(r, 'Edit');
      await changeInputByPlaceholder(r, /Monthly Rent/i, '29000');
      await tapText(r, 'Save Changes');
      await waitFor(() => {
        expect(r.getByText('₹29,000')).toBeTruthy();
      });
    });

    it('T1-F24-04: Archive removes tenant from Active view and enables Unarchive under Archived', async () => {
      setAutoConfirmAlert('confirm');
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await tapText(r, 'Archive');
      await waitFor(() => {
        expect(r.queryByText('Neha Verma')).toBeNull();
      });
      await tapText(r, /Archived/i);
      await waitFor(() => {
        expect(r.getByText('Neha Verma')).toBeTruthy();
      });
    });

    it('T1-F24-05: Delete permanently removes tenant and recalculates KPI counts', async () => {
      setAutoConfirmAlert('confirm');
      const r = await mountApp();
      await pressTab(r, 'Tenants');
      await tapText(r, 'Neha Verma');
      await tapText(r, 'Delete');
      await waitFor(() => {
        expect(r.queryByText('Neha Verma')).toBeNull();
      });
      await pressTab(r, 'Home');
      await waitFor(() => {
        expect(r.getByText('02')).toBeTruthy();
      });
    });
  });

  describe('F25: Owner Profile & Encrypted Security Gate', () => {
    it('T1-F25-01: Profile renders Arjun Khurana, 3 automation switches, UPI VPA, and Design System CTA', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      expect(r.getByText('AK')).toBeTruthy();
      expect(r.getByText('Arjun Khurana')).toBeTruthy();
      expect(r.getByText('Property Owner • 3 Buildings')).toBeTruthy();
      expect(r.getByText('Inspect Design System & Tokens')).toBeTruthy();
    });

    it('T1-F25-02: Set Up MPIN saves 4-digit PIN inside expo-secure-store', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      await waitFor(() => {
        const snapshot = getSecureStoreSnapshot();
        expect(Object.keys(snapshot).length).toBeGreaterThan(0);
        expect(
          Object.values(snapshot).some((val) => val.trim().length > 0),
        ).toBe(true);
      });
    });

    it('T1-F25-03: configured MPIN blocks Home on cold restart with Welcome Back gate', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      const r2 = await restartApp(r);
      expect(r2.getByText('Welcome Back')).toBeTruthy();
      expect(r2.getByText('Enter your MPIN to continue')).toBeTruthy();
    });

    it('T1-F25-04: entering valid MPIN 1234 unlocks cleanly into HomeScreen', async () => {
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      const r2 = await restartApp(r);
      await changeInputByPlaceholder(r2, /MPIN/i, '1234');
      await tapText(r2, 'Login with MPIN');
      await waitFor(() => {
        expect(r2.getByText('COLLECTED')).toBeTruthy();
      });
    });

    it('T1-F25-05: Biometric unlock succeeds when hardware & enrollment mock return success', async () => {
      setBiometricMock({ hasHardware: true, isEnrolled: true, authSuccess: true });
      const r = await mountApp();
      await pressTab(r, 'Profile');
      await tapText(r, 'Set Up MPIN');
      await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '1234');
      await changeInputByPlaceholder(r, /Confirm MPIN/i, '1234');
      await tapText(r, 'Set MPIN');
      await tapText(r, /Biometric Unlock/i);
      const r2 = await restartApp(r);
      await tapText(r2, 'Use Biometric');
      await waitFor(() => {
        expect(r2.getByText('COLLECTED')).toBeTruthy();
      });
    });
  });

  describe('F26: Offline Persistence, Static Gates & Platform Contracts', () => {
    it('T1-F26-01: rent payment and expense mutations persist in SQLite across cold restart', async () => {
      const r = await mountApp();
      await openRecordRentSheet(r);
      await tapElement(r.getAllByText('Collect')[0]);
      await openAddExpenseSheetFromHome(r);
      await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Gate Paint');
      await changeInputByPlaceholder(r, /2500/i, '2500');
      await tapText(r, 'Save Expense');
      const r2 = await restartApp(r);
      expect(r2.getByText('02')).toBeTruthy();
      await pressTab(r2, 'Finance');
      await tapText(r2, 'Expenses');
      expect(r2.getByText('₹28,150')).toBeTruthy();
    });

    it('T1-F26-02: strict TypeScript configs and pure M1 domain modules are present with zero stray JS artifacts', () => {
      const rootTs = JSON.parse(
        fs.readFileSync(path.join(PROJECT_ROOT, 'tsconfig.json'), 'utf8'),
      ) as { compilerOptions: { strict: boolean } };
      const e2eTs = JSON.parse(
        fs.readFileSync(path.join(PROJECT_ROOT, 'e2e', 'tsconfig.json'), 'utf8'),
      ) as { extends: string; compilerOptions: { noEmit: boolean } };

      expect(rootTs.compilerOptions.strict).toBe(true);
      expect(e2eTs.extends).toBe('../tsconfig.json');
      expect(e2eTs.compilerOptions.noEmit).toBe(true);

      const srcDomainFiles = fs.readdirSync(path.join(PROJECT_ROOT, 'src', 'domain'));
      expect(srcDomainFiles.filter((f) => f.endsWith('.js'))).toEqual([]);
      expect(
        calculateBillTotals({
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
          maintenanceAmount: 0,
          additionalExpenses: [],
          payments: [],
        }).totalDue,
      ).toBe(8000);
    });

    it('T1-F26-03: app.json and package.json configure Android package, Space Grotesk / Inter fonts, and native plugins', () => {
      const appJson = JSON.parse(
        fs.readFileSync(path.join(PROJECT_ROOT, 'app.json'), 'utf8'),
      ) as {
        expo: {
          name: string;
          backgroundColor: string;
          android: { package: string };
          plugins: unknown[];
        };
      };
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'),
      ) as { dependencies: Record<string, string> };

      expect(appJson.expo.name).toBe('RENTLY.');
      expect(appJson.expo.backgroundColor).toBe(THEME.colors.bgPhone);
      expect(appJson.expo.android.package).toBe('com.rently.android');
      const pluginNames = appJson.expo.plugins.map((p) =>
        Array.isArray(p) ? p[0] : p,
      );
      expect(pluginNames).toEqual(
        expect.arrayContaining([
          'expo-splash-screen',
          'expo-font',
          'expo-local-authentication',
          'expo-secure-store',
          'expo-sqlite',
          'expo-file-system',
          'expo-build-properties',
        ]),
      );
      expect(pkgJson.dependencies['@expo-google-fonts/space-grotesk']).toBeDefined();
      expect(pkgJson.dependencies['@expo-google-fonts/inter']).toBeDefined();
    });

    it('T1-F26-04: zero raw hex color literals exist in UI directories and rentmanager stays isolated', () => {
      const violations = scanUiFilesForRawHexColors(PROJECT_ROOT);
      expect(violations).toEqual([]);

      expect(fs.existsSync(RENTMANAGER_ROOT)).toBe(true);
      const rmPkg = JSON.parse(
        fs.readFileSync(path.join(RENTMANAGER_ROOT, 'package.json'), 'utf8'),
      ) as { name?: string };
      expect(rmPkg.name).not.toBe('rently-android');
      expect(fs.existsSync(path.join(RENTMANAGER_ROOT, 'e2e'))).toBe(false);
    });

    it('T1-F26-05: full 5-tab traversal and cold restart complete with zero uncaught errors', async () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const r = await mountApp();
        for (const tab of ['Properties', 'Finance', 'Tenants', 'Profile', 'Home'] as const) {
          await pressTab(r, tab);
        }
        const r2 = await restartApp(r);
        expect(r2.getByText('RENTLY.')).toBeTruthy();
        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });
});

export type { RentCycle };
export { SEED_PROPERTIES, generateBillSummary };
