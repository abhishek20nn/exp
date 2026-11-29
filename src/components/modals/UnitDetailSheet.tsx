import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { formatINR } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useToast } from '../ToastBanner';
import { useModal, type ModalRendererProps } from './ModalContext';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatUtcDate(isoDate?: string | null): string {
  const trimmed = isoDate?.trim() ?? '';
  if (!trimmed) {
    return 'N/A';
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1], 10);
    const month = Number.parseInt(isoMatch[2], 10);
    const day = Number.parseInt(isoMatch[3], 10);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      probe.getUTCFullYear() === year &&
      probe.getUTCMonth() === month - 1 &&
      probe.getUTCDate() === day
    ) {
      return `${String(day).padStart(2, '0')} ${SHORT_MONTHS[month - 1]} ${year}`;
    }
    return 'N/A';
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return 'N/A';
  }
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const monthLabel = SHORT_MONTHS[parsed.getUTCMonth()];
  const year = parsed.getUTCFullYear();
  return `${day} ${monthLabel} ${year}`;
}

export function UnitDetailSheet({
  payload,
  onClose,
}: ModalRendererProps<'unit_detail'>): React.JSX.Element {
  const { snapshot, activeMonth, activeYear, markRentPaid, isSubmitting } =
    usePortfolioStore();
  const { showToast } = useToast();
  const { openSheet } = useModal();
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const property = snapshot?.properties.find((p) => p.id === payload.propertyId);
  const unit = property?.units.find((u) => u.id === payload.unitId);
  const tenantEntry = unit?.tenantId
    ? snapshot?.tenants.find((t) => t.tenant.id === unit.tenantId)
    : undefined;

  if (!property || !unit) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Unit Details</Text>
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
        <Text style={styles.vacantCopy}>Unit information unavailable.</Text>
      </View>
    );
  }

  const isOccupied =
    unit.status !== 'vacant' &&
    unit.tenantId !== null &&
    unit.tenantName !== null;

  const handleMarkPaid = async () => {
    if (isSubmitting) {
      return;
    }
    const result = await markRentPaid(unit.id);
    if (!isMountedRef.current) {
      return;
    }
    if (result) {
      showToast(`Marked ${unit.id} rent as paid`);
      onClose();
    }
  };

  const handleShareListing = () => {
    showToast(`Listing link copied for Unit ${unit.label}`);
    onClose();
  };

  return (
    <View testID="unit-detail-sheet" style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.propertyLabel}>{property.name}</Text>
          <Text style={styles.title}>
            Unit {unit.label} • {unit.unitType}
          </Text>
        </View>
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

      <View style={styles.rentCard}>
        <Text style={styles.rentLabel}>Monthly Rent</Text>
        <Text style={styles.rentValue}>{formatINR(unit.monthlyRent)}</Text>
      </View>

      {isOccupied ? (
        <>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Tenant</Text>
              <Text style={styles.infoVal}>{unit.tenantName}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Lease Ends</Text>
              <Text style={styles.infoVal}>
                {formatUtcDate(tenantEntry?.lease?.endDate)}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Status</Text>
              <Text
                style={[
                  styles.statusValue,
                  unit.status === 'paid'
                    ? styles.statusPaid
                    : styles.statusOverdue,
                ]}
              >
                {unit.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.actionsColumn}>
            {unit.status === 'overdue' ? (
              <Pressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => void handleMarkPaid()}
                style={[
                  styles.primaryLimeButton,
                  isSubmitting && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.primaryDarkButtonText}>
                  Mark Rent Paid
                </Text>
              </Pressable>
            ) : null}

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
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryLavenderButtonText}>
                Open Monthly Bill
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.actionsColumn}>
          <Text style={styles.vacantCopy}>
            This unit is currently vacant and ready for listing.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleShareListing}
            style={styles.primaryLavenderButton}
          >
            <Text style={styles.primaryDarkButtonText}>Share Unit Listing</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => openSheet('tenant_form', { unitId: unit.id })}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryWhiteButtonText}>Assign Tenant</Text>
          </Pressable>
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
    gap: THEME.spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  propertyLabel: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: THEME.colors.accentLavender,
  },
  title: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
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
  rentCard: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rentLabel: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  rentValue: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  infoCard: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  infoKey: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  infoVal: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  statusValue: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
  },
  statusPaid: {
    color: THEME.colors.accentLime,
  },
  statusOverdue: {
    color: THEME.colors.accentPink,
  },
  vacantCopy: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  actionsColumn: {
    gap: THEME.spacing.sm,
  },
  primaryLimeButton: {
    width: '100%',
    paddingVertical: THEME.spacing.md,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
  },
  primaryLavenderButton: {
    width: '100%',
    paddingVertical: THEME.spacing.md,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLavender,
    alignItems: 'center',
  },
  primaryDarkButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  secondaryButton: {
    width: '100%',
    paddingVertical: THEME.spacing.md,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
  },
  secondaryLavenderButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLavender,
  },
  secondaryWhiteButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
