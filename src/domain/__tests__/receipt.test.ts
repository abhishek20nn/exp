import type { PortfolioSnapshot, RentCycle } from '../../types/domain';
import {
  buildUpiPaymentUri,
  generateBillSummary,
  generatePnlSummary,
} from '../receipt';

function makeSampleBill(overrides: Partial<RentCycle> = {}): RentCycle {
  return {
    id: 'rc-1',
    leaseId: 'l-1',
    tenantId: 't-1',
    month: 1,
    year: 2026,
    baseRent: 8000,
    utilitySplitAmount: 0,
    electricityEnabled: true,
    electricityInitialReading: 1000,
    electricityFinalReading: 1125,
    electricityMultiplier: 9,
    electricityReadingDate: '2026-01-31',
    electricityAmount: 1125,
    motorEnabled: true,
    motorInitialReading: 500,
    motorFinalReading: 540,
    motorMultiplier: 9,
    motorNumberOfPeople: 2,
    motorReadingDate: '2026-01-31',
    motorAmount: 180,
    waterEnabled: true,
    waterAmount: 300,
    maintenanceEnabled: true,
    maintenanceAmount: 200,
    totalDue: 10305,
    amountPaid: 4000,
    pendingAmount: 6305,
    status: 'partial',
    additionalExpenses: [
      {
        id: 'ae-1',
        description: 'December Left',
        amount: 500,
        expenseDate: '2026-01-01',
      },
    ],
    payments: [],
    ...overrides,
  };
}

