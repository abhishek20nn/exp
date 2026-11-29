import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BadgeCheck,
  Calendar,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Send,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react-native';
import { getDatabase, runSerializedOperation } from '../../db/database';
import {
  DEFAULT_PERIOD_MONTH,
  DEFAULT_PERIOD_YEAR,
  SEED_REFERENCE_NOW,
} from '../../db/seed';
import { formatINR } from '../../domain/currency';
import { computeLeaseDaysLeft } from '../../domain/metrics';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import type { LeaseStatus, TenantDirectoryEntry } from '../../types/domain';
import { useToast } from '../ToastBanner';
import { useModal, type ModalRendererProps } from './ModalContext';
import { formatUtcDate } from './UnitDetailSheet';

interface ArchivedTenantQueryRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  property_address: string | null;
  monthly_rent: number;
  move_in_date: string | null;
  kyc_verified: number;
  is_active: number;
  created_at: string;
  lease_id: string | null;
  lease_unit_id: string | null;
  lease_monthly_rent: number | null;
  lease_security_deposit: number | null;
  lease_start_date: string | null;
  lease_end_date: string | null;
  lease_status: string | null;
  unit_label: string | null;
  property_id: string | null;
  property_name: string | null;
}

const ARCHIVED_TENANTS_SQL = `
  SELECT
    t.*,
    l.id AS lease_id,
    l.unit_id AS lease_unit_id,
    l.monthly_rent AS lease_monthly_rent,
    l.security_deposit AS lease_security_deposit,
    l.start_date AS lease_start_date,
    l.end_date AS lease_end_date,
    l.status AS lease_status,
    u.label AS unit_label,
    p.id AS property_id,
    p.name AS property_name
  FROM tenants t
  LEFT JOIN leases l ON l.id = (
    SELECT l2.id FROM leases l2
    WHERE l2.tenant_id = t.id
    ORDER BY l2.end_date DESC, l2.id DESC
    LIMIT 1
  )
  LEFT JOIN units u ON u.id = l.unit_id
  LEFT JOIN properties p ON p.id = u.property_id
`;

const unarchiveListeners = new Set<() => void>();

export function subscribeTenantUnarchived(listener: () => void): () => void {
  unarchiveListeners.add(listener);
  return () => {
    unarchiveListeners.delete(listener);
  };
}

export function notifyTenantUnarchived(): void {
  for (const listener of unarchiveListeners) {
    listener();
  }
}

function mapArchivedRowToEntry(
  row: ArchivedTenantQueryRow,
  now?: Date,
): TenantDirectoryEntry {
  const lease =
    row.lease_id &&
    row.lease_unit_id &&
    row.lease_start_date &&
    row.lease_end_date
      ? {
          id: row.lease_id,
          unitId: row.lease_unit_id,
          tenantId: row.id,
          monthlyRent: row.lease_monthly_rent ?? row.monthly_rent,
          securityDeposit: row.lease_security_deposit ?? 0,
          startDate: row.lease_start_date,
          endDate: row.lease_end_date,
          status: (row.lease_status ?? 'terminated') as LeaseStatus,
        }
      : null;

  return {
    tenant: {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      propertyAddress: row.property_address,
      monthlyRent: row.monthly_rent,
      moveInDate: row.move_in_date,
      kycVerified: row.kyc_verified === 1,
      isActive: row.is_active === 1,
      createdAt: row.created_at,
    },
    lease,
    unitId: row.lease_unit_id,
    unitLabel: row.unit_label,
    propertyId: row.property_id,
    propertyName: row.property_name,
    status: 'paid',
    collectedAmount: 0,
    pendingAmount: 0,
    daysLeft: lease ? computeLeaseDaysLeft(lease.endDate, now) : 0,
  };
}

export async function fetchArchivedTenantsFromDb(
  now: Date = SEED_REFERENCE_NOW,
): Promise<TenantDirectoryEntry[]> {
  try {
    const conn = await getDatabase();
    const rows = await runSerializedOperation(conn, () =>
      conn.getAllAsync<ArchivedTenantQueryRow>(
        `${ARCHIVED_TENANTS_SQL} WHERE t.is_active = 0 ORDER BY t.created_at DESC`,
      ),
    );
    return rows.map((row) => mapArchivedRowToEntry(row, now));
  } catch {
    return [];
  }
}

