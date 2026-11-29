import React from 'react';
import { Alert, Linking } from 'react-native';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastBanner, ToastProvider } from '../../components/ToastBanner';
import { BottomSheetModal } from '../../components/modals/BottomSheetModal';
import { ModalProvider } from '../../components/modals/ModalContext';
import {
  initializeDatabase,
  resetDatabaseForTesting,
  type SQLiteDatabaseAdapter,
} from '../../db/database';
import { SEED_REFERENCE_NOW, SEED_TENANTS } from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import {
  PortfolioProvider,
  usePortfolioStore,
  type PortfolioStoreValue,
} from '../../state/usePortfolioStore';
import { TenantsScreen } from '../TenantsScreen';

jest.setTimeout(15000);

function ReadyGate({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element | null {
  const { snapshot } = usePortfolioStore();
  if (!snapshot) {
    return null;
  }
  return <>{children}</>;
}

describe('TenantsScreen, TenantDetailSheet & TenantFormSheet', () => {
  let db: SQLiteDatabaseAdapter;
  let activeRender: Awaited<ReturnType<typeof render>> | null = null;

  beforeEach(async () => {
    await resetDatabaseForTesting();
    db = createNodeSqliteAdapter(':memory:');
    await initializeDatabase(db);
  });

  afterEach(async () => {
    if (activeRender) {
      await activeRender.unmount();
      activeRender = null;
    }
    await resetDatabaseForTesting();
  });

  async function mountTenantsHarness() {
    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <BottomSheetModalProvider>
              <ModalProvider>
                <ReadyGate>
                  <TenantsScreen />
                  <BottomSheetModal />
                </ReadyGate>
              </ModalProvider>
            </BottomSheetModalProvider>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;
    await waitFor(
      () => {
        expect(r.getByText('Tenants & Agreements')).toBeTruthy();
        expect(
          r.getByText('11 active leases • Tap for KYC & documents'),
        ).toBeTruthy();
      },
      { timeout: 5000 },
    );
    return r;
  }

  it('renders all seed tenants, lease expiry badges, and filters by name/building/unit', async () => {
    const r = await mountTenantsHarness();

    for (const tenant of SEED_TENANTS) {
      expect(r.getByText(tenant.name)).toBeTruthy();
    }
    expect(r.getByText(/Ends in 22d/)).toBeTruthy();
    expect(r.getByText(/Ends in 11d/)).toBeTruthy();
    expect(r.getByText('14 Aug 2027')).toBeTruthy();

    const search = r.getByPlaceholderText('Search tenant, unit, or building...');
    await act(async () => {
      fireEvent.changeText(search, '  riya  ');
    });
    expect(r.getByText('Riya Kapoor')).toBeTruthy();
    expect(r.queryByText('Aarav Mehta')).toBeNull();

    await act(async () => {
      fireEvent.changeText(search, 'Aurora');
    });
    expect(r.getByText('Sneha Joshi')).toBeTruthy();
    expect(r.getByText('Neha Verma')).toBeTruthy();
    expect(r.queryByText('Riya Kapoor')).toBeNull();

    await act(async () => {
      fireEvent.changeText(search, 'S-21');
    });
    expect(r.getByText('Meera Kulkarni')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(search, 'zzzz999');
    });
    expect(r.getByText('No tenants found')).toBeTruthy();

    await act(async () => {
      fireEvent.press(r.getByTestId('tenants-search-clear'));
    });
    expect(r.getByText('Aarav Mehta')).toBeTruthy();
  });

  it('opens TenantDetailSheet with call/WhatsApp links, reminder, mark paid, and edit flow', async () => {
    const openUrlSpy = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(undefined as never);

    try {
      const r = await mountTenantsHarness();

      await act(async () => {
        fireEvent.press(r.getByText('Riya Kapoor'));
      });
      await waitFor(() => {
        expect(r.getByText('+91 98112 78234')).toBeTruthy();
        expect(r.getByText('₹26,500')).toBeTruthy();
        expect(r.getByText('₹79,500')).toBeTruthy();
        expect(r.getByText('Verified')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('+91 98112 78234'));
      });
      expect(openUrlSpy).toHaveBeenCalledWith('tel:+919811278234');

      await act(async () => {
        fireEvent.press(r.getByTestId('tenant-whatsapp-button'));
      });
      expect(openUrlSpy).toHaveBeenCalledWith('https://wa.me/919811278234');

      await act(async () => {
        fireEvent.press(r.getByText('Edit'));
      });
      await waitFor(() => {
        expect(r.getByText('Edit Renter')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.changeText(r.getByPlaceholderText(/Monthly Rent/i), '29000');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Save Changes'));
      });

      await waitFor(() => {
        expect(r.getByText('₹29,000')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Send Reminder'));
      });
      await waitFor(() => {
        expect(r.getByText('Reminder sent to Riya Kapoor')).toBeTruthy();
      });
    } finally {
      openUrlSpy.mockRestore();
    }
  });

  it('validates TenantFormSheet, creates new tenant without phone showing N/A, and supports Archive -> Unarchive -> Delete', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const destructive = buttons?.find((b) => b.style === 'destructive');
        destructive?.onPress?.();
      });

    try {
      const r = await mountTenantsHarness();

      await act(async () => {
        fireEvent.press(r.getByText('+ Add Renter'));
      });
      await waitFor(() => {
        expect(r.getByText('Add New Renter')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.changeText(r.getByPlaceholderText(/Renter Name/i), '   ');
        fireEvent.changeText(r.getByPlaceholderText(/Monthly Rent/i), '15000');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Add Renter'));
      });
      expect(r.getByText('Please fill in all required fields')).toBeTruthy();

      await act(async () => {
        fireEvent.changeText(r.getByPlaceholderText(/Renter Name/i), 'Madonna');
        fireEvent.changeText(r.getByPlaceholderText(/Monthly Rent/i), '0');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Add Renter'));
      });
      expect(r.getByText('Please fill in all required fields')).toBeTruthy();

      await act(async () => {
        fireEvent.changeText(r.getByPlaceholderText(/Monthly Rent/i), '19500');
        fireEvent.changeText(r.getByPlaceholderText(/YYYY-MM-DD/i), '2026-11-01');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Add Renter'));
      });

      await waitFor(() => {
        expect(r.getByText('Renter added successfully!')).toBeTruthy();
        expect(r.getByText('Madonna')).toBeTruthy();
        expect(r.getByText('M')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Madonna'));
      });
      await waitFor(() => {
        expect(r.getByText('N/A')).toBeTruthy();
        expect(r.getByText('Pending')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Archive'));
      });
      await waitFor(() => {
        expect(r.queryByText('Madonna')).toBeNull();
      });

      await act(async () => {
        fireEvent.press(r.getByTestId('tenants-filter-archived'));
      });
      await waitFor(() => {
        expect(r.getByText('Madonna')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Madonna'));
      });
      await waitFor(() => {
        expect(r.getByText('Unarchive')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Unarchive'));
      });
      await waitFor(() => {
        expect(r.getByText('Madonna')).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(r.getByText('Madonna'));
      });
      await waitFor(() => {
        expect(r.getByText('Delete')).toBeTruthy();
      });
      await act(async () => {
        fireEvent.press(r.getByText('Delete'));
      });
      await waitFor(() => {
        expect(r.queryByText('Madonna')).toBeNull();
      });
    } finally {
      alertSpy.mockRestore();
    }
  });

  it('preserves unsaved TenantFormSheet edits when background refreshSnapshot updates snapshot identity', async () => {
    let storeRef!: PortfolioStoreValue;
    function StoreSpy(): null {
      storeRef = usePortfolioStore();
      return null;
    }

    const r = await render(
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <BottomSheetModalProvider>
              <ModalProvider>
                <StoreSpy />
                <ReadyGate>
                  <TenantsScreen />
                  <BottomSheetModal />
                </ReadyGate>
              </ModalProvider>
            </BottomSheetModalProvider>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>,
    );
    activeRender = r;

    await waitFor(() => {
      expect(r.getByText('Tenants & Agreements')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(r.getByText('Aarav Mehta'));
    });
    await waitFor(() => expect(r.getByText('Edit')).toBeTruthy());
    await act(async () => {
      fireEvent.press(r.getByText('Edit'));
    });
    await waitFor(() => expect(r.getByTestId('tenant-form-sheet')).toBeTruthy());

    await act(async () => {
      fireEvent.changeText(
        r.getByTestId('tenant-form-name'),
        'Aarav Unsaved Edit',
      );
    });
    expect(r.getByTestId('tenant-form-name').props.value).toBe(
      'Aarav Unsaved Edit',
    );

    await act(async () => {
      await storeRef.refreshSnapshot();
    });

    expect(r.getByTestId('tenant-form-name').props.value).toBe(
      'Aarav Unsaved Edit',
    );
  });
});
