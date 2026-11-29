import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let capturedOnDismiss: (() => void) | undefined;
let presentCallCount = 0;

jest.mock('@gorhom/bottom-sheet', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const BottomSheetModal = ReactLib.forwardRef(
    (
      { children, onDismiss }: { children?: React.ReactNode; onDismiss?: () => void },
      ref: React.Ref<{ present: () => void; dismiss: () => void }>,
    ) => {
      capturedOnDismiss = onDismiss;
      const [open, setOpen] = ReactLib.useState(false);
      ReactLib.useImperativeHandle(ref, () => ({
        present: () => {
          presentCallCount += 1;
          setOpen(true);
        },
        // Intentionally do NOT invoke onDismiss synchronously to simulate native async animation
        dismiss: () => setOpen(false),
      }));
      return open
        ? ReactLib.createElement(RNView, { testID: 'async-mock-sheet' }, children)
        : null;
    },
  );
  return {
    __esModule: true,
    BottomSheetModal,
    BottomSheetScrollView: ({ children }: { children?: React.ReactNode }) =>
      ReactLib.createElement(RNView, {}, children),
    BottomSheetBackdrop: () => null,
  };
});

jest.mock('../modals/NotificationsSheet', () => ({
  NotificationsSheet: () => null,
}));
jest.mock('../modals/RecordRentSheet', () => ({
  RecordRentSheet: () => null,
}));
jest.mock('../modals/UnitDetailSheet', () => ({
  UnitDetailSheet: () => null,
}));
jest.mock('../modals/AddExpenseSheet', () => ({
  AddExpenseSheet: () => null,
}));
jest.mock('../modals/MonthlyBillingSheet', () => ({
  MonthlyBillingSheet: () => null,
}));
jest.mock('../modals/TenantDetailSheet', () => ({
  TenantDetailSheet: () => null,
}));
jest.mock('../modals/TenantFormSheet', () => ({
  TenantFormSheet: () => null,
}));

import { BottomSheetModal } from '../modals/BottomSheetModal';
import {
  ModalProvider,
  useModal,
  type ModalContextValue,
} from '../modals/ModalContext';

function StatefulTestSheet({
  payload,
}: {
  payload: { tenantId: string };
  onClose: () => void;
}): React.JSX.Element {
  const [counter, setCounter] = React.useState(0);
  return (
    <View>
      <Text testID="sheet-tenant-id">{payload.tenantId}</Text>
      <Text testID="sheet-counter">{String(counter)}</Text>
      <Pressable testID="inc-counter" onPress={() => setCounter((c) => c + 1)}>
        <Text>Inc</Text>
      </Pressable>
    </View>
  );
}

describe('BottomSheetModal race & identity keying', () => {
  beforeEach(() => {
    capturedOnDismiss = undefined;
    presentCallCount = 0;
  });

  it('ignores delayed onDismiss from a programmatically closed sheet after a new sheet opens', async () => {
    let modalCtx!: ModalContextValue;
    function Spy(): null {
      modalCtx = useModal();
      return null;
    }

    const r = await render(
      <ModalProvider
        initialRenderers={{
          notifications: () => <Text testID="notif-sheet">Notifications</Text>,
          record_rent: () => <Text testID="rent-sheet">Record Rent</Text>,
        }}
      >
        <Spy />
        <BottomSheetModal />
      </ModalProvider>,
    );

    await act(async () => {
      modalCtx.openSheet('notifications');
    });
    await waitFor(() => {
      expect(r.getByTestId('notif-sheet')).toBeTruthy();
    });
    const sheetADismiss = capturedOnDismiss;

    await act(async () => {
      modalCtx.closeSheet();
    });
    await act(async () => {
      modalCtx.openSheet('record_rent');
    });
    await waitFor(() => {
      expect(r.getByTestId('rent-sheet')).toBeTruthy();
      expect(modalCtx.activeModal?.type).toBe('record_rent');
    });

    // Delayed onDismiss from the closed notifications sheet arrives now
    await act(async () => {
      sheetADismiss?.();
    });

    expect(modalCtx.activeModal?.type).toBe('record_rent');
    expect(r.getByTestId('rent-sheet')).toBeTruthy();
  });

  it('does not desync when present() cancels an in-flight dismiss() and allows swiping down Sheet B then opening Sheet C', async () => {
    let modalCtx!: ModalContextValue;
    function Spy(): null {
      modalCtx = useModal();
      return null;
    }

    const r = await render(
      <ModalProvider
        initialRenderers={{
          notifications: () => <Text testID="notif-sheet">Notifications</Text>,
          record_rent: () => <Text testID="rent-sheet">Record Rent</Text>,
        }}
      >
        <Spy />
        <BottomSheetModal />
      </ModalProvider>,
    );

    // 1. Open Sheet A
    await act(async () => {
      modalCtx.openSheet('notifications');
    });
    await waitFor(() => {
      expect(r.getByTestId('notif-sheet')).toBeTruthy();
    });
    expect(presentCallCount).toBe(1);

    // 2. Programmatic closeSheet() then immediate openSheet() before Sheet A emits onDismiss
    await act(async () => {
      modalCtx.closeSheet();
    });
    await act(async () => {
      modalCtx.openSheet('record_rent');
    });
    await waitFor(() => {
      expect(r.getByTestId('rent-sheet')).toBeTruthy();
      expect(modalCtx.activeModal?.type).toBe('record_rent');
    });
    expect(presentCallCount).toBe(2);

    // 3. Single user swipe-down / backdrop onDismiss on Sheet B immediately closes activeModal to null
    await act(async () => {
      capturedOnDismiss?.();
    });
    await waitFor(() => {
      expect(modalCtx.activeModal).toBeNull();
      expect(r.queryByTestId('rent-sheet')).toBeNull();
    });

    // 4. Opening Sheet C invokes present() cleanly
    await act(async () => {
      modalCtx.openSheet('notifications');
    });
    await waitFor(() => {
      expect(modalCtx.activeModal?.type).toBe('notifications');
      expect(r.getByTestId('notif-sheet')).toBeTruthy();
    });
    expect(presentCallCount).toBe(3);
  });

  it('remounts renderer cleanly via identity key when switching monthly_billing tenants directly', async () => {
    let modalCtx!: ModalContextValue;
    function Spy(): null {
      modalCtx = useModal();
      return null;
    }

    const r = await render(
      <ModalProvider
        initialRenderers={{
          monthly_billing: StatefulTestSheet as never,
        }}
      >
        <Spy />
        <BottomSheetModal />
      </ModalProvider>,
    );

    await act(async () => {
      modalCtx.openSheet('monthly_billing', {
        tenantId: 't-1',
        unitId: 'U-101',
        month: 11,
        year: 2026,
      });
    });

    await act(async () => {
      fireEvent.press(r.getByTestId('inc-counter'));
    });
    expect(r.getByTestId('sheet-tenant-id').props.children).toBe('t-1');
    expect(r.getByTestId('sheet-counter').props.children).toBe('1');

    await act(async () => {
      modalCtx.openSheet('monthly_billing', {
        tenantId: 't-2',
        unitId: 'U-102',
        month: 11,
        year: 2026,
      });
    });

    expect(r.getByTestId('sheet-tenant-id').props.children).toBe('t-2');
    expect(r.getByTestId('sheet-counter').props.children).toBe('0');
  });
});
