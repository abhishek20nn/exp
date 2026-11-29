import { getPersistenceRegistry } from './persistenceRegistry';

export const AFTER_FIRST_UNLOCK = 0;
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1;
export const ALWAYS = 2;
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = 3;
export const ALWAYS_THIS_DEVICE_ONLY = 4;
export const WHEN_UNLOCKED = 5;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6;

export async function isAvailableAsync(): Promise<boolean> {
  return true;
}

export function canUseBiometricAuthentication(): boolean {
  return getPersistenceRegistry().biometric.hasHardware;
}

export async function getItemAsync(key: string): Promise<string | null> {
  return getPersistenceRegistry().secureStore.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  getPersistenceRegistry().secureStore.set(key, String(value));
}

export async function deleteItemAsync(key: string): Promise<void> {
  getPersistenceRegistry().secureStore.delete(key);
}

export function getItem(key: string): string | null {
  return getPersistenceRegistry().secureStore.get(key) ?? null;
}

export function setItem(key: string, value: string): void {
  getPersistenceRegistry().secureStore.set(key, String(value));
}

export function getSecureStoreSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of getPersistenceRegistry().secureStore.entries()) {
    out[k] = v;
  }
  return out;
}
