import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastBanner, ToastProvider, useToast } from '../ToastBanner';

function ToastHarness(): React.JSX.Element {
  const { showToast } = useToast();
  return (
    <>
      <Pressable onPress={() => showToast('First toast')}>
        <Text>Trigger First</Text>
      </Pressable>
      <Pressable onPress={() => showToast('Second toast', 'lavender')}>
        <Text>Trigger Second</Text>
      </Pressable>
      <Pressable onPress={() => showToast('   ')}>
        <Text>Trigger Empty</Text>
      </Pressable>
    </>
  );
}

describe('ToastBanner', () => {
  it('auto-dismisses after 2400ms', async () => {
    jest.useFakeTimers();
    const r = await render(
      <SafeAreaProvider>
        <ToastProvider>
          <ToastHarness />
          <ToastBanner />
        </ToastProvider>
      </SafeAreaProvider>,
    );

    await act(async () => {
      fireEvent.press(r.getByText('Trigger First'));
    });
    expect(r.getByText('First toast')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(2399);
    });
    expect(r.getByText('First toast')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(r.queryByText('First toast')).toBeNull();
  });

  it('resets the 2400ms timer when a consecutive toast is shown', async () => {
    jest.useFakeTimers();
    const r = await render(
      <SafeAreaProvider>
        <ToastProvider>
          <ToastHarness />
          <ToastBanner />
        </ToastProvider>
      </SafeAreaProvider>,
    );

    await act(async () => {
      fireEvent.press(r.getByText('Trigger First'));
    });
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    await act(async () => {
      fireEvent.press(r.getByText('Trigger Second'));
    });
    expect(r.getByText('Second toast')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(r.getByText('Second toast')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    expect(r.queryByText('Second toast')).toBeNull();
  });

  it('ignores empty or whitespace-only toast messages', async () => {
    const r = await render(
      <SafeAreaProvider>
        <ToastProvider>
          <ToastHarness />
          <ToastBanner />
        </ToastProvider>
      </SafeAreaProvider>,
    );

    await act(async () => {
      fireEvent.press(r.getByText('Trigger Empty'));
    });
    expect(r.queryByTestId('toast-banner')).toBeNull();
  });

  it('cleans up active timer on unmount without throwing', async () => {
    jest.useFakeTimers();
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const r = await render(
      <SafeAreaProvider>
        <ToastProvider>
          <ToastHarness />
          <ToastBanner />
        </ToastProvider>
      </SafeAreaProvider>,
    );

    await act(async () => {
      fireEvent.press(r.getByText('Trigger First'));
    });
    await r.unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});
