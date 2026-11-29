import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { ArchGridBackground } from './src/components/ArchGridBackground';
import { ToastBanner, ToastProvider } from './src/components/ToastBanner';
import { BottomSheetModal } from './src/components/modals/BottomSheetModal';
import { ModalProvider } from './src/components/modals/ModalContext';
import type { SQLiteDatabaseAdapter } from './src/db/database';
import { AppNavigator } from './src/navigation/AppNavigator';
import { SecurityGate } from './src/security/SecurityGate';
import {
  PortfolioProvider,
  usePortfolioStore,
} from './src/state/usePortfolioStore';
import { THEME } from './src/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export interface AppProps {
  db?: SQLiteDatabaseAdapter;
  now?: Date;
  securityGate?: React.ComponentType<{ children: React.ReactNode }>;
}

function AppShell({
  securityGate: SecurityGateComponent,
}: {
  securityGate: React.ComponentType<{ children: React.ReactNode }>;
}): React.JSX.Element {
  const { isLoading, snapshot } = usePortfolioStore();

  if (isLoading && !snapshot) {
    return (
      <View testID="app-loading-container" style={styles.loadingContainer}>
        <ArchGridBackground />
        <ActivityIndicator size="large" color={THEME.colors.accentLime} />
      </View>
    );
  }

  return (
    <SecurityGateComponent>
      <View style={styles.container}>
        <ArchGridBackground />
        <AppNavigator />
        <BottomSheetModal />
      </View>
    </SecurityGateComponent>
  );
}

export default function App({
  db,
  now,
  securityGate: SecurityGateComponent = SecurityGate,
}: AppProps): React.JSX.Element | null {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <PortfolioProvider db={db} now={now}>
          <ToastProvider>
            <BottomSheetModalProvider>
              <ModalProvider>
                <AppShell securityGate={SecurityGateComponent} />
              </ModalProvider>
            </BottomSheetModalProvider>
            <ToastBanner />
          </ToastProvider>
        </PortfolioProvider>
        <StatusBar style="light" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bgPhone,
  },
});
