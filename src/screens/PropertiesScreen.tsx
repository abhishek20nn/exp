import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnitFloorPlanSvg } from '../components/UnitFloorPlanSvg';
import { useModal } from '../components/modals/ModalContext';
import { formatINR } from '../domain/currency';
import { usePortfolioStore } from '../state/usePortfolioStore';
import { THEME } from '../theme';
import type { UnitSnapshot } from '../types/domain';

function getStatusPillStyle(status: UnitSnapshot['status']) {
  if (status === 'paid') {
    return {
      container: styles.pillPaid,
      text: styles.pillTextPaid,
    };
  }
  if (status === 'overdue') {
    return {
      container: styles.pillOverdue,
      text: styles.pillTextOverdue,
    };
  }
  return {
    container: styles.pillVacant,
    text: styles.pillTextVacant,
  };
}

export function PropertiesScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { snapshot } = usePortfolioStore();
  const { selectedPropertyId, setSelectedPropertyId, openSheet } = useModal();

  const properties = snapshot?.properties ?? [];
  const activeProperty =
    properties.find((p) => p.id === selectedPropertyId) ?? properties[0];

  const handleSelectUnit = (unit: UnitSnapshot) => {
    if (!activeProperty) {
      return;
    }
    openSheet('unit_detail', {
      propertyId: activeProperty.id,
      unitId: unit.id,
    });
  };

  return (
    <ScrollView
      testID="properties-screen-scroll"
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
        <Text style={styles.title}>Properties &amp; Floor Plans</Text>
        <Text style={styles.subtitle}>
          Tap any unit on the architectural blueprint
        </Text>
      </View>

      {/* Property Switcher Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.switcherRow}
      >
        {properties.map((prop) => {
          const isActive = activeProperty?.id === prop.id;
          return (
            <Pressable
              key={prop.id}
              accessibilityRole="button"
              onPress={() => setSelectedPropertyId(prop.id)}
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

      {activeProperty ? (
        <>
          {/* Property Summary Banner */}
          <View testID="property-summary-banner" style={styles.bannerCard}>
            <View style={styles.bannerLeft}>
              <Text style={styles.bannerTitle}>{activeProperty.name}</Text>
              <View style={styles.addressRow}>
                <MapPin size={12} color={THEME.colors.accentLavender} />
                <Text style={styles.addressText}>
                  {activeProperty.address}
                </Text>
              </View>
            </View>

            <View style={styles.bannerRight}>
              <Text style={styles.occupancyRatio}>
                {activeProperty.occupiedUnits}/{activeProperty.totalUnits}
              </Text>
              <Text style={styles.occupancyLabel}>Occupied</Text>
            </View>
          </View>

          {/* Architectural Blueprint Card */}
          <View style={styles.blueprintCard}>
            <View style={styles.blueprintHeader}>
              <Text style={styles.blueprintTitle}>Interactive Blueprint</Text>
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendDotPaid]} />
                  <Text style={styles.legendLabel}>Paid</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendDotOverdue]} />
                  <Text style={styles.legendLabel}>Overdue</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendDotVacant]} />
                  <Text style={styles.legendLabel}>Vacant</Text>
                </View>
              </View>
            </View>

            <UnitFloorPlanSvg
              units={activeProperty.units}
              onSelectUnit={handleSelectUnit}
            />
          </View>

          {/* Unit Cards List */}
          <View style={styles.unitList}>
            {activeProperty.units.map((unit) => {
              const pill = getStatusPillStyle(unit.status);
              return (
                <Pressable
                  key={unit.id}
                  testID={`unit-card-${unit.id}`}
                  accessibilityRole="button"
                  onPress={() => handleSelectUnit(unit)}
                  style={styles.unitCard}
                >
                  <View style={styles.unitCardLeft}>
                    <View style={styles.unitHeadingRow}>
                      <Text style={styles.unitName}>Unit {unit.label}</Text>
                      <Text style={styles.unitType}>{unit.unitType}</Text>
                    </View>
                    <Text style={styles.tenantSubtitle}>
                      {unit.tenantName ?? 'Vacant • Ready to lease'}
                    </Text>
                  </View>

                  <View style={styles.unitCardRight}>
                    <Text style={styles.unitRent}>
                      {formatINR(unit.monthlyRent)}
                    </Text>
                    <View style={[styles.statusPill, pill.container]}>
                      <Text style={[styles.statusPillText, pill.text]}>
                        {unit.status}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.bannerCard}>
          <Text style={styles.subtitle}>No properties available.</Text>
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
    gap: THEME.spacing.card,
  },
  header: {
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
  switcherRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
    paddingBottom: THEME.spacing.xxs,
  },
  propertyPill: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.md,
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
    fontSize: 12,
    color: THEME.colors.textSilver,
  },
  propertyPillTextActive: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
  bannerCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  bannerLeft: {
    flex: 1,
    minWidth: 0,
  },
  bannerTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 14,
    color: THEME.colors.textWhite,
  },
  addressRow: {
    marginTop: THEME.spacing.xxs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  addressText: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  bannerRight: {
    alignItems: 'flex-end',
  },
  occupancyRatio: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  occupancyLabel: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  blueprintCard: {
    backgroundColor: THEME.colors.bgPanel,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  blueprintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  blueprintTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    color: THEME.colors.textSecondary,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.xs,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: THEME.radii.full,
  },
  legendDotPaid: {
    backgroundColor: THEME.colors.accentLime,
  },
  legendDotOverdue: {
    backgroundColor: THEME.colors.accentPink,
  },
  legendDotVacant: {
    backgroundColor: THEME.colors.statusVacantStroke,
  },
  legendLabel: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  unitList: {
    gap: THEME.spacing.sm,
  },
  unitCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  unitCardLeft: {
    flex: 1,
    minWidth: 0,
  },
  unitHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  unitName: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  unitType: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  tenantSubtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  unitCardRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  unitRent: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  statusPill: {
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 2,
    borderRadius: THEME.radii.full,
  },
  pillPaid: {
    backgroundColor: THEME.colors.limePillBg,
  },
  pillOverdue: {
    backgroundColor: THEME.colors.pinkPillBg,
  },
  pillVacant: {
    backgroundColor: THEME.colors.badgeVacantBg,
  },
  statusPillText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
  },
  pillTextPaid: {
    color: THEME.colors.accentLime,
  },
  pillTextOverdue: {
    color: THEME.colors.accentPink,
  },
  pillTextVacant: {
    color: THEME.colors.textSecondary,
  },
});
