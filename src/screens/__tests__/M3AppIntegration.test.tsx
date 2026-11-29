import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { BackHandler } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock('react-native-view-shot', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const MockViewShot = ReactLib.forwardRef(
    ({ children, ...rest }: { children?: React.ReactNode }, ref: React.Ref<unknown>) => {
      ReactLib.useImperativeHandle(ref, () => ({
        capture: jest.fn(async () => 'file:///mock-cache/bill.png'),
      }));
      return ReactLib.createElement(View, { testID: 'mock-view-shot', ...rest }, children);
    },
  );
  return {
    __esModule: true,
    default: MockViewShot,
    captureRef: jest.fn(async () => 'file:///mock-cache/bill.png'),
  };
});

import App from '../../../App';
import { resetDatabaseForTesting, type SQLiteDatabaseAdapter } from '../../db/database';
import { SEED_REFERENCE_NOW } from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import { THEME } from '../../theme';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

function collectUiFiles(rootDir: string): string[] {
  const dirs = [
    path.join(rootDir, 'src', 'screens'),
    path.join(rootDir, 'src', 'components'),
    path.join(rootDir, 'src', 'navigation'),
  ];
  const files: string[] = [];
  const rootApp = path.join(rootDir, 'App.tsx');
  if (fs.existsSync(rootApp)) {
    files.push(rootApp);
  }
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') continue;
        walk(fullPath);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  };
  for (const dir of dirs) {
    walk(dir);
  }
  return files;
}