describe('receipt and UPI engine', () => {
  describe('generateBillSummary', () => {
    it('formats exact RentNeon WhatsApp receipt lines with Indian grouping and leap-year dates', () => {
      const janText = generateBillSummary(
        makeSampleBill({ month: 1, year: 2026 }),
        'Rahul Verma',
        'H-201',
      );
      expect(janText).toContain('BILL upto 31-Jan-2026');
      expect(janText).toContain('Rahul Verma (H-201)');
      expect(janText).toContain('+ Rs 8,000 (rent)');
      expect(janText).toContain('+ Rs 1,125');
      expect(janText).toContain('(Electricity {1,125-1,000}*9)');
      expect(janText).toContain('(Reading on 31-Jan-2026)');
      expect(janText).toContain('+ Rs 180');
      expect(janText).toContain('(Motor {540-500}/2*9)');
      expect(janText).toContain('(reading on 31-Jan-2026)');
      expect(janText).toContain('+ Rs 300 (Water)');
      expect(janText).toContain('+ Rs 200 (Maintenance)');
      expect(janText).toContain('+ Rs 500 (December Left)');
      expect(janText).toContain('Total Rs 10,305 pending');
      expect(janText).toContain('- RS 4,000 already given');
      expect(janText).toContain('Pending ;- Rs 6,305');
      expect(janText.endsWith('"')).toBe(false);

      const leapFeb = generateBillSummary(
        makeSampleBill({ month: 2, year: 2024, amountPaid: 0, pendingAmount: 10305 }),
        'Rahul Verma',
        'H-201',
      );
      expect(leapFeb).toContain('BILL upto 29-Feb-2024');
      expect(leapFeb).not.toContain('already given');
    });

    it('omits invalid calendar or trailing-garbage reading dates while keeping valid leap/ISO dates', () => {
      const invalidDates = generateBillSummary(
        makeSampleBill({
          electricityReadingDate: '2024-02-31',
          motorReadingDate: '2024-02-29garbage',
        }),
        'Rahul Verma',
        'H-201',
      );
      expect(invalidDates).not.toContain('(Reading on');
      expect(invalidDates).not.toContain('(reading on');

      const nonLeapFeb29 = generateBillSummary(
        makeSampleBill({
          electricityReadingDate: '2023-02-29',
          motorReadingDate: '2026-04-31',
        }),
        'Rahul Verma',
        'H-201',
      );
      expect(nonLeapFeb29).not.toContain('(Reading on');
      expect(nonLeapFeb29).not.toContain('(reading on');

      const validLeapAndIso = generateBillSummary(
        makeSampleBill({
          electricityReadingDate: '2024-02-29',
          motorReadingDate: '2024-02-29T10:30:00Z',
        }),
        'Rahul Verma',
        'H-201',
      );
      expect(validLeapAndIso).toContain('(Reading on 29-Feb-2024)');
      expect(validLeapAndIso).toContain('(reading on 29-Feb-2024)');
    });
  });

  describe('generatePnlSummary', () => {
    it('formats P&L summary with gross collected, expenses, NOI, and margin', () => {
      const snapshot: PortfolioSnapshot = {
        month: 11,
        year: 2026,
        periodLabel: 'Nov 2026',
        properties: [
          {
            id: 'p1',
            name: 'Horizon Residency',
            address: 'Indiranagar, BLR',
            createdAt: '2026-01-01',
            totalUnits: 2,
            occupiedUnits: 2,
            units: [
              {
                id: 'u1',
                propertyId: 'p1',
                label: 'H-101',
                unitType: '2 BHK',
                monthlyRent: 28000,
                svgX: 0,
                svgY: 0,
                svgW: 100,
                svgH: 80,
                status: 'paid',
                tenantId: 't1',
                tenantName: 'Aarav',
                leaseId: 'l1',
                collectedAmount: 28000,
                pendingAmount: 0,
              },
              {
                id: 'u2',
                propertyId: 'p1',
                label: 'H-102',
                unitType: '2 BHK',
                monthlyRent: 32000,
                svgX: 0,
                svgY: 0,
                svgW: 100,
                svgH: 80,
                status: 'paid',
                tenantId: 't2',
                tenantName: 'Meera',
                leaseId: 'l2',
                collectedAmount: 32000,
                pendingAmount: 0,
              },
            ],
          },
        ],
        tenants: [],
        expenses: [
          {
            id: 'e1',
            propertyId: 'p1',
            title: 'Elevator servicing',
            category: 'Maintenance',
            amount: 10000,
            expenseDate: '2026-11-05',
            createdAt: '2026-11-05',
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

      const pnl = generatePnlSummary(snapshot, 'Nov 2026');
      expect(pnl).toContain('RENTLY. P&L Statement (Nov 2026)');
      expect(pnl).toContain('Gross Collected: ₹60,000');
      expect(pnl).toContain('Total Expenses: ₹10,000');
      expect(pnl).toContain('Net Operating Income: ₹50,000');
      expect(pnl).toContain('Operating Margin: 83%');
      expect(pnl).toContain('Elevator servicing [Maintenance]: ₹10,000');
    });
  });

  describe('buildUpiPaymentUri', () => {
    it('builds valid RFC-3986 encoded upi://pay URI with %20 spaces and cu=INR', () => {
      const uri = buildUpiPaymentUri({
        pa: 'arjun@oksbi',
        pn: 'Arjun Khurana',
        am: 26500,
        tn: 'Rent Nov 2026',
      });

      expect(uri).toBe(
        'upi://pay?pa=arjun%40oksbi&pn=Arjun%20Khurana&am=26500.00&cu=INR&tn=Rent%20Nov%202026',
      );
      expect(uri).not.toContain('+');
    });

    it('rejects non-positive amounts, non-finite amounts, and malformed UPI VPAs', () => {
      expect(() =>
        buildUpiPaymentUri({ pa: 'arjun@oksbi', pn: 'Arjun', am: 0, tn: 'Rent' }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({ pa: 'arjun@oksbi', pn: 'Arjun', am: -100, tn: 'Rent' }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({
          pa: 'arjun@oksbi',
          pn: 'Arjun',
          am: Number.NaN,
          tn: 'Rent',
        }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({ pa: 'invalid-vpa', pn: 'Arjun', am: 500, tn: 'Rent' }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({ pa: '', pn: 'Arjun', am: 500, tn: 'Rent' }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({ pa: 'arjun@oksbi', pn: 'Arjun', am: 0.004, tn: 'Rent' }),
      ).toThrow();
      expect(() =>
        buildUpiPaymentUri({ pa: 'arjun@oksbi', pn: 'Arjun', am: 1e21, tn: 'Rent' }),
      ).toThrow();
      expect(
        buildUpiPaymentUri({ pa: 'arjun@oksbi', pn: 'Arjun', am: 0.01, tn: 'Rent' }),
      ).toContain('&am=0.01&');
    });
  });
});
