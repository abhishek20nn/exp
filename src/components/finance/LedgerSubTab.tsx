import React, { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { formatINR } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import type { RentFilter, UnitSnapshot } from '../../types/domain';
import { useToast } from '../ToastBanner';
import { useModal } from '../modals/ModalContext';

const LEDGER_FILTERS: ReadonlyArray<{ key: RentFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
];

interface LedgerRowItem {
  propertyId: string;
  propertyName: string;
  unit: UnitSnapshot;
}

export function LedgerSubTab(): React.JSX.Element {
  const { snapshot, activeMonth, activeYear, markRentPaid, isSubmitting } =
    usePortfolioStore();
  const { financeLedgerFilter, setFinanceLedgerFilter, openSheet } = useModal();
  const { showToast } = useToast();
  const markPaidLockRef = useRef(false);

  const occupiedRows = useMemo<LedgerRowItem[]>(() => {
    const properties = snapshot?.properties ?? [];
    return properties.flatMap((prop) =>
      prop.units
        .filter(
          (unit) =>
            unit.status !== 'vacant' &&
            unit.tenantId !== null &&
            unit.tenantName !== null,
        )
        .map((unit) => ({
          propertyId: prop.id,
          propertyName: prop.name,
          unit,
        })),
    );
  }, [snapshot?.properties]);

  const filteredRows = useMemo(() => {
    if (financeLedgerFilter === 'all') {
      return occupiedRows;
    }
    return occupiedRows.filter((row) => row.unit.status === financeLedgerFilter);
  }, [occupiedRows, financeLedgerFilter]);

  const handleMarkPaid = async (unitId: string) => {
    if (markPaidLockRef.current || isSubmitting) {
      return;
    }
    markPaidLockRef.current = true;
    try {
      const result = await markRentPaid(unitId);
      if (result) {
        showToast(`Marked ${unitId} rent as paid`);
      }
    } finally {
      markPaidLockRef.current = false;
    }
  };

  return (
    <View testID="finance-ledger-tab" style={styles.container}>
      <View style={styles.filterRow}>
        {LEDGER_FILTERS.map((chip) => {
          const isActive = financeLedgerFilter === chip.key;
          return (
            <Pressable
              key={chip.key}
              testID={`ledger-filter-${chip.key}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              onPress={() => setFinanceLedgerFilter(chip.key)}
              style={[
                styles.filterChip,
                isActive && styles.filterChipActive,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  isActive && styles.filterChipTextActive,
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {filteredRows.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            {financeLedgerFilter === 'overdue'
              ? 'No overdue units right now'
              : financeLedgerFilter === 'paid'
                ? 'No paid units in this period'
                : 'No occupied units found'}
          </Text>
          <Text style={styles.emptyBody}>
            Switch filters or record a payment to update the ledger.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {filteredRows.map(({ propertyName, unit }) => {
            const displayAmount =
              unit.pendingAmount > 0
                ? unit.pendingAmount
                : unit.collectedAmount > 0
                  ? unit.collectedAmount
                  : unit.monthlyRent;
            const isOverdue = unit.status === 'overdue';

            return (
              <View
                key={unit.id}
                style={[
                  styles.rowCard,
                  isOverdue && styles.rowCardOverdue,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    openSheet('monthly_billing', {
                      tenantId: unit.tenantId as string,
                      unitId: unit.id,
                      month: activeMonth,
                      year: activeYear,
                    })
                  }
                  style={styles.rowTapArea}
                >
                  <View style={styles.rowInfo}>
                    <Text numberOfLines={1} style={styles.tenantName}>
                      {unit.tenantName}
                    </Text>
                    <Text numberOfLines={1} style={styles.unitMeta}>
                      {propertyName} • {unit.id}
                    </Text>
                  </View>

                  <View style={styles.amountCol}>
                    <Text style={styles.amountText}>
                      {formatINR(displayAmount)}
                    </Text>
                    <View
                      style={[
                        styles.statusPill,
                        isOverdue ? styles.statusPillOverdue : styles.statusPillPaid,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          isOverdue ? styles.statusTextOverdue : styles.statusTextPaid,
                        ]}
                      >
                        {unit.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                {isOverdue ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSubmitting}
                    onPress={() => void handleMarkPaid(unit.id)}
                    style={[
                      styles.markPaidButton,
                      isSubmitting && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.markPaidText}>Mark Paid</Text>
                  </Pressable>
                ) : (
                  <View
                    accessibilityLabel={`${unit.id} paid`}
                    style={styles.paidBadgeIcon}
                  >
                    <CheckCircle2 size={16} color={THEME.colors.accentMint} />
                  </View>
                )}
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
  filterRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  filterChip: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  filterChipActive: {
    backgroundColor: THEME.colors.accentLavender,
    borderColor: THEME.colors.accentLavender,
  },
  filterChipText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  filterChipTextActive: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
  emptyCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.xl,
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  emptyTitle: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  emptyBody: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
  },
  list: {
    gap: THEME.spacing.sm,
  },
  rowCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  rowCardOverdue: {
    borderColor: THEME.colors.borderOverdueCard,
  },
  rowTapArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    gap: THEME.spacing.xxs,
  },
  tenantName: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  unitMeta: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: THEME.spacing.xs,
  },
  amountText: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  statusPill: {
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 2,
    borderRadius: THEME.radii.full,
  },
  statusPillPaid: {
    backgroundColor: THEME.colors.limePillBg,
  },
  statusPillOverdue: {
    backgroundColor: THEME.colors.pinkPillBg,
  },
  statusText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 9,
    letterSpacing: 0.4,
  },
  statusTextPaid: {
    color: THEME.colors.accentLime,
  },
  statusTextOverdue: {
    color: THEME.colors.accentPink,
  },
  markPaidButton: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markPaidText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 11,
    color: THEME.colors.bgPhone,
  },
  paidBadgeIcon: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.accentTeal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
