/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const {
    FlatList,
    Pressable,
    ScrollView,
    TextInput,
    View,
  } = require('react-native');

  const BottomSheetDismissContext = React.createContext(null);

  const BottomSheetModalProvider = ({ children }) =>
    React.createElement(View, { testID: 'bottom-sheet-provider' }, children);

  const BottomSheetModal = React.forwardRef(
    ({ children, onDismiss, onChange, backdropComponent: Backdrop, ...rest }, ref) => {
      const [isOpen, setIsOpen] = React.useState(false);

      const dismiss = React.useCallback(() => {
        setIsOpen(false);
        if (onChange) onChange(-1);
        if (onDismiss) onDismiss();
      }, [onChange, onDismiss]);

      React.useImperativeHandle(
        ref,
        () => ({
          present: () => {
            setIsOpen(true);
            if (onChange) onChange(0);
          },
          dismiss,
          close: dismiss,
          expand: () => {
            setIsOpen(true);
            if (onChange) onChange(0);
          },
          collapse: () => {
            if (onChange) onChange(0);
          },
          snapToIndex: (idx) => {
            if (idx < 0) {
              dismiss();
            } else {
              setIsOpen(true);
              if (onChange) onChange(idx);
            }
          },
        }),
        [dismiss, onChange],
      );

      if (!isOpen) {
        return null;
      }

      return React.createElement(
        BottomSheetDismissContext.Provider,
        { value: dismiss },
        React.createElement(
          View,
          { testID: 'gorhom-bottom-sheet-modal-host', ...rest },
          Backdrop
            ? React.createElement(Backdrop, {
                animatedIndex: { value: 0 },
                animatedPosition: { value: 0 },
              })
            : null,
          React.createElement(
            View,
            { testID: 'gorhom-bottom-sheet-modal-content' },
            children,
          ),
        ),
      );
    },
  );

  const BottomSheet = React.forwardRef(
    ({ children, index = 0, onClose, onChange, backdropComponent: Backdrop, ...rest }, ref) => {
      const [open, setOpen] = React.useState(index >= 0);

      React.useEffect(() => {
        setOpen(index >= 0);
      }, [index]);

      const closeSheet = React.useCallback(() => {
        setOpen(false);
        if (onChange) onChange(-1);
        if (onClose) onClose();
      }, [onChange, onClose]);

      React.useImperativeHandle(
        ref,
        () => ({
          close: closeSheet,
          expand: () => {
            setOpen(true);
            if (onChange) onChange(0);
          },
          collapse: () => undefined,
          snapToIndex: (idx) => {
            if (idx < 0) {
              closeSheet();
            } else {
              setOpen(true);
              if (onChange) onChange(idx);
            }
          },
        }),
        [closeSheet, onChange],
      );

      if (!open) {
        return null;
      }

      return React.createElement(
        BottomSheetDismissContext.Provider,
        { value: closeSheet },
        React.createElement(
          View,
          { testID: 'gorhom-bottom-sheet', ...rest },
          Backdrop
            ? React.createElement(Backdrop, {
                animatedIndex: { value: 0 },
                animatedPosition: { value: 0 },
              })
            : null,
          children,
        ),
      );
    },
  );

  const BottomSheetView = ({ children, ...rest }) =>
    React.createElement(View, rest, children);

  const BottomSheetScrollView = ({ children, ...rest }) =>
    React.createElement(ScrollView, rest, children);

  const BottomSheetBackdrop = ({
    children,
    onPress,
    pressBehavior = 'close',
    disappearsOnIndex: _disappearsOnIndex,
    appearsOnIndex: _appearsOnIndex,
    animatedIndex: _animatedIndex,
    animatedPosition: _animatedPosition,
    ...rest
  }) => {
    const dismissFromContext = React.useContext(BottomSheetDismissContext);
    const handlePress = React.useCallback(() => {
      if (typeof onPress === 'function') {
        onPress();
        return;
      }
      if (pressBehavior !== 'none' && dismissFromContext) {
        dismissFromContext();
      }
    }, [dismissFromContext, onPress, pressBehavior]);

    return React.createElement(
      Pressable,
      { testID: 'bottom-sheet-backdrop', onPress: handlePress, ...rest },
      children,
    );
  };

  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetModalProvider,
    BottomSheetModal,
    BottomSheetView,
    BottomSheetScrollView,
    BottomSheetFlatList: FlatList,
    BottomSheetTextInput: TextInput,
    BottomSheetBackdrop,
  };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');

  function createSvgElement(tag, useText = false) {
    const Comp = ({ children, ...props }) => {
      const baseProps = {
        ...props,
        accessibilityHint: props.accessibilityHint ?? tag,
      };
      if (useText) {
        return React.createElement(Text, baseProps, children);
      }
      if (typeof props.onPress === 'function') {
        return React.createElement(Pressable, baseProps, children);
      }
      return React.createElement(View, baseProps, children);
    };
    Comp.displayName = `MockSvg${tag}`;
    return Comp;
  }

  const Svg = createSvgElement('Svg');
  const BaseG = createSvgElement('G');
  const Rect = createSvgElement('Rect');
  const Line = createSvgElement('Line');
  const Circle = createSvgElement('Circle');
  const Path = createSvgElement('Path');
  const Polygon = createSvgElement('Polygon');
  const Polyline = createSvgElement('Polyline');
  const SvgText = createSvgElement('Text', true);
  const TSpan = createSvgElement('TSpan', true);
  const Defs = createSvgElement('Defs');
  const Pattern = createSvgElement('Pattern');
  const ClipPath = createSvgElement('ClipPath');
  const LinearGradient = createSvgElement('LinearGradient');
  const Stop = createSvgElement('Stop');

  const G = ({ children, ...props }) => {
    let effectiveOnPress = props.onPress;
    if (typeof effectiveOnPress !== 'function') {
      for (const child of React.Children.toArray(children)) {
        if (React.isValidElement(child) && child.type !== G) {
          const childOnPress = child.props && child.props.onPress;
          if (typeof childOnPress === 'function') {
            effectiveOnPress = childOnPress;
            break;
          }
        }
      }
    }
    return React.createElement(
      BaseG,
      effectiveOnPress ? { ...props, onPress: effectiveOnPress } : props,
      children,
    );
  };
  G.displayName = 'MockSvgG';

  return {
    __esModule: true,
    default: Svg,
    Svg,
    G,
    Rect,
    Line,
    Circle,
    Path,
    Polygon,
    Polyline,
    Text: SvgText,
    TSpan,
    Defs,
    Pattern,
    ClipPath,
    LinearGradient,
    Stop,
  };
});

