import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Building,
  PlusCircle,
  Receipt,
  Sliders,
  TrendingUp,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CashflowChart } from '../components/CashflowChart';
import { useModal } from '../components/modals/ModalContext';
import { formatCompactINR } from '../domain/currency';
import { usePortfolioStore } from '../state/usePortfolioStore';
import { THEME } from '../theme';
import type { ActivityTone } from '../types/domain';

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

function formatActivityTime(createdAt: string): string {
  const parsedMs = Date.parse(createdAt);
  if (Number.isNaN(parsedMs)) {
    return 'Just now';
  }
  const diffMs = Date.now() - parsedMs;
  if (diffMs < 60_000) {
    return 'Just now';
  }
  if (diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)}m ago`;
  }
  if (diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)}h ago`;
  }
  const date = new Date(parsedMs);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const monthLabel = SHORT_MONTHS[date.getUTCMonth()];
  return `${day} ${monthLabel}`;
}

function getToneColor(tone: ActivityTone): string {
  if (tone === 'lime') {
    return THEME.colors.accentLime;
  }
  if (tone === 'pink') {
    return THEME.colors.accentPink;
  }
  return THEME.colors.accentLavender;
}

export function HomeScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { snapshot, kpis, cashflowSeries } = usePortfolioStore();
  const { setActiveTab, navigateToFinance, openSheet } = useModal();

  const propertyCount = snapshot?.properties.length ?? 3;
  const periodLabel = snapshot?.periodLabel ?? 'Nov 2026';
  const overdueLabel = String(kpis.overdueCount).padStart(2, '0');
  const recentActivities = (snapshot?.activityLogs ?? []).slice(0, 3);

  return (
    <ScrollView
      testID="home-screen-scroll"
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
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.brandBlock}>
          <View style={styles.brandRow}>
            <Text style={styles.brandTitle}>RENTLY.</Text>
            <View style={styles.periodBadge}>
              <Text style={styles.periodBadgeText}>{periodLabel}</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>
            Portfolio overview • {propertyCount} properties
          </Text>
        </View>

        <Pressable
          testID="alerts-bell-button"
          accessibilityRole="button"
          accessibilityLabel="Action Alerts"
          hitSlop={6}
          onPress={() => openSheet('notifications')}
          style={styles.bellButton}
        >
          <Bell size={18} color={THEME.colors.textLight} />
          {kpis.overdueCount > 0 ? (
            <View testID="alerts-bell-dot" style={styles.bellDot} />
          ) : null}
        </Pressable>
      </View>

      {/* Signature 2x2 Clickable KPI Grid */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiRow}>
          <Pressable
            testID="kpi-card-collected"
            accessibilityRole="button"
            onPress={() => navigateToFinance('ledger', 'all')}
            style={[styles.kpiCard, styles.kpiCardLime]}
          >
            <View style={styles.kpiCardHeader}>
              <Text style={styles.kpiTitleDark}>COLLECTED</Text>
              <ArrowUpRight size={14} color={THEME.colors.bgPhone} />
            </View>
            <Text style={styles.kpiValueDark}>
              {formatCompactINR(kpis.collectedRent)}
            </Text>
            <Text style={styles.kpiSubDark}>Monthly rent settled</Text>
          </Pressable>

          <Pressable
            testID="kpi-card-units"
            accessibilityRole="button"
            onPress={() => setActiveTab('properties')}
            style={[styles.kpiCard, styles.kpiCardLavender]}
          >
            <View style={styles.kpiCardHeader}>
              <Text style={styles.kpiTitleDark}>UNITS</Text>
              <Building size={14} color={THEME.colors.bgPhone} />
            </View>
            <Text style={styles.kpiValueDark}>{kpis.totalUnits}</Text>
            <Text style={styles.kpiSubDark}>
              {kpis.occupiedUnits} occupied • {kpis.vacantUnits} vacant
            </Text>
          </Pressable>
        </View>

        <View style={styles.kpiRow}>
          <Pressable
            testID="kpi-card-overdue"
            accessibilityRole="button"
            onPress={() => navigateToFinance('ledger', 'overdue')}
            style={[styles.kpiCard, styles.kpiCardPink]}
          >
            <View style={styles.kpiCardHeader}>
              <Text style={styles.kpiTitleDark}>OVERDUE</Text>
              <AlertCircle size={14} color={THEME.colors.bgPhone} />
            </View>
            <Text style={styles.kpiValueDark}>{overdueLabel}</Text>
            <Text style={styles.kpiSubDark}>Tap to collect</Text>
          </Pressable>

          <Pressable
            testID="kpi-card-occupancy"
            accessibilityRole="button"
            onPress={() => navigateToFinance('reports')}
            style={[styles.kpiCard, styles.kpiCardTeal]}
          >
            <View style={styles.kpiCardHeader}>
              <Text style={styles.kpiTitleMint}>OCCUPANCY</Text>
              <TrendingUp size={14} color={THEME.colors.accentMint} />
            </View>
            <Text style={styles.kpiValueWhite}>{kpis.occupancyPct}%</Text>
            <Text style={styles.kpiSubSilver}>Net yield healthy</Text>
          </Pressable>
        </View>
      </View>

      {/* Quick Actions Pill Row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickActionsRow}
      >
        <Pressable
          testID="quick-action-record-rent"
          accessibilityRole="button"
          onPress={() => openSheet('record_rent')}
          style={styles.quickActionPill}
        >
          <PlusCircle size={14} color={THEME.colors.accentLime} />
          <Text style={styles.quickActionLabel}>Record Rent</Text>
        </Pressable>

        <Pressable
          testID="quick-action-log-expense"
          accessibilityRole="button"
          onPress={() => openSheet('add_expense')}
          style={styles.quickActionPill}
        >
          <Receipt size={14} color={THEME.colors.accentLavender} />
          <Text style={styles.quickActionLabel}>Log Expense</Text>
        </Pressable>

        <Pressable
          testID="quick-action-split-utility"
          accessibilityRole="button"
          onPress={() => navigateToFinance('splitter')}
          style={styles.quickActionPill}
        >
          <Sliders size={14} color={THEME.colors.accentPink} />
          <Text style={styles.quickActionLabel}>Split Utility</Text>
        </Pressable>
      </ScrollView>

      {/* Cashflow Analytics Chart */}
      <CashflowChart series={cashflowSeries} />

      {/* Recent Activity Feed */}
      <View testID="recent-activity-card" style={styles.activityCard}>
        <View style={styles.activityHeader}>
          <Text style={styles.activityTitle}>Recent Activity</Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => navigateToFinance('ledger', 'all')}
          >
            <Text style={styles.viewAllText}>View all</Text>
          </Pressable>
        </View>

        {recentActivities.length === 0 ? (
          <Text style={styles.emptyActivityText}>No recent activity yet.</Text>
        ) : (
          <View style={styles.activityList}>
            {recentActivities.map((item) => (
              <View key={item.id} style={styles.activityRow}>
                <View style={styles.activityLeft}>
                  <View
                    style={[
                      styles.activityDot,
                      { backgroundColor: getToneColor(item.tone) },
                    ]}
                  />
                  <Text numberOfLines={1} style={styles.activityMessage}>
                    {item.message}
                  </Text>
                </View>
                <Text style={styles.activityTime}>
                  {formatActivityTime(item.createdAt)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: THEME.spacing.lg,
    gap: THEME.spacing.lg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.md,
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  brandTitle: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: THEME.colors.textWhite,
  },
  periodBadge: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.full,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 2,
  },
  periodBadgeText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.textSilver,
  },
  subtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.accentPink,
  },
  kpiGrid: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.card,
  },
  kpiCardLime: {
    backgroundColor: THEME.colors.accentLime,
  },
  kpiCardLavender: {
    backgroundColor: THEME.colors.accentLavender,
  },
  kpiCardPink: {
    backgroundColor: THEME.colors.accentPink,
  },
  kpiCardTeal: {
    backgroundColor: THEME.colors.accentTeal,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  kpiCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: THEME.spacing.sm,
  },
  kpiTitleDark: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: THEME.colors.bgPhone,
    opacity: 0.8,
  },
  kpiTitleMint: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: THEME.colors.accentMint,
  },
  kpiValueDark: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 24,
    lineHeight: 26,
    color: THEME.colors.bgPhone,
    ...THEME.fonts.tabular,
  },
  kpiValueWhite: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 24,
    lineHeight: 26,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  kpiSubDark: {
    marginTop: 6,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.bgPhone,
    opacity: 0.8,
  },
  kpiSubSilver: {
    marginTop: 6,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.textSilver,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  quickActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
  },
  quickActionLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  activityCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.card,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: THEME.spacing.md,
  },
  activityTitle: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  viewAllText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentLime,
  },
  emptyActivityText: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  activityList: {
    gap: THEME.spacing.md,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  activityLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
    minWidth: 0,
  },
  activityDot: {
    width: 8,
    height: 8,
    borderRadius: THEME.radii.full,
  },
  activityMessage: {
    flex: 1,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textLight,
  },
  activityTime: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textMuted,
  },
});
