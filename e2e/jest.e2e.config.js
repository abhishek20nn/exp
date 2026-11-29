/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  rootDir: '..',
  testMatch: ['<rootDir>/e2e/**/*.test.ts?(x)'],
  setupFilesAfterEnv: ['<rootDir>/e2e/setup.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@gorhom|lucide-react-native|react-native-svg|react-native-reanimated|react-native-worklets|react-native-gesture-handler|react-native-screens|react-native-safe-area-context|react-native-view-shot|@sentry/react-native))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  moduleNameMapper: {
    '\\.(png|jpg|jpeg|gif|webp|ttf|otf|woff|woff2)$': '<rootDir>/e2e/mocks/assetStub.js',
  },
  clearMocks: true,
};
