import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from '@testing-library/react-native';
import { attachReactNativeIoSpies } from '../mocks/ioDoubles';
import {
  getPersistenceRegistry,
  resetAllPersistence,
} from '../mocks/persistenceRegistry';

export type TabLabel = 'Home' | 'Properties' | 'Finance' | 'Tenants' | 'Profile';
export type AppRenderResult = Awaited<ReturnType<typeof render>>;

function getFreshAppComponent(): React.ComponentType {
  return (require('../../App') as { default: React.ComponentType }).default;
}

export function resetDeviceState(): void {
  resetAllPersistence();
}

export async function mountApp(): Promise<AppRenderResult> {
  const FreshApp = getFreshAppComponent();
  const rendered = await render(React.createElement(FreshApp));
  await waitFor(() => {
    expect(rendered.getAllByText(/RENTLY\.|Welcome Back/i).length).toBeGreaterThan(0);
  });
  return rendered;
}

export async function restartApp(
  previousRender?: AppRenderResult,
): Promise<AppRenderResult> {
  if (previousRender) {
    await previousRender.unmount();
  } else {
    await cleanup();
  }

  jest.resetModules();

  getPersistenceRegistry().backPressListeners.length = 0;
  attachReactNativeIoSpies(require('react-native') as never);

  const FreshApp = getFreshAppComponent();
  const nextRender = await render(React.createElement(FreshApp));
  await waitFor(() => {
    expect(
      nextRender.getAllByText(/RENTLY\.|Welcome Back/i).length,
    ).toBeGreaterThan(0);
  });
  return nextRender;
}

export async function pressTab(
  rendered: AppRenderResult,
  tab: TabLabel,
): Promise<void> {
  const matches = rendered.getAllByText(tab);
  const target = matches[matches.length - 1];
  await act(async () => {
    fireEvent.press(target);
  });
}

export async function tapElement(
  target: Parameters<typeof fireEvent.press>[0],
): Promise<void> {
  await act(async () => {
    fireEvent.press(target);
  });
}

export async function tapText(
  rendered: AppRenderResult,
  pattern: string | RegExp,
  index = 0,
): Promise<void> {
  const matches = rendered.getAllByText(pattern);
  const target = matches[index];
  if (!target) {
    throw new Error(`No element matched text ${String(pattern)} at index ${index}`);
  }
  await act(async () => {
    fireEvent.press(target);
  });
}

export async function openBillForTenant(
  rendered: AppRenderResult,
  tenantName: string,
): Promise<void> {
  await pressTab(rendered, 'Finance');
  await waitFor(() => {
    expect(rendered.getByText('Finance & Rent')).toBeTruthy();
  });
  await tapText(rendered, 'Ledger');
  await waitFor(() => {
    expect(rendered.getAllByText(tenantName).length).toBeGreaterThan(0);
  });
  await tapText(rendered, tenantName);
  await waitFor(() => {
    expect(rendered.getByText(/Calculate & Save/i)).toBeTruthy();
  });
}

export async function changeInputByPlaceholder(
  rendered: AppRenderResult,
  placeholder: string | RegExp,
  value: string,
): Promise<void> {
  const input = rendered.getByPlaceholderText(placeholder);
  await act(async () => {
    fireEvent.changeText(input, value);
  });
}

export async function changeTopmostInputByPlaceholder(
  rendered: AppRenderResult,
  placeholder: string | RegExp,
  value: string,
): Promise<void> {
  const matches = rendered.getAllByPlaceholderText(placeholder);
  const input = matches[matches.length - 1];
  if (!input) {
    throw new Error(`No input matched placeholder ${String(placeholder)}`);
  }
  await act(async () => {
    fireEvent.changeText(input, value);
  });
}

export async function simulateHardwareBackPress(): Promise<boolean> {
  const listeners = [...getPersistenceRegistry().backPressListeners].reverse();
  let handled = false;
  await act(async () => {
    for (const listener of listeners) {
      if (listener() === true) {
        handled = true;
        break;
      }
    }
  });
  return handled;
}

export async function pressCloseButton(
  rendered: AppRenderResult,
): Promise<void> {
  const byLabel = rendered.queryAllByLabelText(/Close|Back/i);
  const target =
    (byLabel.length > 0 ? byLabel[byLabel.length - 1] : null) ??
    rendered.queryByTestId('modal-close-button') ??
    rendered.queryByTestId('lucide-X') ??
    rendered.queryByTestId('lucide-ArrowLeft') ??
    rendered.queryByText('X') ??
    rendered.queryByText('✕');

  if (!target) {
    throw new Error('Could not find modal close/back button');
  }
  await act(async () => {
    fireEvent.press(target);
  });
}

