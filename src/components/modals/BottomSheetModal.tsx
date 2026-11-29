import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetModal as GorhomBottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { X } from 'lucide-react-native';
import { THEME } from '../../theme';
import type { ModalPayload, ModalType } from '../../types/domain';
import { registerModalRenderer, useModal } from './ModalContext';
import { AddExpenseSheet } from './AddExpenseSheet';
import { MonthlyBillingSheet } from './MonthlyBillingSheet';
import { NotificationsSheet } from './NotificationsSheet';
import { RecordRentSheet } from './RecordRentSheet';
import { TenantDetailSheet } from './TenantDetailSheet';
import { TenantFormSheet } from './TenantFormSheet';
import { UnitDetailSheet } from './UnitDetailSheet';

registerModalRenderer('notifications', NotificationsSheet);
registerModalRenderer('record_rent', RecordRentSheet);
registerModalRenderer('unit_detail', UnitDetailSheet);
registerModalRenderer('add_expense', AddExpenseSheet);
registerModalRenderer('monthly_billing', MonthlyBillingSheet);
registerModalRenderer('tenant_detail', TenantDetailSheet);
registerModalRenderer('tenant_form', TenantFormSheet);

function UnregisteredModalPlaceholder({
  modalType,
  onClose,
}: {
  modalType: ModalType;
  onClose: () => void;
}): React.JSX.Element {
  return (
    <View testID={`modal-placeholder-${modalType}`} style={styles.placeholder}>
      <View style={styles.placeholderHeader}>
        <Text style={styles.placeholderTitle}>Sheet Unavailable</Text>
        <Pressable
          testID="modal-close-button"
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          onPress={onClose}
          style={styles.placeholderClose}
        >
          <X size={16} color={THEME.colors.textSecondary} />
        </Pressable>
      </View>
      <Text style={styles.placeholderBody}>
        This workflow module ({modalType}) is scheduled for registration in the
        next milestone.
      </Text>
    </View>
  );
}

function getModalInstanceKey(modal: ModalPayload): string {
  switch (modal.type) {
    case 'monthly_billing':
      return `monthly_billing:${modal.payload.tenantId}:${modal.payload.unitId ?? ''}:${modal.payload.month ?? ''}:${modal.payload.year ?? ''}`;
    case 'tenant_detail':
      return `tenant_detail:${modal.payload.tenantId}`;
    case 'tenant_form':
      return `tenant_form:${modal.payload?.tenantId ?? 'new'}:${modal.payload?.unitId ?? ''}`;
    case 'unit_detail':
      return `unit_detail:${modal.payload.propertyId}:${modal.payload.unitId}`;
    case 'record_rent':
      return `record_rent:${modal.payload?.unitId ?? ''}`;
    case 'add_expense':
      return `add_expense:${modal.payload?.propertyId ?? ''}`;
    default:
      return modal.type;
  }
}

export function BottomSheetModal(): React.JSX.Element {
  const { activeModal, closeSheet, resolveRenderer } = useModal();
  const sheetRef = useRef<GorhomBottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const activeModalRef = useRef<ModalPayload | null>(activeModal);
  activeModalRef.current = activeModal;

  const [sheetSessionId, setSheetSessionId] = useState(0);
  const [prevWasOpen, setPrevWasOpen] = useState(false);
  const isOpen = activeModal !== null;
  if (isOpen !== prevWasOpen) {
    setPrevWasOpen(isOpen);
    if (isOpen) {
      setSheetSessionId((id) => id + 1);
    }
  }
  const activeSessionIdRef = useRef(sheetSessionId);
  activeSessionIdRef.current = sheetSessionId;

  useEffect(() => {
    if (activeModal !== null && !isPresentedRef.current) {
      isPresentedRef.current = true;
      sheetRef.current?.present();
    } else if (activeModal === null && isPresentedRef.current) {
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
    }
  }, [activeModal, sheetSessionId]);

  useEffect(() => {
    if (activeModal === null) {
      return undefined;
    }
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        closeSheet();
        return true;
      },
    );
    return () => {
      subscription.remove();
    };
  }, [activeModal, closeSheet]);

  const handleDismiss = useMemo(
    () => () => {
      if (
        sheetSessionId !== activeSessionIdRef.current ||
        activeModalRef.current === null
      ) {
        return;
      }
      isPresentedRef.current = false;
      closeSheet();
    },
    [closeSheet, sheetSessionId],
  );

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        opacity={0.7}
        style={[props.style, styles.backdrop]}
      />
    ),
    [],
  );

  const windowHeight = Dimensions.get('window').height;
  const maxDynamicContentSize = Math.round(windowHeight * 0.82);

  const renderContent = () => {
    if (!activeModal) {
      return null;
    }
    const Renderer = resolveRenderer(activeModal.type);
    if (!Renderer) {
      return (
        <UnregisteredModalPlaceholder
          modalType={activeModal.type}
          onClose={closeSheet}
        />
      );
    }
    return (
      <Renderer
        key={getModalInstanceKey(activeModal)}
        payload={activeModal.payload as never}
        onClose={closeSheet}
      />
    );
  };

  const snapPoints = useMemo(() => ['65%', '90%'], []);

  return (
    <GorhomBottomSheetModal
      key={sheetSessionId}
      ref={sheetRef}
      snapPoints={snapPoints}
      enablePanDownToClose
      enableDismissOnClose
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.handleIndicator}
    >
      <BottomSheetScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {renderContent()}
      </BottomSheetScrollView>
    </GorhomBottomSheetModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: THEME.colors.backdrop,
  },
  sheetBackground: {
    backgroundColor: THEME.colors.bgSurface,
    borderTopLeftRadius: THEME.radii.sheetTop,
    borderTopRightRadius: THEME.radii.sheetTop,
    borderTopWidth: 1,
    borderColor: THEME.colors.borderModal,
  },
  handleIndicator: {
    backgroundColor: THEME.colors.textMuted,
    width: 36,
    height: 4,
  },
  scrollContent: {
    paddingHorizontal: THEME.spacing.xl,
    paddingTop: THEME.spacing.xs,
    paddingBottom: THEME.spacing.xxl,
  },
  placeholder: {
    gap: THEME.spacing.md,
  },
  placeholderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  placeholderTitle: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
  },
  placeholderClose: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderBody: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
});
