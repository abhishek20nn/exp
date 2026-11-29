import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Building2,
  IndianRupee,
  LayoutGrid,
  SlidersHorizontal,
  Users,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useModal } from '../components/modals/ModalContext';
import { FinanceScreen } from '../screens/FinanceScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { PropertiesScreen } from '../screens/PropertiesScreen';
import { TenantsScreen } from '../screens/TenantsScreen';
import { THEME } from '../theme';
import type { NavigationTab } from '../types/domain';

interface TabConfig {
  key: NavigationTab;
  label: string;
  Icon: React.ComponentType<{ size?: number; color?: string }>;
}

const TABS: readonly TabConfig[] = [
  { key: 'home', label: 'Home', Icon: LayoutGrid },
  { key: 'properties', label: 'Properties', Icon: Building2 },
  { key: 'finance', label: 'Finance', Icon: IndianRupee },
  { key: 'tenants', label: 'Tenants', Icon: Users },
  { key: 'profile', label: 'Profile', Icon: SlidersHorizontal },
];

function renderScreenForTab(tab: NavigationTab): React.JSX.Element {
  switch (tab) {
    case 'home':
      return <HomeScreen />;
    case 'properties':
      return <PropertiesScreen />;
    case 'finance':
      return <FinanceScreen />;
    case 'tenants':
      return <TenantsScreen />;
    case 'profile':
      return <ProfileScreen />;
    default:
      return <HomeScreen />;
  }
}

export function AppNavigator(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { activeTab, setActiveTab } = useModal();

  return (
    <View testID="app-navigator" style={styles.root}>
      <View style={styles.screenArea}>{renderScreenForTab(activeTab)}</View>

      <View
        testID="bottom-tab-bar"
        accessibilityRole="tablist"
        style={[
          styles.tabBar,
          { paddingBottom: Math.max(insets.bottom, THEME.spacing.sm) },
        ]}
      >
        {TABS.map(({ key, label, Icon }) => {
          const isActive = activeTab === key;
          const color = isActive
            ? THEME.colors.accentLime
            : THEME.colors.textSecondary;
          return (
            <Pressable
              key={key}
              testID={`tab-${key}`}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: isActive }}
              onPress={() => setActiveTab(key)}
              style={[styles.tabButton, isActive && styles.tabButtonActive]}
            >
              <Icon size={20} color={color} />
              <Text
                numberOfLines={1}
                style={[styles.tabLabel, { color }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  screenArea: {
    flex: 1,
  },
  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: THEME.colors.navBarBg,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderCard,
    paddingHorizontal: THEME.spacing.sm,
    paddingTop: THEME.spacing.sm,
  },
  tabButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    paddingHorizontal: THEME.spacing.xs,
    paddingVertical: 6,
    borderRadius: THEME.radii.lg,
  },
  tabButtonActive: {
    backgroundColor: THEME.colors.limePillBg,
  },
  tabLabel: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 10,
  },
});
