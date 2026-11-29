import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { formatINR } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useToast } from '../ToastBanner';
import { useModal, type ModalRendererProps } from './ModalContext';

export function NotificationsSheet({
  onClose,
}: ModalRendererProps<'notifications'>): React.JSX.Element {
  const { snapshot, markRentPaid, isSubmitting } = usePortfolioStore();
  const { showToast } = useToast();
  const { openSheet } = useModal();
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const overdueEntries = (snapshot?.properties ?? []).flatMap((prop) =>
    prop.units
      .filter((unit) => unit.status === 'overdue' && unit.tenantName !== null)
      .map((unit) => ({
        key: unit.id,
        unitId: unit.id,
        propertyId: prop.id,
        tenantName: unit.tenantName as string,
        pendingAmount: unit.pendingAmount,
      })),
  );

  const handleMarkPaid = async (unitId: string) => {
    if (isSubmitting) {
      return;
    }
    const result = await markRentPaid(unitId);
    if (!isMountedRef.current) {
      return;
    }
    if (result) {
      showToast(`Marked ${unitId} rent as paid`);
      onClose();
    }
  };

  return (
    <View testID="notifications-sheet" style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Action Alerts</Text>
        <Pressable
          testID="modal-close-button"
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          onPress={onClose}
          style={styles.closeButton}
        >
          <X size={16} color={THEME.colors.textSecondary} />
        </Pressable>
      </View>

      {overdueEntries.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No overdue payments. All occupied units are paid!
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {overdueEntries.map((entry) => {
            const { unitId, propertyId, tenantName, pendingAmount } = entry;
            return (
              <View key={entry.key} style={styles.rowCard}>
                <View style={styles.rowInfo}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {tenantName} • {unitId}
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    Rent overdue ({formatINR(pendingAmount)})
                  </Text>
                </View>

                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      openSheet('unit_detail', {
                        propertyId,
                        unitId,
                      })
                    }
                    style={styles.inspectButton}
                  >
                    <Text style={styles.inspectButtonText}>Inspect</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    disabled={isSubmitting}
                    onPress={() => void handleMarkPaid(unitId)}
                    style={[
                      styles.markPaidButton,
                      isSubmitting && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.markPaidButtonText}>Mark Paid</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingVertical: THEME.spacing.xl,
    paddingHorizontal: THEME.spacing.lg,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.accentLime,
    textAlign: 'center',
  },
  list: {
    gap: THEME.spacing.sm,
  },
  rowCard: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderOverdueCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  rowSubtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.accentPink,
    ...THEME.fonts.tabular,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  inspectButton: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  inspectButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    color: THEME.colors.textSilver,
  },
  markPaidButton: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentLime,
  },
  markPaidButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 10,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
