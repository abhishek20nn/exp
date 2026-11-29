import type { DatabaseSync } from 'node:sqlite';

export interface BiometricMockState {
  hasHardware: boolean;
  isEnrolled: boolean;
  supportedTypes: number[];
  authSuccess: boolean;
  authError: string;
}

export interface SharedPayloadRecord {
  message?: string;
  title?: string;
  url?: string;
}

export interface SharedFileRecord {
  url: string;
  options?: Record<string, unknown>;
}

export interface CapturedViewRecord {
  target: unknown;
  options?: Record<string, unknown>;
  uri: string;
}

export interface AlertButtonRecord {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: (value?: string) => void;
}

export interface AlertRecord {
  title: string;
  message?: string;
  buttons?: AlertButtonRecord[];
}

export interface PersistenceRegistry {
  sqliteDbs: Map<string, DatabaseSync>;
  sqliteTxQueues: Map<string, Promise<void>>;
  sqliteInTx: Set<string>;
  sqliteNextError: string | null;
  secureStore: Map<string, string>;
  biometric: BiometricMockState;
  copiedTexts: string[];
  sharedPayloads: SharedPayloadRecord[];
  sharedFiles: SharedFileRecord[];
  capturedViews: CapturedViewRecord[];
  openedUrls: string[];
  alerts: AlertRecord[];
  autoConfirmAlert: 'confirm' | 'cancel' | 'none';
  shareResultMode: 'shared' | 'dismissed';
  fileSystemFiles: Map<string, string>;
  backPressListeners: Array<() => boolean | null | undefined>;
}

const GLOBAL_KEY = '__RENTLY_E2E_PERSISTENCE__';

function createDefaultBiometricState(): BiometricMockState {
  return {
    hasHardware: true,
    isEnrolled: true,
    supportedTypes: [1],
    authSuccess: true,
    authError: 'user_cancel',
  };
}

export function getPersistenceRegistry(): PersistenceRegistry {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    const registry: PersistenceRegistry = {
      sqliteDbs: new Map<string, DatabaseSync>(),
      sqliteTxQueues: new Map<string, Promise<void>>(),
      sqliteInTx: new Set<string>(),
      sqliteNextError: null,
      secureStore: new Map<string, string>(),
      biometric: createDefaultBiometricState(),
      copiedTexts: [],
      sharedPayloads: [],
      sharedFiles: [],
      capturedViews: [],
      openedUrls: [],
      alerts: [],
      autoConfirmAlert: 'none',
      shareResultMode: 'shared',
      fileSystemFiles: new Map<string, string>(),
      backPressListeners: [],
    };
    g[GLOBAL_KEY] = registry;
  }
  return g[GLOBAL_KEY] as PersistenceRegistry;
}

export function resetAllPersistence(): void {
  const registry = getPersistenceRegistry();

  for (const db of registry.sqliteDbs.values()) {
    try {
      db.close();
    } catch {
      // Ignore already-closed handle during reset
    }
  }
  registry.sqliteDbs.clear();
  registry.sqliteTxQueues.clear();
  registry.sqliteInTx.clear();
  registry.sqliteNextError = null;
  registry.secureStore.clear();
  registry.biometric = createDefaultBiometricState();
  registry.copiedTexts.length = 0;
  registry.sharedPayloads.length = 0;
  registry.sharedFiles.length = 0;
  registry.capturedViews.length = 0;
  registry.openedUrls.length = 0;
  registry.alerts.length = 0;
  registry.autoConfirmAlert = 'none';
  registry.shareResultMode = 'shared';
  registry.fileSystemFiles.clear();
  registry.backPressListeners.length = 0;
}
