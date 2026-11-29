import {
  getPersistenceRegistry,
  type BiometricMockState,
} from './persistenceRegistry';

export enum AuthenticationType {
  FINGERPRINT = 1,
  FACIAL_RECOGNITION = 2,
  IRIS = 3,
}

export enum SecurityLevel {
  NONE = 0,
  SECRET = 1,
  BIOMETRIC_WEAK = 2,
  BIOMETRIC_STRONG = 3,
}

export function setBiometricMock(partial: Partial<BiometricMockState>): void {
  const registry = getPersistenceRegistry();
  registry.biometric = {
    ...registry.biometric,
    ...partial,
  };
}

export function resetBiometricMock(): void {
  getPersistenceRegistry().biometric = {
    hasHardware: true,
    isEnrolled: true,
    supportedTypes: [AuthenticationType.FINGERPRINT],
    authSuccess: true,
    authError: 'user_cancel',
  };
}

export async function hasHardwareAsync(): Promise<boolean> {
  return getPersistenceRegistry().biometric.hasHardware;
}

export async function isEnrolledAsync(): Promise<boolean> {
  const state = getPersistenceRegistry().biometric;
  return state.hasHardware && state.isEnrolled;
}

export async function supportedAuthenticationTypesAsync(): Promise<
  AuthenticationType[]
> {
  const state = getPersistenceRegistry().biometric;
  return state.hasHardware ? (state.supportedTypes as AuthenticationType[]) : [];
}

export async function getEnrolledLevelAsync(): Promise<SecurityLevel> {
  const state = getPersistenceRegistry().biometric;
  if (!state.hasHardware || !state.isEnrolled) {
    return SecurityLevel.NONE;
  }
  return SecurityLevel.BIOMETRIC_STRONG;
}

export async function authenticateAsync(): Promise<
  { success: true } | { success: false; error: string }
> {
  const state = getPersistenceRegistry().biometric;
  if (!state.hasHardware) {
    return { success: false, error: 'not_available' };
  }
  if (!state.isEnrolled) {
    return { success: false, error: 'not_enrolled' };
  }
  if (state.authSuccess) {
    return { success: true };
  }
  return { success: false, error: state.authError || 'user_cancel' };
}

export async function cancelAuthenticate(): Promise<void> {
  // No-op
}
