import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { formatINR } from '../domain/currency';
import { THEME } from '../theme';
import type { UnitSnapshot } from '../types/domain';

export interface UnitFloorPlanSvgProps {
  units: UnitSnapshot[];
  onSelectUnit: (unit: UnitSnapshot) => void;
}

function getUnitColors(status: UnitSnapshot['status']) {
  if (status === 'paid') {
    return {
      fill: THEME.colors.paidFill,
      stroke: THEME.colors.accentLime,
      statusColor: THEME.colors.accentLime,
    };
  }
  if (status === 'overdue') {
    return {
      fill: THEME.colors.overdueFill,
      stroke: THEME.colors.accentPink,
      statusColor: THEME.colors.accentPink,
    };
  }
  return {
    fill: THEME.colors.vacantFill,
    stroke: THEME.colors.statusVacantStroke,
    statusColor: THEME.colors.textSecondary,
  };
}

export function UnitFloorPlanSvg({
  units,
  onSelectUnit,
}: UnitFloorPlanSvgProps): React.JSX.Element {
  return (
    <View testID="unit-floor-plan-container" style={styles.container}>
      <Svg
        viewBox={THEME.layout.blueprintViewBox}
        width="100%"
        height="100%"
      >
        <Rect
          x={8}
          y={8}
          width={280}
          height={214}
          fill="none"
          stroke={THEME.colors.borderBlueprintOuter}
          strokeWidth={1.5}
          strokeDasharray="4 2"
        />
        <Line
          x1={8}
          y1={112}
          x2={288}
          y2={112}
          stroke={THEME.colors.borderBlueprintCorridor}
          strokeWidth={1}
        />
        <SvgText
          x={148}
          y={114}
          textAnchor="middle"
          fill={THEME.colors.textMuted}
          fontSize={7}
          fontFamily={THEME.fonts.bodyRegular}
        >
          COMMON CORRIDOR
        </SvgText>

        {units.map((unit) => {
          const { fill, stroke, statusColor } = getUnitColors(unit.status);
          return (
            <G
              key={unit.id}
              testID={`svg-unit-${unit.label}`}
              onPress={() => onSelectUnit(unit)}
              accessible
              accessibilityLabel={`Unit ${unit.label}, ${unit.unitType}, ${unit.status}, ${formatINR(unit.monthlyRent)}`}
            >
              <Rect
                x={unit.svgX}
                y={unit.svgY}
                width={unit.svgW}
                height={unit.svgH}
                rx={THEME.radii.sm}
                fill={fill}
                stroke={stroke}
                strokeWidth={1.5}
              />
              <SvgText
                x={unit.svgX + 10}
                y={unit.svgY + 20}
                fill={THEME.colors.textWhite}
                fontSize={11}
                fontWeight="700"
                fontFamily={THEME.fonts.displayBold}
              >
                {unit.label}
              </SvgText>
              <SvgText
                x={unit.svgX + unit.svgW - 10}
                y={unit.svgY + 20}
                textAnchor="end"
                fill={statusColor}
                fontSize={8}
                fontWeight="600"
                fontFamily={THEME.fonts.bodySemiBold}
              >
                {unit.status.toUpperCase()}
              </SvgText>
              <SvgText
                x={unit.svgX + 10}
                y={unit.svgY + 42}
                fill={THEME.colors.textSecondary}
                fontSize={9}
                fontFamily={THEME.fonts.bodyRegular}
              >
                {unit.unitType}
              </SvgText>
              <SvgText
                x={unit.svgX + 10}
                y={unit.svgY + 66}
                fill={THEME.colors.textPrimary}
                fontSize={11}
                fontWeight="600"
                fontFamily={THEME.fonts.bodySemiBold}
              >
                {formatINR(unit.monthlyRent)}
              </SvgText>
            </G>
          );
        })}
      </Svg>

      {units.map((unit) => (
        <Pressable
          key={`hit-${unit.id}`}
          testID={`svg-unit-hit-${unit.id}`}
          accessibilityRole="button"
          accessibilityLabel={`Inspect Unit ${unit.label}`}
          hitSlop={4}
          onPress={() => onSelectUnit(unit)}
          style={[
            styles.hitOverlay,
            {
              left: `${(unit.svgX / THEME.layout.blueprintWidth) * 100}%`,
              top: `${(unit.svgY / THEME.layout.blueprintHeight) * 100}%`,
              width: `${(unit.svgW / THEME.layout.blueprintWidth) * 100}%`,
              height: `${(unit.svgH / THEME.layout.blueprintHeight) * 100}%`,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: THEME.layout.blueprintAspectRatio,
    backgroundColor: THEME.colors.bgBlueprint,
    borderRadius: THEME.radii.md,
    borderWidth: 1,
    borderColor: THEME.colors.white05,
    overflow: 'hidden',
    position: 'relative',
  },
  hitOverlay: {
    position: 'absolute',
    minWidth: THEME.layout.minTouchTarget,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.sm,
  },
});
