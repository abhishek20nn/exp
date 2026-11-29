import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { MonthlyCashflowPoint } from '../../db/repository';
import { CashflowChart } from '../CashflowChart';

const SAMPLE_SERIES: MonthlyCashflowPoint[] = [
  { label: 'Jun', month: 6, year: 2026, rentCollected: 215000, expensesTotal: 18000 },
  { label: 'Jul', month: 7, year: 2026, rentCollected: 230000, expensesTotal: 22000 },
  { label: 'Aug', month: 8, year: 2026, rentCollected: 224000, expensesTotal: 15500 },
  { label: 'Sep', month: 9, year: 2026, rentCollected: 248000, expensesTotal: 31000 },
  { label: 'Oct', month: 10, year: 2026, rentCollected: 255000, expensesTotal: 19000 },
  { label: 'Nov', month: 11, year: 2026, rentCollected: 270000, expensesTotal: 25650 },
];

describe('CashflowChart', () => {
  it('renders 6M series with compact Indian Y-axis ticks by default', async () => {
    const r = await render(<CashflowChart series={SAMPLE_SERIES} />);

    expect(r.getByText('Cashflow Analytics')).toBeTruthy();
    expect(r.getByText('Rent Collected vs Expenses')).toBeTruthy();
    expect(r.getByText('0k')).toBeTruthy();
    expect(r.getByText('3.5L')).toBeTruthy();
    for (const label of ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']) {
      expect(r.getByText(label)).toBeTruthy();
    }
  });

  it('toggles between 3M and 6M windows cleanly', async () => {
    const r = await render(<CashflowChart series={SAMPLE_SERIES} />);

    await fireEvent.press(r.getByText('3M'));
    expect(r.queryByText('Jun')).toBeNull();
    expect(r.getByText('Sep')).toBeTruthy();
    expect(r.getByText('Oct')).toBeTruthy();
    expect(r.getByText('Nov')).toBeTruthy();

    await fireEvent.press(r.getByText('6M'));
    expect(r.getByText('Jun')).toBeTruthy();
    expect(r.getByText('Nov')).toBeTruthy();
  });

  it('shows and toggles INR tooltip when tapping a month bar group', async () => {
    const r = await render(<CashflowChart series={SAMPLE_SERIES} />);

    await fireEvent.press(r.getByTestId('cashflow-bar-Nov'));
    expect(r.getByTestId('cashflow-tooltip')).toBeTruthy();
    expect(r.getByText('Rent ₹2,70,000')).toBeTruthy();
    expect(r.getByText('Exp ₹25,650')).toBeTruthy();

    await fireEvent.press(r.getByTestId('cashflow-bar-Nov'));
    expect(r.queryByTestId('cashflow-tooltip')).toBeNull();
  });

  it('handles an empty series gracefully without NaN ticks', async () => {
    const r = await render(<CashflowChart series={[]} />);
    expect(r.getByText('0k')).toBeTruthy();
    expect(r.queryByText('NaN')).toBeNull();
  });

  it('sanitizes NaN, Infinity, and negative values without duplicate-key console errors', async () => {
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    try {
      const poisonedSeries: MonthlyCashflowPoint[] = [
        {
          label: 'Sep',
          month: 9,
          year: 2026,
          rentCollected: Number.NaN,
          expensesTotal: Number.POSITIVE_INFINITY,
        },
        {
          label: 'Oct',
          month: 10,
          year: 2026,
          rentCollected: Number.NEGATIVE_INFINITY,
          expensesTotal: -5000,
        },
        {
          label: 'Nov',
          month: 11,
          year: 2026,
          rentCollected: 270000,
          expensesTotal: 25650,
        },
      ];

      const r = await render(<CashflowChart series={poisonedSeries} />);

      expect(r.getByText('0k')).toBeTruthy();
      expect(r.getByText('3.5L')).toBeTruthy();
      expect(r.queryByText('NaN')).toBeNull();
      expect(consoleErrorSpy).not.toHaveBeenCalled();

      await fireEvent.press(r.getByTestId('cashflow-bar-Sep'));
      expect(r.getByText('Rent ₹0')).toBeTruthy();
      expect(r.getByText('Exp ₹0')).toBeTruthy();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