jest.mock('@react-native-community/slider', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: React.forwardRef(({ value = 0, minimumValue = 0, maximumValue = 100, ...rest }, ref) =>
      React.createElement(View, {
        ref,
        accessible: true,
        accessibilityRole: 'adjustable',
        accessibilityValue: {
          min: Number(minimumValue),
          max: Number(maximumValue),
          now: Number(value),
        },
        value,
        minimumValue,
        maximumValue,
        ...rest,
      }),
    ),
  };
});

jest.mock('expo-font', () => ({
  useFonts: jest.fn(() => [true, null]),
  loadAsync: jest.fn(async () => undefined),
  isLoaded: jest.fn(() => true),
  isLoading: jest.fn(() => false),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
  hide: jest.fn(() => undefined),
}));

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    { __esModule: true },
    {
      get(target, prop) {
        if (typeof prop === 'symbol') {
          return Reflect.get(target, prop);
        }
        if (prop === '__esModule') {
          return true;
        }
        if (prop === 'default') {
          return target;
        }
        const IconComp = (props) =>
          React.createElement(View, {
            testID: props.testID ?? `lucide-${prop}`,
            ...props,
          });
        IconComp.displayName = `Lucide_${prop}`;
        return IconComp;
      },
    },
  );
});

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const {
    FlatList,
    Pressable,
    ScrollView,
    TouchableOpacity,
    View,
  } = require('react-native');
  return {
    __esModule: true,
    GestureHandlerRootView: ({ children, ...rest }) =>
      React.createElement(View, rest, children),
    TouchableOpacity,
    ScrollView,
    FlatList,
    Pressable,
    Swipeable: ({ children }) => React.createElement(View, {}, children),
    GestureDetector: ({ children }) => React.createElement(View, {}, children),
    Gesture: {
      Tap: () => ({ onEnd: () => ({}) }),
      Pan: () => ({ onUpdate: () => ({ onEnd: () => ({}) }) }),
    },
    State: { ACTIVE: 4, END: 5 },
  };
});

jest.mock('react-native-worklets', () => ({
  __esModule: true,
  default: {},
}));

jest.mock('react-native-reanimated', () => {
  const { ScrollView, Text, View } = require('react-native');
  const chainable = {
    duration: () => chainable,
    delay: () => chainable,
    springify: () => chainable,
  };
  return {
    __esModule: true,
    default: {
      View,
      Text,
      ScrollView,
      createAnimatedComponent: (Comp) => Comp,
    },
    View,
    Text,
    ScrollView,
    createAnimatedComponent: (Comp) => Comp,
    useSharedValue: (initial) => ({ value: initial }),
    useAnimatedStyle: (fn) => fn(),
    withTiming: (value) => value,
    withSpring: (value) => value,
    withDelay: (_delay, value) => value,
    runOnJS: (fn) => fn,
    FadeIn: chainable,
    FadeOut: chainable,
    SlideInUp: chainable,
    SlideInDown: chainable,
    Easing: {
      linear: (t) => t,
      ease: (t) => t,
      inOut: () => (t) => t,
    },
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    SafeAreaProvider: ({ children }) =>
      React.createElement(View, { testID: 'safe-area-provider' }, children),
    SafeAreaView: ({ children, ...rest }) =>
      React.createElement(View, rest, children),
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
    initialWindowMetrics: {
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 24, bottom: 16, left: 0, right: 0 },
    },
  };
});

afterEach(() => {
  jest.useRealTimers();
});
