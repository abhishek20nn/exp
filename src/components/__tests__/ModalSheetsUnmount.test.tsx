import React, { useEffect } from 'react';
import { Alert, Text } from 'react-native';
import {
  act,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  initializeDatabase,
  resetDatabaseForTesting,
  type SQLiteDatabaseAdapter,
} from '../../db/database';
import { getPortfolioSnapshot } from '../../db/repository';
import {
  DEFAULT_PERIOD_MONTH,
  DEFAULT_PERIOD_YEAR,
  SEED_REFERENCE_NOW,
} from '../../db/seed';
import { createNodeSqliteAdapter } from '../../db/__tests__/nodeSqliteAdapter';
import {
  PortfolioProvider,
  usePortfolioStore,
} from '../../state/usePortfolioStore';
import { ToastBanner, ToastProvider } from '../ToastBanner';
import { AddExpenseSheet } from '../modals/AddExpenseSheet';
import {
  ModalProvider,
  useModal,
  type ModalContextValue,
} from '../modals/ModalContext';
import { NotificationsSheet } from '../modals/NotificationsSheet';
import { RecordRentSheet } from '../modals/RecordRentSheet';
import { TenantDetailSheet } from '../modals/TenantDetailSheet';
import { TenantFormSheet } from '../modals/TenantFormSheet';
import { UnitDetailSheet } from '../modals/UnitDetailSheet';

jest.setTimeout(30000);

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

function ModalSpy({
  onModal,
}: {
  onModal: (ctx: ModalContextValue) => void;
}): React.JSX.Element {
  const ctx = useModal();
  useEffect(() => {
    onModal(ctx);
  }, [ctx, onModal]);
  return (
    <Text testID="active-modal-type">{ctx.activeModal?.type ?? 'none'}</Text>
  );
}

