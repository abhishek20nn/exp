import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MonthlyCashflowPoint } from '../db/repository';
import { formatChartAxisTick, formatINR } from '../domain/currency';
import { THEME } from '../theme';
import type { ChartRange } from '../types/domain';

export interface CashflowChartProps {
  series: MonthlyCashflowPoint[];
}

const CHART_BAR_AREA_HEIGHT = 128;
const DEFAULT_SCALE_MAX = 350_000;
const DEFAULT_TICKS = [
  350_000,
  300_000,
  250_000,
  200_000,
  150_000,
  100_000,
  50_000,
  0,
] as const;

const sanitizeAmount = (v: number): number =>
  Number.isFinite(v) && v > 0 ? v : 0;

export function CashflowChart({
  series,
}: CashflowChartProps): React.JSX.Element {
  const [range, setRange] = useState<ChartRange>('6m');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const displayed = useMemo(
    () => (range === '6m' ? series.slice(-6) : series.slice(-3)),
    [range, series],
  );

  const { scaleMax, ticks } = useMemo(() => {
    const maxDataValue = displayed.reduce(
      (max, point) =>
        Math.max(
          max,
          sanitizeAmount(point.rentCollected),
          sanitizeAmount(point.expensesTotal),
        ),
      0,
    );
    if (maxDataValue <= DEFAULT_SCALE_MAX) {
      return {
        scaleMax: DEFAULT_SCALE_MAX,
        ticks: [...DEFAULT_TICKS],
      };
    }
    const step = Math.max(
      50_000,
      Math.ceil(maxDataValue / 5 / 50_000) * 50_000,
    );
    const computedMax = step * 5;
    return {
      scaleMax: computedMax,
      ticks: [5, 4, 3, 2, 1, 0].map((m) => m * step),
    };
  }, [displayed]);

  const handleToggleRange = (nextRange: ChartRange) => {
    setRange(nextRange);
    setSelectedIndex(null);
  };

  const selectedPoint =
    selectedIndex !== null ? displayed[selectedIndex] ?? null : null;

  return (
    <View testID="cashflow-chart-card" style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Cashflow Analytics</Text>
          <Text style={styles.subtitle}>Rent Collected vs Expenses</Text>
        </View>

        <View style={styles.toggleGroup}>
          <Pressable
            accessibilityRole="button"
            onPress={() => handleToggleRange('6m')}
            style={[
              styles.toggleButton,
              range === '6m' && styles.toggleButtonActive,
            ]}
          >
            <Text
              style={[
                styles.toggleText,
                range === '6m' && styles.toggleTextActive,
              ]}
            >
              6M
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => handleToggleRange('3m')}
            style={[
              styles.toggleButton,
              range === '3m' && styles.toggleButtonActive,
            ]}
          >
            <Text
              style={[
                styles.toggleText,
                range === '3m' && styles.toggleTextActive,
              ]}
            >
              3M
            </Text>
          </Pressable>
        </View>
      </View>

      {selectedPoint ? (
        <View testID="cashflow-tooltip" style={styles.tooltip}>
          <Text style={styles.tooltipMonth}>{selectedPoint.label}</Text>
          <Text style={styles.tooltipRent}>
            Rent {formatINR(sanitizeAmount(selectedPoint.rentCollected))}
          </Text>
          <Text style={styles.tooltipExpense}>
            Exp {formatINR(sanitizeAmount(selectedPoint.expensesTotal))}
          </Text>
        </View>
      ) : null}

      <View style={styles.chartBody}>
        <View style={styles.yAxisColumn}>
          {ticks.map((tick) => (
            <Text key={tick} style={styles.yAxisLabel}>
              {formatChartAxisTick(tick)}
            </Text>
          ))}
        </View>

        <View style={styles.plotContainer}>
          <View style={styles.gridLinesLayer} pointerEvents="none">
            {ticks.map((tick) => (
              <View key={tick} style={styles.gridLine} />
            ))}
          </View>

          <View style={styles.barsRow}>
            {displayed.map((point, index) => {
              const rentAmount = sanitizeAmount(point.rentCollected);
              const expenseAmount = sanitizeAmount(point.expensesTotal);
              const rentHeight =
                rentAmount > 0
                  ? Math.max(
                      4,
                      Math.round(
                        (rentAmount / scaleMax) * CHART_BAR_AREA_HEIGHT,
                      ),
                    )
                  : 0;
              const expenseHeight =
                expenseAmount > 0
                  ? Math.max(
                      4,
                      Math.round(
                        (expenseAmount / scaleMax) * CHART_BAR_AREA_HEIGHT,
                      ),
                    )
                  : 0;
              const isSelected = selectedIndex === index;

              return (
                <Pressable
                  key={`${point.year}-${point.month}`}
                  testID={`cashflow-bar-${point.label}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${point.label} rent ${formatINR(rentAmount)} expenses ${formatINR(expenseAmount)}`}
                  onPress={() =>
                    setSelectedIndex((prev) => (prev === index ? null : index))
                  }
                  style={[
                    styles.monthGroup,
                    isSelected && styles.monthGroupSelected,
                  ]}
                >
                  <View style={styles.barsPair}>
                    <View
                      style={[
                        styles.bar,
                        styles.rentBar,
                        { height: rentHeight },
                      ]}
                    />
                    <View
                      style={[
                        styles.bar,
                        styles.expenseBar,
                        { height: expenseHeight },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.xAxisRow}>
        <View style={styles.yAxisSpacer} />
        <View style={styles.xLabelsRow}>
          {displayed.map((point, index) => (
            <Pressable
              key={`label-${point.year}-${point.month}`}
              onPress={() =>
                setSelectedIndex((prev) => (prev === index ? null : index))
              }
              style={styles.xLabelButton}
            >
              <Text
                style={[
                  styles.xAxisLabel,
                  selectedIndex === index && styles.xAxisLabelSelected,
                ]}
              >
                {point.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  subtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  toggleGroup: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.bgPhone,
    borderRadius: THEME.radii.sm,
    padding: 2,
    borderWidth: 1,
    borderColor: THEME.colors.white05,
  },
  toggleButton: {
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 3,
    borderRadius: 6,
  },
  toggleButtonActive: {
    backgroundColor: THEME.colors.accentLime,
  },
  toggleText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  toggleTextActive: {
    fontFamily: THEME.fonts.bodyBold,
    color: THEME.colors.bgPhone,
  },
  tooltip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderModal,
    borderRadius: THEME.radii.sm,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 6,
    marginBottom: THEME.spacing.sm,
    gap: THEME.spacing.sm,
  },
  tooltipMonth: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 11,
    color: THEME.colors.textWhite,
  },
  tooltipRent: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  tooltipExpense: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.accentLavender,
    ...THEME.fonts.tabular,
  },
  chartBody: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: CHART_BAR_AREA_HEIGHT,
  },
  yAxisColumn: {
    width: 34,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingRight: THEME.spacing.xs,
  },
  yAxisLabel: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 9,
    color: THEME.colors.textMuted,
    ...THEME.fonts.tabular,
  },
  plotContainer: {
    flex: 1,
    position: 'relative',
    justifyContent: 'flex-end',
  },
  gridLinesLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
  },
  gridLine: {
    height: 1,
    backgroundColor: THEME.colors.white05,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    height: CHART_BAR_AREA_HEIGHT,
  },
  monthGroup: {
    flex: 1,
    height: CHART_BAR_AREA_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderRadius: THEME.radii.sm,
  },
  monthGroupSelected: {
    backgroundColor: THEME.colors.white03,
  },
  barsPair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  bar: {
    width: 12,
    borderTopLeftRadius: THEME.radii.xs,
    borderTopRightRadius: THEME.radii.xs,
  },
  rentBar: {
    backgroundColor: THEME.colors.accentLime,
  },
  expenseBar: {
    backgroundColor: THEME.colors.accentLavender,
  },
  xAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: THEME.spacing.xs,
  },
  yAxisSpacer: {
    width: 34,
  },
  xLabelsRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  xLabelButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
  },
  xAxisLabel: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  xAxisLabelSelected: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.accentLime,
  },
});