describe('M3 Navigation, Home Dashboard, SVG Properties & Modals Integration', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
  });

  afterEach(async () => {
    if (activeRender) {
      await activeRender.unmount();
      activeRender = null;
    }
    await resetDatabaseForTesting();
  });

  async function mountM3App() {
    const r = await render(<App db={db} now={SEED_REFERENCE_NOW} />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByText('RENTLY.')).toBeTruthy();
      expect(r.getByText('₹2.70L')).toBeTruthy();
    });
    return r;
  }

  it('renders 5-tab bar with accentLime active highlight and switches across all 5 tabs', async () => {
    const r = await mountM3App();

    const homeLabel = r.getAllByText('Home').slice(-1)[0];
    expect(JSON.stringify(homeLabel.props.style ?? {})).toContain(
      THEME.colors.accentLime,
    );

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-properties'));
    });
    expect(r.getByText('Properties & Floor Plans')).toBeTruthy();
    const propLabel = r.getAllByText('Properties').slice(-1)[0];
    expect(JSON.stringify(propLabel.props.style ?? {})).toContain(
      THEME.colors.accentLime,
    );

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-finance'));
    });
    expect(r.getByText('Finance & Rent')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-tenants'));
    });
    expect(r.getByText('Tenants & Agreements')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-profile'));
    });
    expect(r.getByText('Arjun Khurana')).toBeTruthy();
  });

  it('renders initial seed KPIs and deep-links COLLECTED, UNITS, OVERDUE, and OCCUPANCY', async () => {
    const r = await mountM3App();

    expect(r.getByText('COLLECTED')).toBeTruthy();
    expect(r.getByText('₹2.70L')).toBeTruthy();
    expect(r.getByText('UNITS')).toBeTruthy();
    expect(r.getByText('12')).toBeTruthy();
    expect(r.getByText('11 occupied • 1 vacant')).toBeTruthy();
    expect(r.getByText('OVERDUE')).toBeTruthy();
    expect(r.getByText('03')).toBeTruthy();
    expect(r.getByText('OCCUPANCY')).toBeTruthy();
    expect(r.getByText('92%')).toBeTruthy();
    expect(r.getByTestId('alerts-bell-dot')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('kpi-card-collected'));
    });
    expect(r.getByText('Finance & Rent')).toBeTruthy();
    expect(r.getByTestId('finance-subtab-ledger').props.accessibilityState?.selected).toBe(true);
    expect(r.getByTestId('ledger-filter-all').props.accessibilityState?.selected).toBe(true);
    expect(r.getByText('Aarav Mehta')).toBeTruthy();
    expect(r.getByText('Riya Kapoor')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-home'));
    });
    await act(async () => {
      fireEvent.press(r.getByTestId('kpi-card-overdue'));
    });
    expect(r.getByTestId('ledger-filter-overdue').props.accessibilityState?.selected).toBe(true);
    expect(r.getByText('Riya Kapoor')).toBeTruthy();
    expect(r.queryByText('Aarav Mehta')).toBeNull();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-home'));
    });
    await act(async () => {
      fireEvent.press(r.getByTestId('kpi-card-occupancy'));
    });
    expect(r.getByTestId('finance-subtab-reports').props.accessibilityState?.selected).toBe(true);
    expect(r.getByText('Net Operating Income (Nov)')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-home'));
    });
    await act(async () => {
      fireEvent.press(r.getByTestId('kpi-card-units'));
    });
    expect(r.getByText('Properties & Floor Plans')).toBeTruthy();
  });

  it('supports 3M/6M chart toggle, bar tap tooltip, and live Nov update after collecting U-102 and S-21', async () => {
    const r = await mountM3App();

    await act(async () => {
      fireEvent.press(r.getByText('3M'));
    });
    expect(r.queryByText('Jun')).toBeNull();
    expect(r.getByText('Nov')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('cashflow-bar-Nov'));
    });
    expect(r.getByText('Rent ₹2,70,000')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('quick-action-record-rent'));
    });
    await waitFor(() => {
      expect(r.getByText('Record Rent Payment')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getAllByText('Collect')[0]);
    });
    await waitFor(() => {
      expect(r.getByText('Marked U-102 rent as paid')).toBeTruthy();
      expect(r.getByText('₹2.97L')).toBeTruthy();
      expect(r.getByText('02')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('quick-action-record-rent'));
    });
    await waitFor(() => {
      expect(r.getByText('Record Rent Payment')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getAllByText('Collect')[1]);
    });
    await waitFor(() => {
      expect(r.getByText('Marked S-21 rent as paid')).toBeTruthy();
      expect(r.getByText('₹3.45L')).toBeTruthy();
      expect(r.getByText('01')).toBeTruthy();
      expect(r.getByText('Rent ₹3,44,500')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('alerts-bell-button'));
    });
    await waitFor(() => {
      expect(r.getByText('Action Alerts')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(r.getByText('Mark Paid'));
    });
    await waitFor(() => {
      expect(r.getByText('Marked A-03 rent as paid')).toBeTruthy();
      expect(r.getByText('00')).toBeTruthy();
      expect(r.queryByTestId('alerts-bell-dot')).toBeNull();
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('alerts-bell-button'));
    });
    expect(
      r.getByText('No overdue payments. All occupied units are paid!'),
    ).toBeTruthy();
  });

  it('opens UnitDetailSheet from SVG tap, formats lease end UTC date, and handles vacant listing share', async () => {
    const r = await mountM3App();

    await act(async () => {
      fireEvent.press(r.getByTestId('tab-properties'));
    });
    expect(r.getAllByText('PrimeNest Duplex').length).toBeGreaterThanOrEqual(1);
    expect(r.getByText('Indiranagar, Bengaluru')).toBeTruthy();
    expect(r.getByText('3/4')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('svg-unit-101'));
    });
    await waitFor(() => {
      expect(r.getByText('Unit 101 • 2 BHK')).toBeTruthy();
      expect(r.getByText('14 Aug 2027')).toBeTruthy();
      expect(within(r.getByTestId('unit-detail-sheet')).getByText('PAID')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('modal-close-button'));
    });
    await waitFor(() => {
      expect(r.queryByText('Unit 101 • 2 BHK')).toBeNull();
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('svg-unit-202'));
    });
    await waitFor(() => {
      expect(r.getByText('Unit 202 • 1 BHK')).toBeTruthy();
      expect(
        r.getByText('This unit is currently vacant and ready for listing.'),
      ).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Share Unit Listing'));
    });
    await waitFor(() => {
      expect(r.getByText('Listing link copied for Unit 202')).toBeTruthy();
      expect(r.queryByText('Unit 202 • 1 BHK')).toBeNull();
    });
  });

  it('dismisses open bottom sheet via hardware BackHandler and backdrop tap', async () => {
    const backListeners: Array<() => boolean> = [];
    const addSpy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        backListeners.push(handler as () => boolean);
        return {
          remove: () => {
            const idx = backListeners.indexOf(handler as () => boolean);
            if (idx >= 0) backListeners.splice(idx, 1);
          },
        };
      });

    try {
      const r = await mountM3App();
      await act(async () => {
        fireEvent.press(r.getByTestId('quick-action-record-rent'));
      });
      await waitFor(() => {
        expect(r.getByText('Record Rent Payment')).toBeTruthy();
      });

      let handled = false;
      await act(async () => {
        const lastListener = backListeners[backListeners.length - 1];
        handled = lastListener ? lastListener() : false;
      });
      expect(handled).toBe(true);
      await waitFor(() => {
        expect(r.queryByText('Record Rent Payment')).toBeNull();
      });

      await act(async () => {
        fireEvent.press(r.getByTestId('alerts-bell-button'));
      });
      await waitFor(() => {
        expect(r.getByText('Action Alerts')).toBeTruthy();
      });
      await act(async () => {
        fireEvent.press(r.getByTestId('bottom-sheet-backdrop'));
      });
      await waitFor(() => {
        expect(r.queryByText('Action Alerts')).toBeNull();
      });
    } finally {
      addSpy.mockRestore();
    }
  });

  it('contains zero raw hex color literals across M3 UI files', () => {
    const files = collectUiFiles(PROJECT_ROOT);
    const hexRegex = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
    const violations: string[] = [];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const matches = line.match(hexRegex);
        if (matches) {
          violations.push(
            `${path.relative(PROJECT_ROOT, filePath)}:${idx + 1}: ${matches.join(', ')}`,
          );
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
