import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { formatINR } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useToast } from '../ToastBanner';
import type { ModalRendererProps } from './ModalContext';

const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function RecordRentSheet({
  onClose,
}: ModalRendererProps<'record_rent'>): React.JSX.Element {
  const { snapshot, activeMonth, markRentPaid, isSubmitting } =
    usePortfolioStore();
  const { showToast } = useToast();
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
        tenantName: unit.tenantName as string,
        pendingAmount: unit.pendingAmount,
      })),
  );
  const monthIndex = Math.min(
    11,
    Math.max(0, (snapshot?.month ?? activeMonth) - 1),
  );
  const monthFullName = FULL_MONTH_NAMES[monthIndex];

  const handleCollect = async (unitId: string) => {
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
    <View testID="record-rent-sheet" style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Record Rent Payment</Text>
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
            All occupied units are paid for {monthFullName}!
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {overdueEntries.map((entry) => {
            const { unitId, tenantName, pendingAmount } = entry;
            return (
              <View key={entry.key} style={styles.rowCard}>
                <View style={styles.rowInfo}>
                  <Text numberOfLines={1} style={styles.tenantName}>
                    {tenantName}
                  </Text>
                  <Text style={styles.unitSubtitle}>
                    {unitId} • {formatINR(pendingAmount)}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={() => void handleCollect(unitId)}
                  style={[
                    styles.collectButton,
                    isSubmitting && styles.buttonDisabled,
                  ]}
                >
                  <Text style={styles.collectButtonText}>Collect</Text>
                </Pressable>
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
    borderColor: THEME.colors.borderCard,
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
  tenantName: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  unitSubtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    ...THEME.fonts.tabular,
  },
  collectButton: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentLime,
  },
  collectButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
