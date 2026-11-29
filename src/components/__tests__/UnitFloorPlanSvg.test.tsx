import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { THEME } from '../../theme';
import type { UnitSnapshot } from '../../types/domain';
import { UnitFloorPlanSvg } from '../UnitFloorPlanSvg';

const SAMPLE_UNITS: UnitSnapshot[] = [
  {
    id: 'U-101',
    propertyId: 'prop-1',
    label: '101',
    unitType: '2 BHK',
    monthlyRent: 28000,
    svgX: 16,
    svgY: 18,
    svgW: 125,
    svgH: 86,
    status: 'paid',
    tenantId: 't-1',
    tenantName: 'Aarav Mehta',
    leaseId: 'lease-1',
    collectedAmount: 28000,
    pendingAmount: 0,
  },
  {
    id: 'U-102',
    propertyId: 'prop-1',
    label: '102',
    unitType: '2 BHK',
    monthlyRent: 26500,
    svgX: 155,
    svgY: 18,
    svgW: 125,
    svgH: 86,
    status: 'overdue',
    tenantId: 't-2',
    tenantName: 'Riya Kapoor',
    leaseId: 'lease-2',
    collectedAmount: 0,
    pendingAmount: 26500,
  },
  {
    id: 'U-201',
    propertyId: 'prop-1',
    label: '201',
    unitType: '3 BHK',
    monthlyRent: 36000,
    svgX: 16,
    svgY: 120,
    svgW: 125,
    svgH: 92,
    status: 'paid',
    tenantId: 't-3',
    tenantName: 'Kabir Nair',
    leaseId: 'lease-3',
    collectedAmount: 36000,
    pendingAmount: 0,
  },
  {
    id: 'U-202',
    propertyId: 'prop-1',
    label: '202',
    unitType: '1 BHK',
    monthlyRent: 19500,
    svgX: 155,
    svgY: 120,
    svgW: 125,
    svgH: 92,
    status: 'vacant',
    tenantId: null,
    tenantName: null,
    leaseId: null,
    collectedAmount: 0,
    pendingAmount: 0,
  },
];

describe('UnitFloorPlanSvg', () => {
  it('renders corridor label and 4 unit blocks with Indian INR rent formatting', async () => {
    const onSelectUnit = jest.fn();
    const r = await render(
      <UnitFloorPlanSvg units={SAMPLE_UNITS} onSelectUnit={onSelectUnit} />,
    );

    expect(r.getByText('COMMON CORRIDOR')).toBeTruthy();
    expect(r.getByText('101')).toBeTruthy();
    expect(r.getByText('102')).toBeTruthy();
    expect(r.getByText('201')).toBeTruthy();
    expect(r.getByText('202')).toBeTruthy();
    expect(r.getByText('₹28,000')).toBeTruthy();
    expect(r.getByText('₹26,500')).toBeTruthy();
    expect(r.getByText('VACANT')).toBeTruthy();
  });

  it('invokes onSelectUnit when tapping SVG <G> unit or Android hit overlay, and ignores COMMON CORRIDOR', async () => {
    const onSelectUnit = jest.fn();
    const r = await render(
      <UnitFloorPlanSvg units={SAMPLE_UNITS} onSelectUnit={onSelectUnit} />,
    );

    await fireEvent.press(r.getByText('COMMON CORRIDOR'));
    expect(onSelectUnit).not.toHaveBeenCalled();

    await fireEvent.press(r.getByTestId('svg-unit-102'));
    expect(onSelectUnit).toHaveBeenCalledTimes(1);
    expect(onSelectUnit).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'U-102', label: '102' }),
    );

    const hitOverlay = r.getByTestId('svg-unit-hit-U-202');
    const flattenedStyle = Array.isArray(hitOverlay.props.style)
      ? Object.assign({}, ...hitOverlay.props.style)
      : hitOverlay.props.style;
    expect(flattenedStyle.minWidth).toBeGreaterThanOrEqual(
      THEME.layout.minTouchTarget,
    );
    expect(flattenedStyle.minHeight).toBeGreaterThanOrEqual(
      THEME.layout.minTouchTarget,
    );

    await fireEvent.press(hitOverlay);
    expect(onSelectUnit).toHaveBeenCalledTimes(2);
    expect(onSelectUnit).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'U-202', label: '202' }),
    );
  });
});
