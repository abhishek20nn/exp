import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type {
  FinanceSubTab,
  ModalPayload,
  ModalPayloadMap,
  ModalType,
  NavigationTab,
  RentFilter,
} from '../../types/domain';

export interface ModalRendererProps<T extends ModalType = ModalType> {
  payload: ModalPayloadMap[T];
  onClose: () => void;
}

export type ModalRendererComponent<T extends ModalType = ModalType> =
  React.ComponentType<ModalRendererProps<T>>;

export type ModalRendererMap = Partial<{
  [K in ModalType]: ModalRendererComponent<K>;
}>;

const modalRendererRegistry = new Map<ModalType, ModalRendererComponent<any>>();
const registryListeners = new Set<() => void>();
let registryVersion = 0;

function notifyRegistryChange(): void {
  registryVersion += 1;
  for (const listener of registryListeners) {
    listener();
  }
}

function subscribeRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

function getRegistrySnapshot(): number {
  return registryVersion;
}

export function registerModalRenderer<T extends ModalType>(
  type: T,
  component: ModalRendererComponent<T>,
): void {
  const existing = modalRendererRegistry.get(type);
  if (existing === component) {
    return;
  }
  modalRendererRegistry.set(type, component as ModalRendererComponent<any>);
  notifyRegistryChange();
}

export function getRegisteredModalRenderer<T extends ModalType>(
  type: T,
): ModalRendererComponent<T> | undefined {
  return modalRendererRegistry.get(type) as ModalRendererComponent<T> | undefined;
}

export interface ModalContextValue {
  activeModal: ModalPayload | null;
  activeTab: NavigationTab;
  financeSubTab: FinanceSubTab;
  financeLedgerFilter: RentFilter;
  selectedPropertyId: string;
  setActiveTab: (tab: NavigationTab) => void;
  setFinanceSubTab: (subTab: FinanceSubTab) => void;
  setFinanceLedgerFilter: (filter: RentFilter) => void;
  setSelectedPropertyId: (propertyId: string) => void;
  navigateToFinance: (subTab: FinanceSubTab, ledgerFilter?: RentFilter) => void;
  openSheet: <T extends ModalType>(type: T, payload?: ModalPayloadMap[T]) => void;
  closeSheet: () => void;
  resolveRenderer: <T extends ModalType>(
    type: T,
  ) => ModalRendererComponent<T> | undefined;
}

const ModalContext = createContext<ModalContextValue | null>(null);

export interface ModalProviderProps {
  children: React.ReactNode;
  initialRenderers?: ModalRendererMap;
  initialPropertyId?: string;
}

export function ModalProvider({
  children,
  initialRenderers,
  initialPropertyId = 'prop-1',
}: ModalProviderProps): React.JSX.Element {
  const [activeModal, setActiveModal] = useState<ModalPayload | null>(null);
  const [activeTab, setActiveTab] = useState<NavigationTab>('home');
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>('ledger');
  const [financeLedgerFilter, setFinanceLedgerFilter] =
    useState<RentFilter>('all');
  const [selectedPropertyId, setSelectedPropertyId] =
    useState<string>(initialPropertyId);

  const version = useSyncExternalStore(
    subscribeRegistry,
    getRegistrySnapshot,
    getRegistrySnapshot,
  );

  const navigateToFinance = useCallback(
    (subTab: FinanceSubTab, ledgerFilter?: RentFilter) => {
      setFinanceSubTab(subTab);
      if (ledgerFilter !== undefined) {
        setFinanceLedgerFilter(ledgerFilter);
      } else if (subTab === 'ledger') {
        setFinanceLedgerFilter('all');
      }
      setActiveTab('finance');
    },
    [],
  );

  const openSheet = useCallback(
    <T extends ModalType>(type: T, payload?: ModalPayloadMap[T]) => {
      setActiveModal({ type, payload } as ModalPayload);
    },
    [],
  );

  const closeSheet = useCallback(() => {
    setActiveModal(null);
  }, []);

  const resolveRenderer = useCallback(
    <T extends ModalType>(type: T): ModalRendererComponent<T> | undefined => {
      void version;
      const override = initialRenderers?.[type] as
        | ModalRendererComponent<T>
        | undefined;
      return override ?? getRegisteredModalRenderer(type);
    },
    [initialRenderers, version],
  );

  const value = useMemo<ModalContextValue>(
    () => ({
      activeModal,
      activeTab,
      financeSubTab,
      financeLedgerFilter,
      selectedPropertyId,
      setActiveTab,
      setFinanceSubTab,
      setFinanceLedgerFilter,
      setSelectedPropertyId,
      navigateToFinance,
      openSheet,
      closeSheet,
      resolveRenderer,
    }),
    [
      activeModal,
      activeTab,
      financeSubTab,
      financeLedgerFilter,
      selectedPropertyId,
      navigateToFinance,
      openSheet,
      closeSheet,
      resolveRenderer,
    ],
  );

  return <ModalContext.Provider value={value}>{children}</ModalContext.Provider>;
}

export function useModal(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) {
    throw new Error('useModal must be used inside a ModalProvider');
  }
  return ctx;
}
