import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { THEME } from '../theme';

export function ArchGridBackground(): React.JSX.Element {
  const size = THEME.layout.archGridSize;
  const pathData = `M ${size} 0 L 0 0 0 ${size}`;

  return (
    <View
      pointerEvents="none"
      testID="arch-grid-background"
      style={styles.container}
    >
      <Svg width="100%" height="100%" pointerEvents="none">
        <Defs>
          <Pattern
            id="archGridPattern"
            width={size}
            height={size}
            patternUnits="userSpaceOnUse"
          >
            <Path
              d={pathData}
              fill="none"
              stroke={THEME.colors.gridLine}
              strokeWidth={1}
            />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#archGridPattern)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: THEME.colors.bgPhone,
  },
});
