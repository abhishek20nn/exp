import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import {
  formatINR,
  parseIndianNumber,
  sanitizeNumericInput,
} from '../../domain/currency';
import { allocateUtilitySplit } from '../../domain/splitter';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import type { PropertySnapshot } from '../../types/domain';
import { useToast } from '../ToastBanner';

function buildWeightsForProperty(
  property: PropertySnapshot | undefined,
  defaultPropertyId: string,
  defaultWeights: Record<string, number>,
): Record<string, number> {
  if (!property) {
    return {};
  }
  const next: Record<string, number> = {};
  const equalWeight =
    property.units.length > 0 ? Math.round(100 / property.units.length) : 0;
  for (const unit of property.units) {
    if (
      property.id === defaultPropertyId &&
      typeof defaultWeights[unit.id] === 'number'
    ) {
      next[unit.id] = defaultWeights[unit.id];
    } else {
      next[unit.id] = equalWeight;
    }
  }
  return next;
}

export function UtilitySplitterSubTab(): React.JSX.Element {
  const { snapshot, splitterDefaults, splitUtility, isSubmitting } =
    usePortfolioStore();
  const { showToast } = useToast();

  const properties = snapshot?.properties ?? [];
  const defaultPropertyId =
    splitterDefaults?.propertyId ?? properties[0]?.id ?? 'prop-1';

  const [selectedPropertyId, setSelectedPropertyId] =
    useState<string>(defaultPropertyId);
  const [poolTotal, setPoolTotal] = useState<number>(
    splitterDefaults?.utilityTotal ?? 6400,
  );
  const [poolText, setPoolText] = useState<string>(
    String(splitterDefaults?.utilityTotal ?? 6400),
  );
  const [weights, setWeights] = useState<Record<string, number>>(() => {
    const initialProp =
      properties.find((p) => p.id === defaultPropertyId) ?? properties[0];
    return buildWeightsForProperty(
      initialProp,
      defaultPropertyId,
      splitterDefaults?.weights ?? {},
    );
  });
  const [inlineWarning, setInlineWarning] = useState<string | null>(null);

  const lastDefaultsSignatureRef = useRef<string>('');
  const splitLockRef = useRef(false);

  const selectedProperty = useMemo(
    () =>
      properties.find((p) => p.id === selectedPropertyId) ?? properties[0],
    [properties, selectedPropertyId],
  );

  useEffect(() => {
    const signature = JSON.stringify({
      propertyId: splitterDefaults?.propertyId ?? '',
      utilityTotal: splitterDefaults?.utilityTotal ?? 6400,
      weights: splitterDefaults?.weights ?? {},
      propIds: properties.map((p) => p.id),
    });
    if (signature === lastDefaultsSignatureRef.current) {
      return;
    }
    lastDefaultsSignatureRef.current = signature;

    const targetPropId =
      properties.find((p) => p.id === splitterDefaults?.propertyId)?.id ??
      properties[0]?.id ??
      '';
    const targetProp = properties.find((p) => p.id === targetPropId);
    if (targetPropId) {
      setSelectedPropertyId(targetPropId);
    }
    const nextTotal = splitterDefaults?.utilityTotal ?? 6400;
    setPoolTotal(nextTotal);
    setPoolText(String(nextTotal));
    setWeights(
      buildWeightsForProperty(
        targetProp,
        splitterDefaults?.propertyId ?? targetPropId,
        splitterDefaults?.weights ?? {},
      ),
    );
  }, [properties, splitterDefaults]);

  const propertyUnits = selectedProperty?.units ?? [];
  const occupiedCount = propertyUnits.filter(
    (unit) => unit.status !== 'vacant',
  ).length;

  const allocations = useMemo(
    () =>
      allocateUtilitySplit(
        poolTotal,
        propertyUnits.map((unit) => ({
          unitId: unit.id,
          unitLabel: unit.label,
          weight: weights[unit.id] ?? 0,
        })),
      ),
    [poolTotal, propertyUnits, weights],
  );

  const handleSelectProperty = (prop: PropertySnapshot) => {
    setInlineWarning(null);
    setSelectedPropertyId(prop.id);
    setWeights(
      buildWeightsForProperty(
        prop,
        splitterDefaults?.propertyId ?? '',
        splitterDefaults?.weights ?? {},
      ),
    );
  };

  const handlePoolSliderChange = (value: number) => {
    setInlineWarning(null);
    const rounded = Math.max(0, Math.round(value));
    setPoolTotal(rounded);
    setPoolText(String(rounded));
  };

  const handlePoolTextChange = (raw: string) => {
    setInlineWarning(null);
    const sanitized = sanitizeNumericInput(raw);
    setPoolText(sanitized);
    if (!sanitized) {
      setPoolTotal(0);
      return;
    }
    const parsed = Math.max(0, Math.round(parseIndianNumber(sanitized)));
    setPoolTotal(Number.isFinite(parsed) ? parsed : 0);
  };

  const handleUnitWeightChange = (unitId: string, value: number) => {
    setInlineWarning(null);
    const rounded = Math.max(0, Math.min(100, Math.round(value)));
    setWeights((prev) => ({ ...prev, [unitId]: rounded }));
  };

  const noOccupiedGuard = occupiedCount === 0 && poolTotal > 0;

  const handleSendSplitInvoices = async () => {
    if (splitLockRef.current || isSubmitting || !selectedProperty) {
      return;
    }
    if (noOccupiedGuard || propertyUnits.length === 0) {
      setInlineWarning(
        'Cannot split utility charges when selected property has no occupied units.',
      );
      return;
    }

    splitLockRef.current = true;
    setInlineWarning(null);

    try {
      const result = await splitUtility({
        propertyId: selectedProperty.id,
        utilityTotal: poolTotal,
        allocations: allocations.map((alloc) => ({
          unitId: alloc.unitId,
          unitLabel: alloc.unitLabel,
          weight: alloc.weight,
        })),
      });

      if (!result) {
        setInlineWarning('Failed to save utility split invoices.');
        return;
      }

      const persistedTotal = result.allocations.reduce(
        (sum, alloc) => sum + alloc.amount,
        0,
      );
      const lines = [
        `RENTLY. Utility Split — ${selectedProperty.name}`,
        `Total Pool: ${formatINR(persistedTotal)}`,
        ...result.allocations.map(
          (a) => `- ${a.unitId} (${a.sharePct}%): ${formatINR(a.amount)}`,
        ),
      ];
      try {
        await Share.share({
          message: lines.join('\n'),
          title: `${selectedProperty.name} Utility Split`,
        });
      } catch {
        // Ignore share dismissal/errors; split is already persisted.
      }

      showToast(
        `Utility invoices shared with ${propertyUnits.length} units`,
      );
    } finally {
      splitLockRef.current = false;
    }
  };

  return (
    <View testID="finance-splitter-tab" style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.propertyRow}
      >
        {properties.map((prop) => {
          const isActive = selectedProperty?.id === prop.id;
          return (
            <Pressable
              key={prop.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              onPress={() => handleSelectProperty(prop)}
              style={[
                styles.propertyPill,
                isActive && styles.propertyPillActive,
              ]}
            >
              <Text
                style={[
                  styles.propertyPillText,
                  isActive && styles.propertyPillTextActive,
                ]}
              >
                {prop.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.card}>
        <View style={styles.poolHeader}>
          <Text style={styles.cardTitle}>
            Shared Utility / Maintenance Pool
          </Text>
          <Text style={styles.poolTotalText}>{formatINR(poolTotal)}</Text>
        </View>

        <Slider
          accessible={true}
          accessibilityRole="adjustable"
          accessibilityLabel="Shared utility pool slider"
          minimumValue={1000}
          maximumValue={25000}
          step={200}
          value={Math.min(25000, Math.max(1000, poolTotal))}
          onValueChange={handlePoolSliderChange}
          minimumTrackTintColor={THEME.colors.accentLime}
          maximumTrackTintColor={THEME.colors.sliderTrack}
          thumbTintColor={THEME.colors.accentLime}
        />

        <View style={styles.captionRow}>
          <Text style={styles.captionText}>₹1,000</Text>
          <Text style={styles.captionPropName}>
            {selectedProperty?.name ?? ''}
          </Text>
          <Text style={styles.captionText}>₹25,000</Text>
        </View>

        <View style={styles.overrideRow}>
          <Text style={styles.overrideLabel}>Custom Pool Amount (₹)</Text>
          <TextInput
            value={poolText}
            onChangeText={handlePoolTextChange}
            keyboardType="numeric"
            placeholder="6400"
            placeholderTextColor={THEME.colors.textMuted}
            style={styles.overrideInput}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Interactive Unit Allocation</Text>

        {propertyUnits.length === 0 ? (
          <Text style={styles.warningText}>
            No units available for this property.
          </Text>
        ) : (
          <View style={styles.unitList}>
            {propertyUnits.map((unit, index) => {
              const alloc = allocations[index] ?? {
                unitId: unit.id,
                sharePct: 0,
                amount: 0,
                weight: 0,
              };
              const weightValue = weights[unit.id] ?? 0;

              return (
                <View key={unit.id} style={styles.unitAllocRow}>
                  <View style={styles.unitAllocHeader}>
                    <Text style={styles.unitAllocLabel}>
                      {unit.id} ({alloc.sharePct}%)
                    </Text>
                    <Text style={styles.unitAllocAmount}>
                      {formatINR(alloc.amount)}
                    </Text>
                  </View>
                  <Slider
                    accessible={true}
                    accessibilityRole="adjustable"
                    accessibilityLabel={`Weight slider for ${unit.id}`}
                    minimumValue={0}
                    maximumValue={100}
                    step={5}
                    value={weightValue}
                    onValueChange={(val) =>
                      handleUnitWeightChange(unit.id, val)
                    }
                    minimumTrackTintColor={THEME.colors.accentLavender}
                    maximumTrackTintColor={THEME.colors.sliderTrack}
                    thumbTintColor={THEME.colors.accentLavender}
                  />
                </View>
              );
            })}
          </View>
        )}

        {noOccupiedGuard ? (
          <Text accessibilityRole="alert" style={styles.warningText}>
            All units in {selectedProperty?.name ?? 'this property'} are vacant.
            Set pool to ₹0 or assign a tenant before splitting.
          </Text>
        ) : null}

        {inlineWarning ? (
          <Text accessibilityRole="alert" style={styles.warningText}>
            {inlineWarning}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={isSubmitting || noOccupiedGuard || propertyUnits.length === 0}
        onPress={() => void handleSendSplitInvoices()}
        style={[
          styles.submitButton,
          (isSubmitting || noOccupiedGuard || propertyUnits.length === 0) &&
            styles.buttonDisabled,
        ]}
      >
        <Text style={styles.submitButtonText}>Send Split Invoices</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  propertyRow: {
    gap: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xxs,
  },
  propertyPill: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  propertyPillActive: {
    backgroundColor: THEME.colors.accentLavender,
    borderColor: THEME.colors.accentLavender,
  },
  propertyPillText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSilver,
  },
  propertyPillTextActive: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
  card: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.sm,
  },
  poolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  cardTitle: {
    flex: 1,
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  poolTotalText: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  captionText: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textMuted,
    ...THEME.fonts.tabular,
  },
  captionPropName: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
    color: THEME.colors.accentLavender,
  },
  overrideRow: {
    marginTop: THEME.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  overrideLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  overrideInput: {
    minWidth: 100,
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.sm,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 6,
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
    textAlign: 'right',
    ...THEME.fonts.tabular,
  },
  unitList: {
    gap: THEME.spacing.md,
    marginTop: THEME.spacing.xs,
  },
  unitAllocRow: {
    gap: THEME.spacing.xs,
  },
  unitAllocHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unitAllocLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textSilver,
  },
  unitAllocAmount: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  warningText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentPink,
  },
  submitButton: {
    width: '100%',
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: THEME.spacing.md,
  },
  submitButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
});
