import React from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { formatINR } from '../../domain/currency';
import { generatePnlSummary } from '../../domain/receipt';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useToast } from '../ToastBanner';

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

const FULL_MONTHS = [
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

export function ReportsSubTab(): React.JSX.Element {
  const { snapshot, kpis, activeMonth } = usePortfolioStore();
  const { showToast } = useToast();

  const monthIndex = Math.min(
    11,
    Math.max(0, (snapshot?.month ?? activeMonth) - 1),
  );
  const shortMonth = SHORT_MONTHS[monthIndex];
  const fullMonth = FULL_MONTHS[monthIndex];

  const handleExportPnl = async () => {
    if (!snapshot) {
      return;
    }
    const message = generatePnlSummary(snapshot, snapshot.periodLabel);
    try {
      const result = await Share.share({
        message,
        title: `RENTLY. P&L Statement (${snapshot.periodLabel})`,
      });
      if (result.action !== Share.dismissedAction) {
        showToast('Monthly P&L summary exported');
      }
    } catch {
      // Graceful recovery on share failure/cancellation.
    }
  };

  return (
    <View testID="finance-reports-tab" style={styles.container}>
      <View style={styles.noiCard}>
        <Text style={styles.noiTitle}>
          Net Operating Income ({shortMonth})
        </Text>
        <Text style={styles.noiAmount}>
          {formatINR(kpis.netOperatingIncome)}
        </Text>
        <Text style={styles.noiMargin}>
          {kpis.operatingMarginPct}% net operating margin
        </Text>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Gross Collected</Text>
          <Text style={styles.metricValueLime}>
            {formatINR(kpis.collectedRent)}
          </Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Total Expenses</Text>
          <Text style={styles.metricValuePink}>
            {formatINR(kpis.totalExpenses)}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => void handleExportPnl()}
        style={styles.exportButton}
      >
        <Text style={styles.exportButtonText}>
          Export {fullMonth} P&amp;L Statement
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  noiCard: {
    backgroundColor: THEME.colors.accentTeal,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.xs,
  },
  noiTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentMint,
  },
  noiAmount: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 26,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  noiMargin: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textLight,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  metricCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.xs,
  },
  metricLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  metricValueLime: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  metricValuePink: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.accentPink,
    ...THEME.fonts.tabular,
  },
  exportButton: {
    width: '100%',
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: THEME.spacing.md,
  },
  exportButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
});