async function fetchArchivedTenantByIdFromDb(
  tenantId: string,
  now?: Date,
): Promise<TenantDirectoryEntry | null> {
  try {
    const conn = await getDatabase();
    const row = await runSerializedOperation(conn, () =>
      conn.getFirstAsync<ArchivedTenantQueryRow>(
        `${ARCHIVED_TENANTS_SQL} WHERE t.id = ? LIMIT 1`,
        [tenantId],
      ),
    );
    return row ? mapArchivedRowToEntry(row, now) : null;
  } catch {
    return null;
  }
}

export function TenantDetailSheet({
  payload,
  onClose,
}: ModalRendererProps<'tenant_detail'>): React.JSX.Element {
  const {
    snapshot,
    activeMonth,
    activeYear,
    markRentPaid,
    saveTenant,
    removeTenant,
    isSubmitting,
  } = usePortfolioStore();
  const { showToast } = useToast();
  const { openSheet } = useModal();

  const activeEntry = snapshot?.tenants.find(
    (item) => item.tenant.id === payload.tenantId,
  );

  const [archivedEntry, setArchivedEntry] =
    useState<TenantDirectoryEntry | null>(null);
  const [isLoadingArchived, setIsLoadingArchived] = useState<boolean>(
    !activeEntry,
  );
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (activeEntry) {
      setArchivedEntry(null);
      setIsLoadingArchived(false);
      return;
    }

    let cancelled = false;
    setIsLoadingArchived(true);
    const evalNow =
      activeMonth === DEFAULT_PERIOD_MONTH && activeYear === DEFAULT_PERIOD_YEAR
        ? SEED_REFERENCE_NOW
        : undefined;
    void fetchArchivedTenantByIdFromDb(payload.tenantId, evalNow).then((found) => {
      if (!cancelled) {
        setArchivedEntry(found);
        setIsLoadingArchived(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeEntry, activeMonth, activeYear, payload.tenantId]);

  const entry = activeEntry ?? archivedEntry;

  if (isLoadingArchived && !entry) {
    return (
      <View testID="tenant-detail-loading" style={styles.loadingContainer}>
        <ActivityIndicator size="small" color={THEME.colors.accentLime} />
      </View>
    );
  }

  if (!entry) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Tenant Details</Text>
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
        <Text style={styles.emptyCopy}>Tenant record could not be found.</Text>
      </View>
    );
  }

  const { tenant, lease, unitId, propertyName, daysLeft, status } = entry;
  const locationLabel =
    propertyName && unitId
      ? `${propertyName} • ${unitId}`
      : unitId ?? tenant.propertyAddress ?? 'Unassigned Unit';
  const trimmedPhone = tenant.phone?.trim() ?? '';

  const handleCallPhone = async () => {
    if (!trimmedPhone) {
      return;
    }
    const dialable = trimmedPhone.replace(/[^\d+]/g, '');
    try {
      await Linking.openURL(`tel:${dialable}`);
    } catch {
      if (isMountedRef.current) {
        showToast('Unable to open phone dialer', 'pink');
      }
    }
  };

  const handleOpenWhatsApp = async () => {
    if (!trimmedPhone) {
      return;
    }
    const digits = trimmedPhone.replace(/\D/g, '');
    const waNumber = digits.length === 10 ? `91${digits}` : digits;
    try {
      await Linking.openURL(`https://wa.me/${waNumber}`);
    } catch {
      if (isMountedRef.current) {
        showToast('Unable to open WhatsApp', 'pink');
      }
    }
  };

  const handleSendReminder = () => {
    showToast(`Reminder sent to ${tenant.name}`);
    onClose();
  };

  const handleMarkPaid = async () => {
    if (isSubmitting || !unitId) {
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

  const handleViewAgreement = () => {
    showToast('Agreement PDF opened');
    onClose();
  };

  const handleArchivePress = () => {
    if (isSubmitting) {
      return;
    }
    Alert.alert(
      'Archive Tenant',
      `Archive ${tenant.name}? You can unarchive them later.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await removeTenant(tenant.id, 'archive');
              if (!isMountedRef.current) {
                return;
              }
              if (ok) {
                showToast(`Archived ${tenant.name}`, 'pink');
                onClose();
              }
            })();
          },
        },
      ],
    );
  };

  const handleUnarchivePress = async () => {
    if (isSubmitting) {
      return;
    }
    const saved = await saveTenant({
      id: tenant.id,
      name: tenant.name,
      monthlyRent: tenant.monthlyRent,
      isActive: true,
    });
    if (!isMountedRef.current) {
      return;
    }
    if (saved) {
      notifyTenantUnarchived();
      showToast(`Unarchived ${tenant.name}`);
      onClose();
    }
  };

  const handleDeletePress = () => {
    if (isSubmitting) {
      return;
    }
    Alert.alert(
      'Delete Tenant',
      `Delete ${tenant.name}? This action cannot be undone!`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await removeTenant(tenant.id, 'delete');
              if (!isMountedRef.current) {
                return;
              }
              if (ok) {
                showToast(`Deleted ${tenant.name}`, 'pink');
                onClose();
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <View testID="tenant-detail-sheet" style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.locationLabel}>{locationLabel}</Text>
          <View style={styles.nameRow}>
            <Text style={styles.title}>{tenant.name}</Text>
            {tenant.kycVerified ? (
              <BadgeCheck size={16} color={THEME.colors.accentLime} />
            ) : null}
          </View>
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

      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <View style={styles.infoKeyWrap}>
            <Phone size={13} color={THEME.colors.textSecondary} />
            <Text style={styles.infoKey}>Phone</Text>
          </View>
          {trimmedPhone ? (
            <View style={styles.phoneActionsWrap}>
              <Pressable
                testID="tenant-phone-link"
                accessibilityRole="button"
                onPress={() => void handleCallPhone()}
              >
                <Text style={styles.phoneLinkText}>{trimmedPhone}</Text>
              </Pressable>
              <Pressable
                testID="tenant-whatsapp-button"
                accessibilityRole="button"
                accessibilityLabel="Open WhatsApp"
                onPress={() => void handleOpenWhatsApp()}
                style={styles.waPill}
              >
                <MessageCircle size={12} color={THEME.colors.accentLime} />
                <Text style={styles.waPillText}>WhatsApp</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.infoVal}>N/A</Text>
          )}
        </View>

        {tenant.email ? (
          <View style={styles.infoRow}>
            <View style={styles.infoKeyWrap}>
              <Mail size={13} color={THEME.colors.textSecondary} />
              <Text style={styles.infoKey}>Email</Text>
            </View>
            <Text style={styles.infoVal}>{tenant.email}</Text>
          </View>
        ) : null}

        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>Monthly Rent</Text>
          <Text style={styles.infoValTabular}>
            {formatINR(tenant.monthlyRent)}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>Security Deposit</Text>
          <Text style={styles.infoValTabular}>
            {formatINR(lease?.securityDeposit ?? 0)}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <View style={styles.infoKeyWrap}>
            <Calendar size={13} color={THEME.colors.textSecondary} />
            <Text style={styles.infoKey}>Agreement Expiry</Text>
          </View>
          <Text style={styles.infoVal}>
            {lease
              ? `${formatUtcDate(lease.endDate)} (${daysLeft}d)`
              : 'No active lease'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>KYC Verification</Text>
          <Text
            style={[
              styles.kycValue,
              tenant.kycVerified ? styles.kycVerified : styles.kycPending,
            ]}
          >
            {tenant.kycVerified ? 'Verified' : 'Pending'}
          </Text>
        </View>
      </View>

      {tenant.isActive ? (
        <View style={styles.actionsColumn}>
          <View style={styles.actionsRow}>
            <Pressable
              testID="tenant-send-reminder-button"
              accessibilityRole="button"
              onPress={handleSendReminder}
              style={styles.secondaryFlexButton}
            >
              <Send size={14} color={THEME.colors.accentLavender} />
              <Text style={styles.secondaryLavenderText}>Send Reminder</Text>
            </Pressable>

            {status === 'overdue' && unitId ? (
              <Pressable
                testID="tenant-mark-paid-button"
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => void handleMarkPaid()}
                style={[
                  styles.primaryLimeFlexButton,
                  isSubmitting && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.primaryDarkText}>Mark Paid</Text>
              </Pressable>
            ) : (
              <Pressable
                testID="tenant-view-agreement-button"
                accessibilityRole="button"
                onPress={handleViewAgreement}
                style={styles.primaryLavenderFlexButton}
              >
                <FileText size={14} color={THEME.colors.bgPhone} />
                <Text style={styles.primaryDarkText}>View Agreement</Text>
              </Pressable>
            )}
          </View>

          <Pressable
            testID="tenant-open-bill-button"
            accessibilityRole="button"
            onPress={() =>
              openSheet('monthly_billing', {
                tenantId: tenant.id,
                unitId: unitId ?? undefined,
                month: activeMonth,
                year: activeYear,
              })
            }
            style={styles.fullSecondaryButton}
          >
            <Text style={styles.secondaryWhiteText}>Open Monthly Bill</Text>
          </Pressable>

          <View style={styles.actionsRow}>
            <Pressable
              testID="tenant-edit-button"
              accessibilityRole="button"
              onPress={() =>
                openSheet('tenant_form', {
                  tenantId: tenant.id,
                  unitId: unitId ?? undefined,
                })
              }
              style={styles.secondaryFlexButton}
            >
              <Pencil size={14} color={THEME.colors.textPrimary} />
              <Text style={styles.secondaryWhiteText}>Edit</Text>
            </Pressable>

            <Pressable
              testID="tenant-archive-button"
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={handleArchivePress}
              style={[
                styles.secondaryFlexButton,
                isSubmitting && styles.buttonDisabled,
              ]}
            >
              <UserX size={14} color={THEME.colors.textSecondary} />
              <Text style={styles.secondaryMutedText}>Archive</Text>
            </Pressable>

            <Pressable
              testID="tenant-delete-button"
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={handleDeletePress}
              style={[
                styles.dangerFlexButton,
                isSubmitting && styles.buttonDisabled,
              ]}
            >
              <Trash2 size={14} color={THEME.colors.accentPink} />
              <Text style={styles.dangerText}>Delete</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.actionsColumn}>
          <View style={styles.actionsRow}>
            <Pressable
              testID="tenant-unarchive-button"
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => void handleUnarchivePress()}
              style={[
                styles.primaryLimeFlexButton,
                isSubmitting && styles.buttonDisabled,
              ]}
            >
              <UserCheck size={14} color={THEME.colors.bgPhone} />
              <Text style={styles.primaryDarkText}>Unarchive</Text>
            </Pressable>

            <Pressable
              testID="tenant-delete-button"
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={handleDeletePress}
              style={[
                styles.dangerFlexButton,
                isSubmitting && styles.buttonDisabled,
              ]}
            >
              <Trash2 size={14} color={THEME.colors.accentPink} />
              <Text style={styles.dangerText}>Delete</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    paddingVertical: THEME.spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  locationLabel: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: THEME.colors.accentLavender,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
    marginTop: THEME.spacing.xxs,
  },
  title: {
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
  emptyCopy: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 13,
    color: THEME.colors.textSecondary,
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
  infoKeyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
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
    textAlign: 'right',
    flexShrink: 1,
  },
  infoValTabular: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  phoneActionsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  phoneLinkText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLime,
  },
  waPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xxs,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.limePillBg,
  },
  waPillText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    color: THEME.colors.accentLime,
  },
  kycValue: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
  },
  kycVerified: {
    color: THEME.colors.accentLime,
  },
  kycPending: {
    color: THEME.colors.accentPink,
  },
  actionsColumn: {
    gap: THEME.spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  primaryLimeFlexButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.sm,
  },
  primaryLavenderFlexButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLavender,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.sm,
  },
  primaryDarkText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  secondaryFlexButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.sm,
  },
  fullSecondaryButton: {
    width: '100%',
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerFlexButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.pinkPillBg,
    borderWidth: 1,
    borderColor: THEME.colors.borderOverdueCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.sm,
  },
  secondaryLavenderText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLavender,
  },
  secondaryWhiteText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  secondaryMutedText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  dangerText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentPink,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