describe('Gap 15: Modal sheet renderers discard post-unmount async continuations', () => {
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

  function installNextTxGate() {
    const origWithTx = db.withTransactionAsync.bind(db);
    let armed = true;
    let releaseTx!: () => void;
    const txWait = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let resolveHit!: () => void;
    const txHit = new Promise<void>((resolve) => {
      resolveHit = resolve;
    });
    db.withTransactionAsync = async (task) => {
      if (armed) {
        armed = false;
        resolveHit();
        await txWait;
      }
      return origWithTx(task);
    };
    return {
      txHit,
      releaseTx,
      restore: () => {
        db.withTransactionAsync = origWithTx;
      },
    };
  }

  function renderSwitchable(
    initialShow: boolean,
    renderChild: (onClose: () => void) => React.ReactNode,
    onClose: jest.Mock,
    onModalCtx?: (ctx: ModalContextValue) => void,
  ) {
    const Harness = ({ show }: { show: boolean }) => (
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={SEED_REFERENCE_NOW}>
          <ToastProvider>
            <ModalProvider>
              {onModalCtx ? <ModalSpy onModal={onModalCtx} /> : null}
              <ToastBanner />
              <ReadyGate>{show ? renderChild(onClose) : null}</ReadyGate>
            </ModalProvider>
          </ToastProvider>
        </PortfolioProvider>
      </SafeAreaProvider>
    );
    return { Harness };
  }

  it('TenantFormSheet (edit) does not call openSheet or showToast when unmounted while saveTenant is in flight', async () => {
    const onClose = jest.fn();
    let modalCtx!: ModalContextValue;
    const { Harness } = renderSwitchable(
      true,
      (close) => (
        <TenantFormSheet payload={{ tenantId: 't-1' }} onClose={close} />
      ),
      onClose,
      (ctx) => {
        modalCtx = ctx;
      },
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('tenant-form-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      await act(async () => {
        fireEvent.changeText(r.getByTestId('tenant-form-name'), 'Aarav Updated');
      });
      await act(async () => {
        fireEvent.press(r.getByTestId('tenant-form-submit'));
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);
      expect(r.queryByTestId('tenant-form-sheet')).toBeNull();

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(modalCtx.activeModal).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(r.queryByText('Tenant updated successfully!')).toBeNull();

      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db, now: SEED_REFERENCE_NOW },
      );
      expect(snap.tenants.find((t) => t.tenant.id === 't-1')?.tenant.name).toBe(
        'Aarav Updated',
      );
    } finally {
      gate.restore();
    }
  });

  it('AddExpenseSheet does not call onClose (which would dismiss replacement sheet) when unmounted during logExpense', async () => {
    const onClose = jest.fn();
    let modalCtx!: ModalContextValue;
    const { Harness } = renderSwitchable(
      true,
      (close) => <AddExpenseSheet payload={undefined} onClose={close} />,
      onClose,
      (ctx) => {
        modalCtx = ctx;
      },
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('add-expense-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      await act(async () => {
        fireEvent.changeText(
          r.getByPlaceholderText(/Water Tank Cleaning/i),
          'Async Pipe Fix',
        );
        fireEvent.changeText(r.getByPlaceholderText('2500'), '750');
      });
      await act(async () => {
        fireEvent.press(r.getByText('Save Expense'));
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);
      await act(async () => {
        modalCtx.openSheet('notifications');
      });
      expect(r.getByTestId('active-modal-type').props.children).toBe(
        'notifications',
      );

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(r.getByTestId('active-modal-type').props.children).toBe(
        'notifications',
      );
      expect(r.queryByText('Expense added to ledger')).toBeNull();

      const snap = await getPortfolioSnapshot(
        DEFAULT_PERIOD_MONTH,
        DEFAULT_PERIOD_YEAR,
        { db, now: SEED_REFERENCE_NOW },
      );
      expect(
        snap.expenses.some((exp) => exp.title === 'Async Pipe Fix'),
      ).toBe(true);
    } finally {
      gate.restore();
    }
  });

  it('RecordRentSheet does not call onClose or showToast when unmounted during markRentPaid', async () => {
    const onClose = jest.fn();
    const { Harness } = renderSwitchable(
      true,
      (close) => <RecordRentSheet payload={undefined} onClose={close} />,
      onClose,
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('record-rent-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      const collectButtons = r.getAllByText('Collect');
      await act(async () => {
        fireEvent.press(collectButtons[0]);
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(r.queryByText(/rent as paid/i)).toBeNull();
    } finally {
      gate.restore();
    }
  });

  it('UnitDetailSheet does not call onClose or showToast when unmounted during markRentPaid', async () => {
    const onClose = jest.fn();
    const { Harness } = renderSwitchable(
      true,
      (close) => (
        <UnitDetailSheet
          payload={{ propertyId: 'prop-1', unitId: 'U-102' }}
          onClose={close}
        />
      ),
      onClose,
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('unit-detail-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      await act(async () => {
        fireEvent.press(r.getByText('Mark Rent Paid'));
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(r.queryByText('Marked U-102 rent as paid')).toBeNull();
    } finally {
      gate.restore();
    }
  });

  it('NotificationsSheet does not call onClose or showToast when unmounted during markRentPaid', async () => {
    const onClose = jest.fn();
    const { Harness } = renderSwitchable(
      true,
      (close) => <NotificationsSheet payload={undefined} onClose={close} />,
      onClose,
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('notifications-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      const markPaidBtns = r.getAllByText('Mark Paid');
      await act(async () => {
        fireEvent.press(markPaidBtns[0]);
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(r.queryByText(/rent as paid/i)).toBeNull();
    } finally {
      gate.restore();
    }
  });

  it('TenantDetailSheet does not call onClose or showToast when unmounted during markRentPaid or archive', async () => {
    const onClose = jest.fn();
    const { Harness } = renderSwitchable(
      true,
      (close) => <TenantDetailSheet payload={{ tenantId: 't-2' }} onClose={close} />,
      onClose,
    );

    const r = await render(<Harness show />);
    activeRender = r;
    await waitFor(() => {
      expect(r.getByTestId('tenant-detail-sheet')).toBeTruthy();
    });

    const gate = installNextTxGate();
    try {
      await act(async () => {
        fireEvent.press(r.getByTestId('tenant-mark-paid-button'));
        await gate.txHit;
      });

      await r.rerender(<Harness show={false} />);

      await act(async () => {
        gate.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(r.queryByText('Marked U-102 rent as paid')).toBeNull();
    } finally {
      gate.restore();
    }

    // Verify archive path on another tenant also guards post-unmount onClose/showToast
    const onClose2 = jest.fn();
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const destructive = buttons?.find((b) => b.style === 'destructive');
        destructive?.onPress?.();
      });

    const { Harness: Harness2 } = renderSwitchable(
      true,
      (close) => <TenantDetailSheet payload={{ tenantId: 't-1' }} onClose={close} />,
      onClose2,
    );
    const r2 = await render(<Harness2 show />);
    activeRender = r2;
    await waitFor(() => {
      expect(r2.getByTestId('tenant-detail-sheet')).toBeTruthy();
    });

    const gate2 = installNextTxGate();
    try {
      await act(async () => {
        fireEvent.press(r2.getByTestId('tenant-archive-button'));
        await gate2.txHit;
      });

      await r2.rerender(<Harness2 show={false} />);

      await act(async () => {
        gate2.releaseTx();
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      });

      expect(onClose2).not.toHaveBeenCalled();
      expect(r2.queryByText('Archived Aarav Mehta')).toBeNull();
    } finally {
      gate2.restore();
      alertSpy.mockRestore();
    }
  });
});