export async function triggerReadingDatePicker(
  rendered: AppRenderResult,
  date: Date,
  pickerIndex: 'first' | 'last' = 'first',
): Promise<void> {
  let pickers = rendered.queryAllByTestId('datetime-picker');
  if (pickers.length === 0) {
    const triggers = rendered.queryAllByText(/Reading Date|Select Date/i);
    const trigger =
      pickerIndex === 'last' ? triggers[triggers.length - 1] : triggers[0];
    if (trigger) {
      await act(async () => {
        fireEvent.press(trigger);
      });
      pickers = rendered.queryAllByTestId('datetime-picker');
    }
  }
  if (pickers.length > 0) {
    const target =
      pickerIndex === 'last' ? pickers[pickers.length - 1] : pickers[0];
    await act(async () => {
      fireEvent(target, 'change', { type: 'set' }, date);
    });
    return;
  }

  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const dateInputs = rendered.queryAllByPlaceholderText(/YYYY-MM-DD|Reading Date/i);
  const inputTarget =
    pickerIndex === 'last'
      ? dateInputs[dateInputs.length - 1]
      : dateInputs[0];
  if (inputTarget) {
    await act(async () => {
      fireEvent.changeText(inputTarget, iso);
    });
    return;
  }
  throw new Error('Could not find datetime-picker or Reading Date trigger/input');
}

export async function triggerAllReadingDatePickers(
  rendered: AppRenderResult,
  date: Date,
): Promise<void> {
  const existing = rendered.queryAllByTestId('datetime-picker');
  if (existing.length > 0) {
    for (const picker of existing) {
      await act(async () => {
        fireEvent(picker, 'change', { type: 'set' }, date);
      });
    }
    return;
  }

  const triggers = rendered.queryAllByText(/Reading Date|Select Date/i);
  if (triggers.length > 0) {
    for (const trigger of triggers) {
      await act(async () => {
        fireEvent.press(trigger);
      });
      const pickers = rendered.queryAllByTestId('datetime-picker');
      const latest = pickers[pickers.length - 1];
      if (latest) {
        await act(async () => {
          fireEvent(latest, 'change', { type: 'set' }, date);
        });
      }
    }
    return;
  }

  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const dateInputs = rendered.queryAllByPlaceholderText(/YYYY-MM-DD|Reading Date/i);
  if (dateInputs.length > 0) {
    for (const input of dateInputs) {
      await act(async () => {
        fireEvent.changeText(input, iso);
      });
    }
    return;
  }

  throw new Error('Could not find any datetime-picker or Reading Date trigger/input');
}

export async function selectUnitInTenantFormIfPresent(
  rendered: AppRenderResult,
  unitPattern: RegExp = /U-202|Unit 202|202/i,
): Promise<void> {
  const modalHost = rendered.queryByTestId('gorhom-bottom-sheet-modal-host');
  const scope = modalHost ? within(modalHost) : rendered;
  const trigger =
    scope.queryByLabelText(/Select Unit|Assign Unit|Unit/i) ??
    scope.queryByText(/Select Unit|Assign Unit/i);
  if (trigger) {
    await act(async () => {
      fireEvent.press(trigger);
    });
  }
  const unitMatches = modalHost
    ? scope.queryAllByText(unitPattern)
    : rendered.queryAllByText(/U-202|Unit 202/i);
  if (unitMatches.length > 0) {
    await act(async () => {
      fireEvent.press(unitMatches[unitMatches.length - 1]);
    });
  }
}

export async function openNotificationsSheet(
  rendered: AppRenderResult,
): Promise<void> {
  const bell =
    rendered.queryByLabelText(/Action Alerts|Notifications/i) ??
    rendered.queryByTestId('alerts-bell-button') ??
    rendered.getByTestId('lucide-Bell');
  await act(async () => {
    fireEvent.press(bell);
  });
  await waitFor(() => {
    expect(rendered.getByText('Action Alerts')).toBeTruthy();
  });
}

export async function openRecordRentSheet(
  rendered: AppRenderResult,
): Promise<void> {
  await tapText(rendered, 'Record Rent');
  await waitFor(() => {
    expect(rendered.getByText('Record Rent Payment')).toBeTruthy();
  });
}

export async function openAddExpenseSheetFromHome(
  rendered: AppRenderResult,
): Promise<void> {
  await tapText(rendered, 'Log Expense');
  await waitFor(() => {
    expect(rendered.getByText('Log Property Expense')).toBeTruthy();
  });
}
