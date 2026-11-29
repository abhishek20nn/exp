import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { THEME } from '../src/theme';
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
} from './helpers/seedAssertions';
import { getIoCaptures, setAutoConfirmAlert } from './mocks/ioDoubles';

jest.setTimeout(30000);

describe('Tier 3 — Cross-Feature Pairwise Interactions (28 Cases)', () => {
  it('T3-01: F5 Home OVERDUE KPI + F13 Mark Paid updates COLLECTED, OVERDUE & Recent Activity', async () => {
    const r = await mountApp();
    await tapText(r, 'OVERDUE');
    await waitFor(() => expect(r.getByText('Riya Kapoor')).toBeTruthy());
    await tapText(r, 'Mark Paid', 0);
    await pressTab(r, 'Home');
    await waitFor(() => {
      expect(r.getByText('₹2.97L')).toBeTruthy();
      expect(r.getByText('02')).toBeTruthy();
      expect(r.getByText('Riya Kapoor paid ₹26,500 for U-102')).toBeTruthy();
    });
  });

  it('T3-02: F4 Alerts Bell Mark Paid S-21 updates F10 Skyline Suites SVG floor plan', async () => {
    const r = await mountApp();
    await openNotificationsSheet(r);
    await tapText(r, 'Mark Paid', 2);
    await pressTab(r, 'Properties');
    await tapText(r, 'Skyline Suites');
    await waitFor(() => {
      expect(r.queryByText('OVERDUE')).toBeNull();
    });
  });

  it('T3-03: F10 Aurora A3 SVG tap + F17 Monthly Billing rent edit reflects in Unit card & Ledger', async () => {
    const r = await mountApp();
    await pressTab(r, 'Properties');
    await tapText(r, 'Aurora Residences');
    await tapText(r, 'A3');
    await tapText(r, 'Open Monthly Bill');
    const rentInput = r.getByDisplayValue('16000');
    await act(async () => {
      fireEvent.changeText(rentInput, '17500');
    });
    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
    await pressCloseButton(r);
    expect(r.getAllByText('₹17,500').length).toBeGreaterThan(0);
    await pressTab(r, 'Finance');
    expect(r.getAllByText('₹17,500').length).toBeGreaterThan(0);
  });

  it('T3-04: F6 Log Expense + F14 Add Expense + F7 Home Chart & Recent Activity', async () => {
    const r = await mountApp();
    await openAddExpenseSheetFromHome(r);
    await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Gate Motor Repair');
    await changeInputByPlaceholder(r, /2500/i, '4350');
    await tapText(r, 'Repairs');
    await tapText(r, 'Save Expense');
    await waitFor(() => {
      expect(
        r.getByText('Gate Motor Repair logged (-₹4,350)'),
      ).toBeTruthy();
    });
    await pressTab(r, 'Finance');
    await tapText(r, 'Expenses');
    expect(r.getByText('₹30,000')).toBeTruthy();
  });

  it('T3-05: F14 Add Expense ₹10,000 + F16 Reports NOI drops to ₹2,34,350 (87%)', async () => {
    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Expenses');
    await tapText(r, '+ Add');
    await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Roof Coat');
    await changeInputByPlaceholder(r, /2500/i, '10000');
    await tapText(r, 'Save Expense');
    await tapText(r, 'Reports');
    await waitFor(() => {
      expect(r.getByText('₹35,650')).toBeTruthy();
      expect(r.getByText('₹2,34,350')).toBeTruthy();
      expect(r.getByText(/87% net operating margin/)).toBeTruthy();
    });
  });

  it('T3-06: F15 Splitter Send Split Invoices + F17 Billing shows conserved unit share', async () => {
    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Splitter');
    await tapText(r, 'Send Split Invoices');
    await waitFor(() => {
      expect(
        r.getByText('Utility invoices shared with 4 units'),
      ).toBeTruthy();
    });
    await openBillForTenant(r, 'Aarav Mehta');
    expect(r.getByText(/\+ Rs 1,920 \(Utility Split\)/)).toBeTruthy();
  });

  it('T3-07: F15 Splitter invoices + F16 Reports NOI avoids double-counting into expenses', async () => {
    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Splitter');
    await tapText(r, 'Send Split Invoices');
    await tapText(r, 'Reports');
    expect(r.getByText('₹2,70,000')).toBeTruthy();
    expect(r.getByText('₹25,650')).toBeTruthy();
  });

  it('T3-08: F18 Electricity Meter closing reading + F21 Carry-Forward unpaid roll to Dec 2026', async () => {
    setAutoConfirmAlert('confirm');
    try {
      const r = await mountApp();
      await openBillForTenant(r, 'Aarav Mehta');
      await tapText(r, 'November Rent');
      await tapText(r, 'Delete');
      await tapText(r, 'Electricity');
      await changeInputByPlaceholder(r, /Electricity Initial/i, '1000');
      await changeInputByPlaceholder(r, /Electricity Final/i, '1120');
      await tapElement(r.getByLabelText(/Add payment/i));
      await changeTopmostInputByPlaceholder(r, /^Amount$/i, '28580');
      await tapText(r, 'Add Payment');
      await tapText(r, 'Calculate & Save');
      await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
      await tapElement(r.getByLabelText(/Next month/i));
      await waitFor(() => {
        expect(r.getByText('Dec 2026')).toBeTruthy();
        expect(r.getAllByDisplayValue('1120').length).toBeGreaterThanOrEqual(2);
        expect(r.getByText('November Left')).toBeTruthy();
        expect(r.getByText(/\+ Rs 500 \(November Left\)/)).toBeTruthy();
      });
    } finally {
      setAutoConfirmAlert('none');
    }
  });

  it('T3-09: F18 Motor Meter + F22 WhatsApp Receipt Copy includes Motor formula & reading date', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');
    await tapText(r, 'Motor');
    await changeInputByPlaceholder(r, /Motor Initial/i, '500');
    await changeInputByPlaceholder(r, /Motor Final/i, '540');
    await triggerReadingDatePicker(r, new Date(2026, 0, 9), 'last');
    await tapText(r, 'Copy');
    const copied = getIoCaptures().copiedTexts.slice(-1)[0];
    assertReceiptHasRequiredLines(copied, [
      '+ Rs 180',
      '(Motor {540-500}/2*9)',
      /reading on 09-Jan-2026|reading on 9 Jan 2026/i,
    ]);
  });

  it('T3-10: F19 Water/Maint + F20 Partial Payment + F22 Receipt formatting', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');
    await tapElement(r.getByLabelText(/Next month/i));
    await waitFor(() => expect(r.getByText('Dec 2026')).toBeTruthy());
    await tapText(r, 'Water');
    await changeInputByPlaceholder(r, /Water Amount/i, '200');
    await tapText(r, 'Maintenance');
    await changeInputByPlaceholder(r, /Maintenance Amount/i, '300');
    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '5000');
    await tapText(r, 'Add Payment');
    await tapText(r, 'Copy');
    const copied = getIoCaptures().copiedTexts.slice(-1)[0];
    assertReceiptHasRequiredLines(copied, [
      '+ Rs 200 (Water)',
      '+ Rs 300 (Maintenance)',
      '- RS 5,000 already given',
      'Pending ;- Rs 23,500',
    ]);
  });

  it('T3-11: F20 Partial Payment on overdue Neha Verma keeps Ledger overdue with partial balance', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Neha Verma');
    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '6000');
    await tapText(r, 'Online');
    await changeInputByPlaceholder(r, /Partial payment/i, 'Part 1');
    await tapText(r, 'Add Payment');
    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
    await pressCloseButton(r);
    await tapText(r, 'Overdue');
    expect(r.getByText('Neha Verma')).toBeTruthy();
  });

  it('T3-12: F20 Full Settlement via Billing updates F5 Home OVERDUE KPI immediately', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Neha Verma');
    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '16000');
    await tapText(r, 'Add Payment');
    await tapText(r, 'Calculate & Save');
    await waitFor(() => expect(r.getByText('Saved!')).toBeTruthy());
    await pressCloseButton(r);
    await pressTab(r, 'Home');
    await waitFor(() => {
      expect(r.getByText('02')).toBeTruthy();
    });
  });

  it('T3-13: F21 Carry-Forward + F19 Edit Expense prevents duplicate re-injection on reload', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');
    await tapElement(r.getByLabelText(/Next month/i));
    await tapText(r, 'Calculate & Save');
    await tapElement(r.getByLabelText(/Next month/i));
    await waitFor(() => expect(r.getByText('December Left')).toBeTruthy());
    await tapText(r, 'December Left');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '28100');
    await tapText(r, 'Save');
    await tapText(r, 'Calculate & Save');
    await tapElement(r.getByLabelText(/Previous month/i));
    await tapElement(r.getByLabelText(/Next month/i));
    expect(r.getAllByText('December Left')).toHaveLength(1);
  });

  it('T3-14: F22 UPI URI reflects updated F25 Profile UPI VPA arjun.rent@ybl', async () => {
    const r = await mountApp();
    await pressTab(r, 'Profile');
    const vpaInput = r.getByDisplayValue('arjun.khurana@okicici');
    await act(async () => {
      fireEvent.changeText(vpaInput, 'arjun.rent@ybl');
    });
    await tapText(r, 'Save');
    await waitFor(() => expect(r.getByText('UPI VPA updated')).toBeTruthy());
    await openBillForTenant(r, 'Riya Kapoor');
    await tapText(r, 'Request UPI');
    const uri = getIoCaptures().openedUrls.slice(-1)[0];
    assertUpiUriValid(uri, { pa: 'arjun.rent@ybl', am: 26500 });
  });

  it('T3-15: F23 Tenant Search Neha + F24 Detail Mark Paid updates Tenants & Properties SVG', async () => {
    const r = await mountApp();
    await pressTab(r, 'Tenants');
    await changeInputByPlaceholder(
      r,
      'Search tenant, unit, or building...',
      'Neha',
    );
    await tapText(r, 'Neha Verma');
    await tapText(r, 'Mark Paid');
    await pressTab(r, 'Properties');
    await tapText(r, 'Aurora Residences');
    await waitFor(() => {
      expect(r.queryByText('OVERDUE')).toBeNull();
    });
  });

  it('T3-16: F24 Add Renter Kiran Bedi on U-202 updates Properties 4/4 and Home 100% Occupancy', async () => {
    const r = await mountApp();
    await pressTab(r, 'Tenants');
    await tapText(r, /\+ Add Renter/i);
    await changeInputByPlaceholder(r, /Renter Name/i, 'Kiran Bedi');
    await changeInputByPlaceholder(r, /Monthly Rent/i, '19500');
    await changeInputByPlaceholder(r, /YYYY-MM-DD/i, '2026-11-01');
    await selectUnitInTenantFormIfPresent(r);
    await tapText(r, 'Add Renter');
    await pressTab(r, 'Properties');
    expect(r.getByText('4/4')).toBeTruthy();
    await pressTab(r, 'Home');
    expect(r.getByText('100%')).toBeTruthy();
  });

  it('T3-17: F24 Edit Renter monthlyRent 28000 -> 30000 defaults new unsaved month to ₹30,000', async () => {
    const r = await mountApp();
    await pressTab(r, 'Tenants');
    await tapText(r, 'Aarav Mehta');
    await tapText(r, 'Edit');
    await changeInputByPlaceholder(r, /Monthly Rent/i, '30000');
    await tapText(r, 'Save Changes');
    await openBillForTenant(r, 'Aarav Mehta');
    await tapElement(r.getByLabelText(/Next month/i));
    expect(r.getByDisplayValue('30000')).toBeTruthy();
  });

  it('T3-18: F24 Archive Renter excludes archived overdue tenant from Home OVERDUE KPI', async () => {
    setAutoConfirmAlert('confirm');
    const r = await mountApp();
    await pressTab(r, 'Tenants');
    await tapText(r, 'Neha Verma');
    await tapText(r, 'Archive');
    await pressTab(r, 'Home');
    await waitFor(() => {
      expect(r.getByText('02')).toBeTruthy();
    });
  });

  it('T3-19: F24 Delete Renter + F26 SQLite Cascade survives cold restart', async () => {
    setAutoConfirmAlert('confirm');
    const r = await mountApp();
    await openBillForTenant(r, 'Neha Verma');
    await tapText(r, 'Calculate & Save');
    await pressCloseButton(r);
    await pressTab(r, 'Tenants');
    await tapText(r, 'Neha Verma');
    await tapText(r, 'Delete');
    const r2 = await restartApp(r);
    await pressTab(r2, 'Tenants');
    expect(r2.queryByText('Neha Verma')).toBeNull();
  });

  it('T3-20: F25 MPIN 4321 + Security Gate rejects 9999 and unlocks 4321 across cold restart', async () => {
    const r = await mountApp();
    await pressTab(r, 'Profile');
    await tapText(r, 'Set Up MPIN');
    await changeInputByPlaceholder(r, /Enter 4-digit MPIN/i, '4321');
    await changeInputByPlaceholder(r, /Confirm MPIN/i, '4321');
    await tapText(r, 'Set MPIN');
    const r2 = await restartApp(r);
    await changeInputByPlaceholder(r2, /MPIN/i, '9999');
    await tapText(r2, 'Login with MPIN');
    expect(r2.getByText('Invalid MPIN')).toBeTruthy();
    await changeInputByPlaceholder(r2, /MPIN/i, '4321');
    await tapText(r2, 'Login with MPIN');
    await waitFor(() => expect(r2.getByText('COLLECTED')).toBeTruthy());
  });

  it('T3-21: F25 Profile Toggles + F2 Toast + F26 Persistence keep switches OFF after restart', async () => {
    const r = await mountApp();
    await pressTab(r, 'Profile');
    const switches = r.getAllByRole('switch');
    await act(async () => {
      fireEvent(switches[0], 'valueChange', false);
      fireEvent(switches[2], 'valueChange', false);
    });
    expect(r.getByText('Preference updated')).toBeTruthy();
    const r2 = await restartApp(r);
    await pressTab(r2, 'Profile');
    const reloaded = r2.getAllByRole('switch');
    expect(reloaded[0].props.value).toBe(false);
    expect(reloaded[2].props.value).toBe(false);
  });

  it('T3-22: F17 Month Paginator Dec 2026 + F18 Reading Date + F22 Share & Copy', async () => {
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');
    await tapElement(r.getByLabelText(/Next month/i));
    await tapText(r, 'Electricity');
    await changeInputByPlaceholder(r, /Electricity Initial/i, '100');
    await changeInputByPlaceholder(r, /Electricity Final/i, '150');
    await triggerReadingDatePicker(r, new Date(2026, 11, 31), 'first');
    await tapText(r, 'Copy');
    await tapText(r, 'Share');
    const copied = getIoCaptures().copiedTexts.slice(-1)[0];
    expect(copied).toContain('BILL upto 31-Dec-2026');
    expect(copied).toMatch(/Reading on 31-Dec-2026|Reading on 31 Dec 2026/i);
  });

  it('T3-23: F7 Chart 3M + F6 Record Rent S-21 & U-102 grows Nov bar to ₹3.45L', async () => {
    const r = await mountApp();
    await tapText(r, '3M');
    await openRecordRentSheet(r);
    await tapElement(r.getAllByText('Collect')[2]);
    await openRecordRentSheet(r);
    await tapElement(r.getAllByText('Collect')[0]);
    await waitFor(() => {
      expect(r.getByText('₹3.45L')).toBeTruthy();
      expect(r.getByText('01')).toBeTruthy();
    });
  });

  it('T3-24: F8 Activity Feed + F12 Finance Ledger View all navigation', async () => {
    const r = await mountApp();
    await openRecordRentSheet(r);
    await tapElement(r.getAllByText('Collect')[0]);
    await openAddExpenseSheetFromHome(r);
    await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Bulb');
    await changeInputByPlaceholder(r, /2500/i, '500');
    await tapText(r, 'Save Expense');
    await tapText(r, 'View all');
    await waitFor(() => {
      expect(r.getByText('Finance & Rent')).toBeTruthy();
    });
  });

  it('T3-25: F11 Vacant Unit 202 + F2 Toast auto-dismiss + F3 Modal Host', async () => {
    const r = await mountApp();
    await pressTab(r, 'Properties');
    await tapText(r, '202');
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    try {
      await tapText(r, 'Share Unit Listing');
      expect(r.getByText('Listing link copied for Unit 202')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(2500);
      });
      expect(r.queryByText('Listing link copied for Unit 202')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('T3-26: F19 Unsaved TempId isolation + F17 Calculate & Save persistence', async () => {
    setAutoConfirmAlert('confirm');
    const r = await mountApp();
    await openBillForTenant(r, 'Aarav Mehta');
    await tapElement(r.getByLabelText(/Add additional expense/i));
    await changeInputByPlaceholder(r, /aunti ko diye/i, 'Exp One');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '100');
    await tapText(r, 'Add Expense');

    await tapElement(r.getByLabelText(/Add additional expense/i));
    await changeInputByPlaceholder(r, /aunti ko diye/i, 'Exp Two');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '200');
    await tapText(r, 'Add Expense');

    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '1000');
    await changeInputByPlaceholder(r, /Partial payment/i, 'Pay A');
    await tapText(r, 'Add Payment');

    await tapElement(r.getByLabelText(/Add payment/i));
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '2000');
    await changeInputByPlaceholder(r, /Partial payment/i, 'Pay B');
    await tapText(r, 'Add Payment');

    await tapText(r, 'Exp One');
    await tapText(r, 'Delete');
    await tapText(r, 'Pay B');
    await changeTopmostInputByPlaceholder(r, /^Amount$/i, '2500');
    await tapText(r, 'Save');
    await tapText(r, 'Calculate & Save');
    const r2 = await restartApp(r);
    await openBillForTenant(r2, 'Aarav Mehta');
    expect(r2.queryByText('Exp One')).toBeNull();
    expect(r2.getByText('Exp Two')).toBeTruthy();
    expect(r2.getByText('Pay B')).toBeTruthy();
  });

  it('T3-27: F16 P&L Export + F14 Add Expense + F13 Mark Paid reflects ₹2,86,000 / ₹29,650 / ₹2,56,350 / 90%', async () => {
    const r = await mountApp();
    await pressTab(r, 'Finance');
    await tapText(r, 'Overdue');
    await tapText(r, 'Mark Paid', 1);
    await tapText(r, 'Expenses');
    await tapText(r, '+ Add');
    await changeInputByPlaceholder(r, /Water Tank Cleaning/i, 'Pipe Fix');
    await changeInputByPlaceholder(r, /2500/i, '4000');
    await tapText(r, 'Save Expense');
    await tapText(r, 'Reports');
    await tapText(r, 'Export November P&L Statement');
    const exported = getIoCaptures().sharedPayloads.slice(-1)[0]?.message ?? '';
    expect(exported).toContain('₹2,86,000');
    expect(exported).toContain('₹29,650');
    expect(exported).toContain('₹2,56,350');
    expect(exported).toContain('90%');
  });

  it('T3-28: F25 Design System Inspector displays central THEME tokens and returns cleanly', async () => {
    const r = await mountApp();
    await pressTab(r, 'Profile');
    await tapText(r, 'Inspect Design System & Tokens');
    await waitFor(() => {
      expect(r.getByText(new RegExp(THEME.colors.accentLime, 'i'))).toBeTruthy();
      expect(r.getByText(new RegExp(THEME.colors.accentLavender, 'i'))).toBeTruthy();
    });
    await pressCloseButton(r);
    expect(r.getByText('Arjun Khurana')).toBeTruthy();
  });
});
