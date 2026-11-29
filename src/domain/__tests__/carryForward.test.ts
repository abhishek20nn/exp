import {
  applyCarryForward,
  calculateBillTotals,
  calculateElectricityAmount,
  calculateMotorAmount,
  createTempId,
  getPreviousPeriod,
} from '../carryForward';
import type { AdditionalExpenseItem } from '../../types/domain';

describe('billing, sub-meter, and carry-forward engine', () => {
  it('generates unique collision-free temporary IDs in a tight loop', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      ids.add(createTempId('temp-item'));
    }
    expect(ids.size).toBe(100);
  });

  describe('calculateElectricityAmount', () => {
    it('returns zero when disabled', () => {
      expect(calculateElectricityAmount(false, 1000, 1100, 9)).toEqual({
        units: 0,
        amount: 0,
        clamped: false,
      });
    });

    it('calculates valid meter delta * multiplier', () => {
      expect(calculateElectricityAmount(true, 1000, 1100, 9)).toEqual({
        units: 100,
        amount: 900,
        clamped: false,
      });
    });

    it('clamps negative deltas and NaN inputs to zero with clamped=true', () => {
      expect(calculateElectricityAmount(true, 1000, 900, 9)).toEqual({
        units: 0,
        amount: 0,
        clamped: true,
      });
      expect(calculateElectricityAmount(true, Number.NaN, 1100, 9)).toEqual({
        units: 1100,
        amount: 9900,
        clamped: true,
      });
      expect(calculateElectricityAmount(true, 100, Number.NaN, 9)).toEqual({
        units: 0,
        amount: 0,
        clamped: true,
      });
    });
  });

  describe('calculateMotorAmount', () => {
    it('splits motor consumption across people', () => {
      expect(calculateMotorAmount(true, 500, 540, 2, 9)).toEqual({
        units: 40,
        people: 2,
        amount: 180,
        clamped: false,
      });
    });

    it('guards division by zero or invalid people count by clamping people >= 1', () => {
      expect(calculateMotorAmount(true, 500, 540, 0, 9)).toEqual({
        units: 40,
        people: 1,
        amount: 360,
        clamped: true,
      });
      expect(calculateMotorAmount(true, 500, 540, Number.NaN, 9)).toEqual({
        units: 40,
        people: 1,
        amount: 360,
        clamped: true,
      });
      expect(calculateMotorAmount(true, 540, 500, 2, 9)).toEqual({
        units: 0,
        people: 2,
        amount: 0,
        clamped: true,
      });
    });
  });

  describe('calculateBillTotals', () => {
    it('computes totalDue, pendingAmount, and paid/partial/pending statuses accurately', () => {
      const baseInput = {
        baseRent: 10000,
        utilitySplitAmount: 500,
        electricityEnabled: true,
        electricityInitialReading: 100,
        electricityFinalReading: 200,
        electricityMultiplier: 9,
        motorEnabled: true,
        motorInitialReading: 50,
        motorFinalReading: 90,
        motorMultiplier: 9,
        motorNumberOfPeople: 2,
        waterEnabled: true,
        waterAmount: 300,
        maintenanceEnabled: true,
        maintenanceAmount: 200,
        additionalExpenses: [
          {
            id: 'exp-1',
            description: 'October Left',
            amount: 500,
            expenseDate: '2026-11-01',
          },
        ],
        payments: [],
      };

      // 10000 + 500 + 900 + 180 + 300 + 200 + 500 = 12580
      const pending = calculateBillTotals(baseInput);
      expect(pending.totalDue).toBe(12580);
      expect(pending.pendingAmount).toBe(12580);
      expect(pending.status).toBe('pending');

      const partial = calculateBillTotals({
        ...baseInput,
        payments: [
          {
            id: 'pay-1',
            amount: 6000,
            paymentDate: '2026-11-05',
            paymentType: 'online',
          },
        ],
      });
      expect(partial.totalPayments).toBe(6000);
      expect(partial.pendingAmount).toBe(6580);
      expect(partial.status).toBe('partial');

      const paid = calculateBillTotals({
        ...baseInput,
        payments: [
          {
            id: 'pay-1',
            amount: 12580,
            paymentDate: '2026-11-05',
            paymentType: 'cash',
          },
        ],
      });
      expect(paid.pendingAmount).toBe(0);
      expect(paid.status).toBe('paid');
    });
  });

  describe('getPreviousPeriod', () => {
    it('rolls January back to December of previous year', () => {
      expect(getPreviousPeriod(1, 2026)).toEqual({
        month: 12,
        year: 2025,
        monthName: 'December',
      });
      expect(getPreviousPeriod(11, 2026)).toEqual({
        month: 10,
        year: 2026,
        monthName: 'October',
      });
    });
  });

  describe('applyCarryForward', () => {
    it('injects "<PrevMonth> Left" purely when prevPending > 0 and not already present', () => {
      const original: AdditionalExpenseItem[] = [
        {
          id: 'exp-1',
          description: 'Parking',
          amount: 200,
          expenseDate: '2026-01-01',
        },
      ];

      const next = applyCarryForward(original, 500, 'December', '2026-01-02');
      expect(original).toHaveLength(1);
      expect(next).toHaveLength(2);
      expect(next[1]).toMatchObject({
        description: 'December Left',
        amount: 500,
        expenseDate: '2026-01-02',
      });
      expect(next[1].id).toBeTruthy();
    });

    it('deduplicates via Match A (exact lowercase trimmed) and Match B (amount + month + left)', () => {
      const matchA: AdditionalExpenseItem[] = [
        {
          id: 'exp-a',
          description: '  december left  ',
          amount: 100,
          expenseDate: '2026-01-01',
        },
      ];
      expect(applyCarryForward(matchA, 500, 'December', '2026-01-02')).toHaveLength(1);

      const matchB: AdditionalExpenseItem[] = [
        {
          id: 'exp-b',
          description: 'Dec left due',
          amount: 500.5,
          expenseDate: '2026-01-01',
        },
      ];
      expect(applyCarryForward(matchB, 500, 'December', '2026-01-02')).toHaveLength(1);
    });

    it('uses word boundaries in Match B so Market/Maybe left do not block March/May carry-forward', () => {
      const marketExpense: AdditionalExpenseItem[] = [
        {
          id: 'exp-market',
          description: 'Market left',
          amount: 500,
          expenseDate: '2026-04-01',
        },
      ];
      const withMarchCarry = applyCarryForward(marketExpense, 500, 'March', '2026-04-02');
      expect(withMarchCarry).toHaveLength(2);
      expect(withMarchCarry[1].description).toBe('March Left');

      const maybeExpense: AdditionalExpenseItem[] = [
        {
          id: 'exp-maybe',
          description: 'Maybe left',
          amount: 500,
          expenseDate: '2026-06-01',
        },
      ];
      const withMayCarry = applyCarryForward(maybeExpense, 500, 'May', '2026-06-02');
      expect(withMayCarry).toHaveLength(2);
      expect(withMayCarry[1].description).toBe('May Left');

      const validShortMarch: AdditionalExpenseItem[] = [
        {
          id: 'exp-mar',
          description: 'Mar left due',
          amount: 500,
          expenseDate: '2026-04-01',
        },
      ];
      expect(applyCarryForward(validShortMarch, 500, 'March', '2026-04-02')).toHaveLength(1);
    });

    it('skips injection when previous pending amount is <= 0', () => {
      expect(applyCarryForward([], 0, 'December', '2026-01-02')).toEqual([]);
      expect(applyCarryForward([], -50, 'December', '2026-01-02')).toEqual([]);
    });
  });
});
