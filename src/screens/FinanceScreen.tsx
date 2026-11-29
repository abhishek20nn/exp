import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExpensesSubTab } from '../components/finance/ExpensesSubTab';
import { LedgerSubTab } from '../components/finance/LedgerSubTab';
import { ReportsSubTab } from '../components/finance/ReportsSubTab';
import { UtilitySplitterSubTab } from '../components/finance/UtilitySplitterSubTab';
import { useModal } from '../components/modals/ModalContext';
import { THEME } from '../theme';
import type { FinanceSubTab } from '../types/domain';

const FINANCE_SUB_TABS: ReadonlyArray<{ key: FinanceSubTab; label: string }> = [
  { key: 'ledger', label: 'Ledger' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'splitter', label: 'Splitter' },
  { key: 'reports', label: 'Reports' },
];

export function FinanceScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { financeSubTab, setFinanceSubTab, selectedPropertyId, openSheet } =
    useModal();

  const renderActiveSubTab = () => {
    switch (financeSubTab) {
      case 'ledger':
        return <LedgerSubTab />;
      case 'expenses':
        return <ExpensesSubTab />;
      case 'splitter':
        return <UtilitySplitterSubTab />;
      case 'reports':
        return <ReportsSubTab />;
    }
  };

  return (
    <ScrollView
      testID="finance-screen-scroll"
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
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Finance &amp; Rent</Text>
          <Text style={styles.subtitle}>
            Ledger, expenses, utility split &amp; P&amp;L
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            openSheet('add_expense', { propertyId: selectedPropertyId })
          }
          style={styles.addExpenseButton}
        >
          <Text style={styles.addExpenseText}>+ Expense</Text>
        </Pressable>
      </View>

      <View style={styles.segmentedControl}>
        {FINANCE_SUB_TABS.map((tab) => {
          const isActive = financeSubTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              testID={`finance-subtab-${tab.key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              onPress={() => setFinanceSubTab(tab.key)}
              style={[
                styles.segmentButton,
                isActive && styles.segmentButtonActive,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentLabel,
                  isActive && styles.segmentLabelActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {renderActiveSubTab()}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: THEME.spacing.lg,
    gap: THEME.spacing.card,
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
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.textWhite,
  },
  subtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  addExpenseButton: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  addExpenseText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.accentLime,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.xs,
    gap: THEME.spacing.xs,
  },
  segmentButton: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: THEME.radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonActive: {
    backgroundColor: THEME.colors.accentLime,
  },
  segmentLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  segmentLabelActive: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
});
