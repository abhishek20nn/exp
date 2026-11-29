import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatINR } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useModal } from '../modals/ModalContext';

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

export function ExpensesSubTab(): React.JSX.Element {
  const { snapshot, kpis, activeMonth } = usePortfolioStore();
  const { selectedPropertyId, openSheet } = useModal();

  const monthIndex = Math.min(
    11,
    Math.max(0, (snapshot?.month ?? activeMonth) - 1),
  );
  const shortMonth = SHORT_MONTHS[monthIndex];
  const expenses = snapshot?.expenses ?? [];

  return (
    <View testID="finance-expenses-tab" style={styles.container}>
      <View style={styles.summaryBanner}>
        <View style={styles.bannerInfo}>
          <Text style={styles.bannerLabel}>{shortMonth} Expenses</Text>
          <Text style={styles.bannerTotal}>
            {formatINR(kpis.totalExpenses)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            openSheet('add_expense', { propertyId: selectedPropertyId })
          }
          style={styles.addButton}
        >
          <Text style={styles.addButtonText}>+ Add</Text>
        </Pressable>
      </View>

      {expenses.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No expenses logged yet</Text>
          <Text style={styles.emptyBody}>
            Tap + Add to record maintenance, repairs, or utility bills.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {expenses.map((exp) => (
            <View key={exp.id} style={styles.expenseCard}>
              <View style={styles.expenseInfo}>
                <Text numberOfLines={1} style={styles.expenseTitle}>
                  {exp.title}
                </Text>
                <Text numberOfLines={1} style={styles.expenseMeta}>
                  {exp.category} • {exp.propertyName ?? 'All Properties'} •{' '}
                  {exp.expenseDate}
                </Text>
              </View>
              <Text style={styles.expenseAmount}>
                -{formatINR(exp.amount)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  summaryBanner: {
    backgroundColor: THEME.colors.accentLavender,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.md,
  },
  bannerInfo: {
    flex: 1,
    minWidth: 0,
    gap: THEME.spacing.xxs,
  },
  bannerLabel: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  bannerTotal: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 22,
    color: THEME.colors.bgPhone,
    ...THEME.fonts.tabular,
  },
  addButton: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgPhone,
  },
  addButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLavender,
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
  expenseCard: {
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
  expenseInfo: {
    flex: 1,
    minWidth: 0,
    gap: THEME.spacing.xxs,
  },
  expenseTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  expenseMeta: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  expenseAmount: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 13,
    color: THEME.colors.accentPink,
    ...THEME.fonts.tabular,
  },
});
