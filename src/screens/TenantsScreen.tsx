import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BadgeCheck, Plus, Search, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useModal } from '../components/modals/ModalContext';
import {
  fetchArchivedTenantsFromDb,
  subscribeTenantUnarchived,
} from '../components/modals/TenantDetailSheet';
import { formatUtcDate } from '../components/modals/UnitDetailSheet';
import {
  DEFAULT_PERIOD_MONTH,
  DEFAULT_PERIOD_YEAR,
  SEED_REFERENCE_NOW,
} from '../db/seed';
import { computeDynamicTenantBadge } from '../domain/metrics';
import { usePortfolioStore } from '../state/usePortfolioStore';
import { THEME } from '../theme';
import type { TenantDirectoryEntry } from '../types/domain';

type DirectoryViewMode = 'active' | 'archived';

function getInitials(name: string): string {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return '?';
  }
  return tokens
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function TenantsScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { snapshot, activeMonth, activeYear } = usePortfolioStore();
  const { openSheet } = useModal();

  const [viewMode, setViewMode] = useState<DirectoryViewMode>('active');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [archivedTenants, setArchivedTenants] = useState<
    TenantDirectoryEntry[]
  >([]);

  useEffect(() => {
    return subscribeTenantUnarchived(() => {
      setViewMode('active');
    });
  }, []);

  useEffect(() => {
    if (!snapshot) {
      setArchivedTenants([]);
      return;
    }
    let cancelled = false;
    void fetchArchivedTenantsFromDb().then((rows) => {
      if (!cancelled) {
        setArchivedTenants(rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot]);

  const activeTenants = snapshot?.tenants ?? [];
  const activeCount = activeTenants.length;

  const evalNow = useMemo(
    () =>
      activeMonth === DEFAULT_PERIOD_MONTH &&
      activeYear === DEFAULT_PERIOD_YEAR
        ? SEED_REFERENCE_NOW
        : new Date(),
    [activeMonth, activeYear],
  );

  const visibleEntries = useMemo(() => {
    const source = viewMode === 'active' ? activeTenants : archivedTenants;
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) {
      return source;
    }
    return source.filter((entry) => {
      const nameMatch = entry.tenant.name.toLowerCase().includes(trimmed);
      const propertyMatch = (entry.propertyName ?? '')
        .toLowerCase()
        .includes(trimmed);
      const unitIdMatch = (entry.unitId ?? '').toLowerCase().includes(trimmed);
      const unitLabelMatch = (entry.unitLabel ?? '')
        .toLowerCase()
        .includes(trimmed);
      const addressMatch = (entry.tenant.propertyAddress ?? '')
        .toLowerCase()
        .includes(trimmed);
      return (
        nameMatch ||
        propertyMatch ||
        unitIdMatch ||
        unitLabelMatch ||
        addressMatch
      );
    });
  }, [activeTenants, archivedTenants, searchQuery, viewMode]);

  return (
    <ScrollView
      testID="tenants-screen-scroll"
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + THEME.spacing.md,
          paddingBottom: 104 + insets.bottom,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Tenants &amp; Agreements</Text>
          <Text style={styles.subtitle}>
            {activeCount} active leases • Tap for KYC &amp; documents
          </Text>
        </View>

        <Pressable
          testID="add-renter-button"
          accessibilityRole="button"
          onPress={() => openSheet('tenant_form')}
          style={styles.addRenterButton}
        >
          <Plus size={14} color={THEME.colors.bgPhone} />
          <Text style={styles.addRenterText}>+ Add Renter</Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        <Pressable
          testID="tenants-filter-active"
          accessibilityRole="button"
          onPress={() => setViewMode('active')}
          style={[
            styles.filterPill,
            viewMode === 'active' && styles.filterPillActive,
          ]}
        >
          <Text
            style={[
              styles.filterPillText,
              viewMode === 'active' && styles.filterPillTextActive,
            ]}
          >
            Active ({activeCount})
          </Text>
        </Pressable>

        <Pressable
          testID="tenants-filter-archived"
          accessibilityRole="button"
          onPress={() => setViewMode('archived')}
          style={[
            styles.filterPill,
            viewMode === 'archived' && styles.filterPillActive,
          ]}
        >
          <Text
            style={[
              styles.filterPillText,
              viewMode === 'archived' && styles.filterPillTextActive,
            ]}
          >
            Archived ({archivedTenants.length})
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.searchContainer,
          isSearchFocused && styles.searchContainerFocused,
        ]}
      >
        <Search size={16} color={THEME.colors.textSecondary} />
        <TextInput
          testID="tenants-search-input"
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          placeholder="Search tenant, unit, or building..."
          placeholderTextColor={THEME.colors.textMuted}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            testID="tenants-search-clear"
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            onPress={() => setSearchQuery('')}
            style={styles.clearButton}
          >
            <X size={14} color={THEME.colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {visibleEntries.length === 0 ? (
        <View testID="tenants-empty-state" style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No tenants found</Text>
          <Text style={styles.emptyBody}>
            {searchQuery.trim().length > 0
              ? 'No matching tenants for your search query.'
              : viewMode === 'archived'
                ? 'Archived renters will appear here.'
                : 'Tap + Add Renter to create a tenant profile.'}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {visibleEntries.map((entry) => {
            const { tenant, lease, unitId, propertyName, pendingAmount, daysLeft } =
              entry;
            const initials = getInitials(tenant.name);
            const subtitle =
              propertyName && unitId
                ? `${propertyName} • ${unitId}`
                : unitId ?? tenant.propertyAddress ?? 'Unassigned Unit';
            const badgeLabel =
              viewMode === 'archived'
                ? 'Archived'
                : computeDynamicTenantBadge(
                    pendingAmount,
                    tenant.moveInDate,
                    evalNow,
                  );
            const isPaidBadge = badgeLabel === 'Paid';
            const isExpiringSoon = Boolean(lease && daysLeft <= 30);

            return (
              <Pressable
                key={tenant.id}
                testID={`tenant-card-${tenant.id}`}
                accessibilityRole="button"
                onPress={() =>
                  openSheet('tenant_detail', { tenantId: tenant.id })
                }
                style={styles.tenantCard}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.nameRow}>
                    <Text style={styles.tenantName} numberOfLines={1}>
                      {tenant.name}
                    </Text>
                    {tenant.kycVerified ? (
                      <BadgeCheck size={14} color={THEME.colors.accentLime} />
                    ) : null}
                  </View>
                  <Text style={styles.tenantSub} numberOfLines={1}>
                    {subtitle}
                  </Text>
                </View>

                <View style={styles.cardMeta}>
                  <View
                    style={[
                      styles.statusBadge,
                      isPaidBadge
                        ? styles.statusBadgePaid
                        : styles.statusBadgeOverdue,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        isPaidBadge
                          ? styles.statusBadgeTextPaid
                          : styles.statusBadgeTextOverdue,
                      ]}
                    >
                      {badgeLabel}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.expiryText,
                      isExpiringSoon && styles.expiryTextSoon,
                    ]}
                  >
                    {lease
                      ? isExpiringSoon
                        ? `Ends in ${daysLeft}d`
                        : formatUtcDate(lease.endDate)
                      : 'No lease'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: THEME.spacing.xxs,
  },
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.textWhite,
  },
  subtitle: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  addRenterButton: {
    minHeight: THEME.layout.minTouchTarget - 8,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.accentLime,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  addRenterText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  filterRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  filterPill: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  filterPillActive: {
    backgroundColor: THEME.colors.lavenderPillBg,
    borderColor: THEME.colors.accentLavender,
  },
  filterPillText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  filterPillTextActive: {
    color: THEME.colors.accentLavender,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    minHeight: THEME.layout.minTouchTarget,
  },
  searchContainerFocused: {
    borderColor: THEME.colors.accentLime,
  },
  searchInput: {
    flex: 1,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 13,
    color: THEME.colors.textWhite,
    paddingVertical: THEME.spacing.sm,
  },
  clearButton: {
    padding: THEME.spacing.xs,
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
    fontSize: 14,
    color: THEME.colors.textWhite,
  },
  emptyBody: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
  },
  list: {
    gap: THEME.spacing.sm,
  },
  tenantCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.md,
    minHeight: THEME.layout.minTouchTarget,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 14,
    color: THEME.colors.accentLavender,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: THEME.spacing.xxs,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  tenantName: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 14,
    color: THEME.colors.textWhite,
    flexShrink: 1,
  },
  tenantSub: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  cardMeta: {
    alignItems: 'flex-end',
    gap: THEME.spacing.xs,
  },
  statusBadge: {
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xxs,
    borderRadius: THEME.radii.full,
  },
  statusBadgePaid: {
    backgroundColor: THEME.colors.paidFill,
  },
  statusBadgeOverdue: {
    backgroundColor: THEME.colors.overdueFill,
  },
  statusBadgeText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
  },
  statusBadgeTextPaid: {
    color: THEME.colors.accentLime,
  },
  statusBadgeTextOverdue: {
    color: THEME.colors.accentPink,
  },
  expiryText: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    ...THEME.fonts.tabular,
  },
  expiryTextSoon: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.accentPink,
  },
});
