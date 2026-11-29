import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import {
  getPersistenceRegistry,
  type AlertButtonRecord,
  type AlertRecord,
  type SharedPayloadRecord,
} from './persistenceRegistry';

export const mockClipboard = {
  setStringAsync: jest.fn(async (text: string): Promise<boolean> => {
    getPersistenceRegistry().copiedTexts.push(text);
    return true;
  }),
  getStringAsync: jest.fn(async (): Promise<string> => {
    const list = getPersistenceRegistry().copiedTexts;
    return list.length > 0 ? list[list.length - 1] : '';
  }),
  hasStringAsync: jest.fn(async (): Promise<boolean> => {
    return getPersistenceRegistry().copiedTexts.length > 0;
  }),
};

export const mockSharing = {
  isAvailableAsync: jest.fn(async (): Promise<boolean> => true),
  shareAsync: jest.fn(
    async (url: string, options?: Record<string, unknown>): Promise<void> => {
      getPersistenceRegistry().sharedFiles.push({ url, options });
    },
  ),
};

export const mockCaptureRef = jest.fn(
  async (
    target: unknown,
    options?: Record<string, unknown>,
  ): Promise<string> => {
    const uri = 'file:///mock-cache/rently-bill.png';
    getPersistenceRegistry().capturedViews.push({ target, options, uri });
    return uri;
  },
);

export const MockViewShot = React.forwardRef<
  { capture: () => Promise<string> },
  {
    children?: React.ReactNode;
    options?: Record<string, unknown>;
    style?: StyleProp<ViewStyle>;
  }
>(({ children, options, ...rest }, ref) => {
  React.useImperativeHandle(ref, () => ({
    capture: async () => mockCaptureRef('ViewShotRef', options),
  }));
  return React.createElement(View, { testID: 'mock-view-shot', ...rest }, children);
});

export function recordSharedPayload(payload: SharedPayloadRecord) {
  const registry = getPersistenceRegistry();
  registry.sharedPayloads.push(payload);
  if (registry.shareResultMode === 'dismissed') {
    return { action: 'dismissedAction' };
  }
  return { action: 'sharedAction' };
}

export function setShareResultMode(mode: 'shared' | 'dismissed'): void {
  getPersistenceRegistry().shareResultMode = mode;
}

export function recordOpenedUrl(url: string): void {
  getPersistenceRegistry().openedUrls.push(url);
}

export function canOpenMockUrl(url: string): boolean {
  return /^(upi:\/\/|tel:|https?:\/\/|whatsapp:\/\/|mailto:)/i.test(url);
}

export function recordAlert(
  title: string,
  message?: string,
  buttons?: AlertButtonRecord[],
): void {
  const registry = getPersistenceRegistry();
  const entry: AlertRecord = { title, message, buttons };
  registry.alerts.push(entry);

  if (registry.autoConfirmAlert === 'confirm' && buttons && buttons.length > 0) {
    const confirmBtn =
      buttons.find(
        (b) =>
          b.style === 'destructive' ||
          (b.style !== 'cancel' &&
            !/cancel|no/i.test(b.text ?? '')),
      ) ?? buttons[buttons.length - 1];
    confirmBtn?.onPress?.();
  } else if (
    registry.autoConfirmAlert === 'cancel' &&
    buttons &&
    buttons.length > 0
  ) {
    const cancelBtn =
      buttons.find(
        (b) => b.style === 'cancel' || /cancel|no/i.test(b.text ?? ''),
      ) ?? buttons[0];
    cancelBtn?.onPress?.();
  }
}

export function setAutoConfirmAlert(mode: 'confirm' | 'cancel' | 'none'): void {
  getPersistenceRegistry().autoConfirmAlert = mode;
}

export function triggerLastAlertButton(textMatcher: string | RegExp): boolean {
  const alerts = getPersistenceRegistry().alerts;
  const latest = alerts[alerts.length - 1];
  if (!latest?.buttons) {
    return false;
  }
  const btn = latest.buttons.find((b) => {
    const label = b.text ?? '';
    return typeof textMatcher === 'string'
      ? label.toLowerCase().includes(textMatcher.toLowerCase())
      : textMatcher.test(label);
  });
  if (!btn) {
    return false;
  }
  btn.onPress?.();
  return true;
}

export function attachReactNativeIoSpies(rnModule: {
  Share: { share: (content: SharedPayloadRecord) => Promise<unknown> };
  Linking: {
    canOpenURL: (url: string) => Promise<boolean>;
    openURL: (url: string) => Promise<unknown>;
  };
  Alert: {
    alert: (
      title: string,
      message?: string,
      buttons?: AlertButtonRecord[],
    ) => void;
  };
  BackHandler?: {
    addEventListener: (
      eventName: string,
      handler: () => boolean | null | undefined,
    ) => { remove: () => void };
  };
}): void {
  jest
    .spyOn(rnModule.Share, 'share')
    .mockImplementation(async (content) => recordSharedPayload(content));

  jest
    .spyOn(rnModule.Linking, 'canOpenURL')
    .mockImplementation(async (url: string) => canOpenMockUrl(url));

  jest
    .spyOn(rnModule.Linking, 'openURL')
    .mockImplementation(async (url: string) => {
      recordOpenedUrl(url);
      return true;
    });

  jest
    .spyOn(rnModule.Alert, 'alert')
    .mockImplementation((title, message, buttons) => {
      recordAlert(title, message, buttons);
    });

  if (
    rnModule.BackHandler &&
    typeof rnModule.BackHandler.addEventListener === 'function'
  ) {
    jest
      .spyOn(rnModule.BackHandler, 'addEventListener')
      .mockImplementation(
        (eventName: string, handler: () => boolean | null | undefined) => {
          if (
            eventName === 'hardwareBackPress' &&
            typeof handler === 'function'
          ) {
            const listeners = getPersistenceRegistry().backPressListeners;
            listeners.push(handler);
            return {
              remove: () => {
                const idx = listeners.lastIndexOf(handler);
                if (idx >= 0) {
                  listeners.splice(idx, 1);
                }
              },
            };
          }
          return { remove: () => undefined };
        },
      );
  }
}

export function getIoCaptures() {
  const registry = getPersistenceRegistry();
  return {
    copiedTexts: registry.copiedTexts,
    sharedPayloads: registry.sharedPayloads,
    sharedFiles: registry.sharedFiles,
    capturedViews: registry.capturedViews,
    openedUrls: registry.openedUrls,
    alerts: registry.alerts,
  };
}
