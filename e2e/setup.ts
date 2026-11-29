import { attachReactNativeIoSpies } from './mocks/ioDoubles';
import { resetAllPersistence } from './mocks/persistenceRegistry';

jest.mock('expo-sqlite', () => require('./mocks/expoSqlite'));
jest.mock('expo-secure-store', () => require('./mocks/expoSecureStore'));
jest.mock('expo-local-authentication', () => require('./mocks/expoLocalAuth'));

jest.mock('expo-clipboard', () => require('./mocks/ioDoubles').mockClipboard);
jest.mock('expo-sharing', () => require('./mocks/ioDoubles').mockSharing);
jest.mock('react-native-view-shot', () => {
  const io = require('./mocks/ioDoubles');
  return {
    __esModule: true,
    default: io.MockViewShot,
    captureRef: io.mockCaptureRef,
  };
});
jest.mock('react-native-worklets', () => ({
  __esModule: true,
  default: {},
}));

jest.mock('@gorhom/bottom-sheet', () => require('./mocks/uiDoubles').mockBottomSheet);
jest.mock('react-native-svg', () => require('./mocks/uiDoubles').mockReactNativeSvg);
jest.mock('@react-native-community/slider', () => require('./mocks/uiDoubles').mockSlider);
jest.mock(
  '@react-native-community/datetimepicker',
  () => require('./mocks/uiDoubles').mockDateTimePicker,
  { virtual: true },
);
jest.mock('expo-font', () => require('./mocks/uiDoubles').mockExpoFont);
jest.mock('expo-splash-screen', () => require('./mocks/uiDoubles').mockExpoSplashScreen);
jest.mock('expo-file-system', () => require('./mocks/uiDoubles').mockExpoFileSystem);
jest.mock('lucide-react-native', () => require('./mocks/uiDoubles').mockLucideIcons);
jest.mock(
  '@expo/vector-icons',
  () => require('./mocks/uiDoubles').mockVectorIcons,
  { virtual: true },
);
jest.mock(
  'react-native-gesture-handler',
  () => require('./mocks/uiDoubles').mockGestureHandler,
);
jest.mock(
  'react-native-reanimated',
  () => require('./mocks/uiDoubles').mockReanimated,
);
jest.mock(
  'react-native-safe-area-context',
  () => require('./mocks/uiDoubles').mockSafeAreaContext,
);

afterEach(() => {
  jest.useRealTimers();
});

const pinnedReact = require('react') as typeof import('react');
const pinnedReactJsxRuntime = require('react/jsx-runtime');
const pinnedReactJsxDevRuntime = require('react/jsx-dev-runtime');
const pinnedTestRenderer = require('test-renderer');
const pinnedRntlPure = require('@testing-library/react-native/pure');
const pinnedRntl = require('@testing-library/react-native');
const pinnedReactNative = require('react-native');

jest.doMock('react', () => pinnedReact);
jest.doMock('react/jsx-runtime', () => pinnedReactJsxRuntime);
jest.doMock('react/jsx-dev-runtime', () => pinnedReactJsxDevRuntime);
jest.doMock('test-renderer', () => pinnedTestRenderer);
jest.doMock('@testing-library/react-native/pure', () => pinnedRntlPure);
jest.doMock('@testing-library/react-native', () => pinnedRntl);
jest.doMock('react-native', () => pinnedReactNative);

attachReactNativeIoSpies(pinnedReactNative as never);

beforeEach(async () => {
  const dbMod = require('../src/db/database') as typeof import('../src/db/database');
  await dbMod.resetDatabaseForTesting();
  resetAllPersistence();
  attachReactNativeIoSpies(pinnedReactNative as never);
});
