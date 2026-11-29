import React from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getPersistenceRegistry } from './persistenceRegistry';

export const mockBottomSheet = (() => {
  const BottomSheetDismissContext = React.createContext<(() => void) | null>(
    null,
  );

  const BottomSheetModalProvider: React.FC<{ children?: React.ReactNode }> = ({
    children,
  }) => React.createElement(View, { testID: 'bottom-sheet-provider' }, children);

  const BottomSheetModal = React.forwardRef<
    {
      present: () => void;
      dismiss: () => void;
      close: () => void;
      expand: () => void;
      collapse: () => void;
      snapToIndex: (index: number) => void;
    },
    {
      children?: React.ReactNode;
      onDismiss?: () => void;
      onChange?: (index: number) => void;
      backdropComponent?: React.ComponentType<{
        animatedIndex?: unknown;
        animatedPosition?: unknown;
      }>;
      snapPoints?: Array<string | number>;
      index?: number;
      enableDynamicSizing?: boolean;
      backgroundStyle?: unknown;
      handleIndicatorStyle?: unknown;
    }
  >(({ children, onDismiss, onChange, backdropComponent: Backdrop, ...rest }, ref) => {
    const [isOpen, setIsOpen] = React.useState(false);

    const dismiss = React.useCallback(() => {
      setIsOpen(false);
      onChange?.(-1);
      onDismiss?.();
    }, [onChange, onDismiss]);

    React.useImperativeHandle(
      ref,
      () => ({
        present: () => {
          setIsOpen(true);
          onChange?.(0);
        },
        dismiss,
        close: dismiss,
        expand: () => {
          setIsOpen(true);
          onChange?.(0);
        },
        collapse: () => {
          onChange?.(0);
        },
        snapToIndex: (idx: number) => {
          if (idx < 0) {
            dismiss();
          } else {
            setIsOpen(true);
            onChange?.(idx);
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
  });

  const BottomSheet = React.forwardRef<
    {
      close: () => void;
      expand: () => void;
      collapse: () => void;
      snapToIndex: (index: number) => void;
    },
    {
      children?: React.ReactNode;
      index?: number;
      onClose?: () => void;
      onChange?: (index: number) => void;
      backdropComponent?: React.ComponentType<{
        animatedIndex?: unknown;
        animatedPosition?: unknown;
      }>;
    }
  >(({ children, index = 0, onClose, onChange, backdropComponent: Backdrop, ...rest }, ref) => {
    const [open, setOpen] = React.useState(index >= 0);

    React.useEffect(() => {
      setOpen(index >= 0);
    }, [index]);

    const closeSheet = React.useCallback(() => {
      setOpen(false);
      onChange?.(-1);
      onClose?.();
    }, [onChange, onClose]);

    React.useImperativeHandle(
      ref,
      () => ({
        close: closeSheet,
        expand: () => {
          setOpen(true);
          onChange?.(0);
        },
        collapse: () => undefined,
        snapToIndex: (idx: number) => {
          if (idx < 0) {
            closeSheet();
          } else {
            setOpen(true);
            onChange?.(idx);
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
  });

  const BottomSheetView: React.FC<{ children?: React.ReactNode }> = ({
    children,
    ...rest
  }) => React.createElement(View, rest, children);

  const BottomSheetScrollView: React.FC<{ children?: React.ReactNode }> = ({
    children,
    ...rest
  }) => React.createElement(ScrollView, rest, children);

  const BottomSheetBackdrop: React.FC<{
    children?: React.ReactNode;
    onPress?: () => void;
    pressBehavior?: 'none' | 'close' | 'collapse' | number;
    disappearsOnIndex?: number;
    appearsOnIndex?: number;
    animatedIndex?: unknown;
    animatedPosition?: unknown;
    style?: React.ComponentProps<typeof Pressable>['style'];
  }> = ({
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
      if (pressBehavior !== 'none') {
        dismissFromContext?.();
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
})();

function createSvgElement(tag: string, useText = false) {
  const Comp: React.FC<Record<string, unknown>> = ({ children, ...props }) => {
    const baseProps = {
      ...props,
      accessibilityHint: (props.accessibilityHint as string | undefined) ?? tag,
    };
    if (useText) {
      return React.createElement(Text, baseProps, children as React.ReactNode);
    }
    if (typeof props.onPress === 'function') {
      return React.createElement(Pressable, baseProps, children as React.ReactNode);
    }
    return React.createElement(View, baseProps, children as React.ReactNode);
  };
  Comp.displayName = `MockSvg${tag}`;
  return Comp;
}

export const mockReactNativeSvg = (() => {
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

  const G: React.FC<Record<string, unknown> & { children?: React.ReactNode }> = ({
    children,
    ...props
  }) => {
    let effectiveOnPress = props.onPress;
    if (typeof effectiveOnPress !== 'function') {
      for (const child of React.Children.toArray(children)) {
        if (React.isValidElement(child) && child.type !== G) {
          const childOnPress = (child.props as Record<string, unknown>).onPress;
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
})();

export const mockSlider = {
  __esModule: true,
  default: React.forwardRef<
    React.ComponentRef<typeof View>,
    Record<string, unknown>
  >(({ value = 0, minimumValue = 0, maximumValue = 100, ...rest }, ref) =>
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
    } as unknown as React.ComponentProps<typeof View>),
  ),
};

export const mockDateTimePicker = {
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    React.createElement(View, {
      testID: (props.testID as string | undefined) ?? 'datetime-picker',
      ...props,
    }),
};

export const mockExpoFont = {
  useFonts: jest.fn(() => [true, null] as const),
  loadAsync: jest.fn(async () => undefined),
  isLoaded: jest.fn(() => true),
  isLoading: jest.fn(() => false),
};

export const mockExpoSplashScreen = {
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
  hide: jest.fn(() => undefined),
};

export const mockExpoFileSystem = {
  documentDirectory: 'file:///mock-docs/',
  cacheDirectory: 'file:///mock-cache/',
  EncodingType: { UTF8: 'utf8', Base64: 'base64' },
  writeAsStringAsync: jest.fn(async (uri: string, content: string) => {
    getPersistenceRegistry().fileSystemFiles.set(uri, content);
  }),
  readAsStringAsync: jest.fn(async (uri: string) => {
    return getPersistenceRegistry().fileSystemFiles.get(uri) ?? '';
  }),
  deleteAsync: jest.fn(async (uri: string) => {
    getPersistenceRegistry().fileSystemFiles.delete(uri);
  }),
  getInfoAsync: jest.fn(async (uri: string) => ({
    exists: getPersistenceRegistry().fileSystemFiles.has(uri),
    uri,
    isDirectory: false,
  })),
};

export const mockLucideIcons = new Proxy(
  { __esModule: true },
  {
    get(target, prop: string | symbol) {
      if (typeof prop === 'symbol') {
        return Reflect.get(target, prop);
      }
      if (prop === '__esModule') {
        return true;
      }
      if (prop === 'default') {
        return target;
      }
      const IconComp: React.FC<Record<string, unknown>> = (props) =>
        React.createElement(View, {
          testID: (props.testID as string | undefined) ?? `lucide-${prop}`,
          ...props,
        });
      IconComp.displayName = `Lucide_${prop}`;
      return IconComp;
    },
  },
);

export const mockVectorIcons = (() => {
  const makeIconFamily = (family: string) => {
    const Comp: React.FC<Record<string, unknown>> = (props) =>
      React.createElement(View, {
        testID: (props.testID as string | undefined) ?? `${family}-${String(props.name ?? 'icon')}`,
        ...props,
      });
    Comp.displayName = family;
    return Comp;
  };
  return {
    __esModule: true,
    Ionicons: makeIconFamily('Ionicons'),
    MaterialIcons: makeIconFamily('MaterialIcons'),
    Feather: makeIconFamily('Feather'),
    MaterialCommunityIcons: makeIconFamily('MaterialCommunityIcons'),
  };
})();

export const mockGestureHandler = {
  __esModule: true,
  GestureHandlerRootView: ({
    children,
    ...rest
  }: {
    children?: React.ReactNode;
  }) => React.createElement(View, rest, children),
  TouchableOpacity,
  ScrollView,
  FlatList,
  Pressable,
  Swipeable: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(View, {}, children),
  GestureDetector: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(View, {}, children),
  Gesture: {
    Tap: () => ({ onEnd: () => ({}) }),
    Pan: () => ({ onUpdate: () => ({ onEnd: () => ({}) }) }),
  },
  State: { ACTIVE: 4, END: 5 },
};

export const mockReanimated = (() => {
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
      createAnimatedComponent: (Comp: React.ComponentType<unknown>) => Comp,
    },
    View,
    Text,
    ScrollView,
    createAnimatedComponent: (Comp: React.ComponentType<unknown>) => Comp,
    useSharedValue: <T,>(initial: T) => ({ value: initial }),
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    withTiming: <T,>(value: T) => value,
    withSpring: <T,>(value: T) => value,
    withDelay: <T,>(_delay: number, value: T) => value,
    runOnJS: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    FadeIn: chainable,
    FadeOut: chainable,
    SlideInUp: chainable,
    SlideInDown: chainable,
    Easing: {
      linear: (t: number) => t,
      ease: (t: number) => t,
      inOut: () => (t: number) => t,
    },
  };
})();

export const mockSafeAreaContext = {
  __esModule: true,
  SafeAreaProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(View, { testID: 'safe-area-provider' }, children),
  SafeAreaView: ({
    children,
    ...rest
  }: {
    children?: React.ReactNode;
  }) => React.createElement(View, rest, children),
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  initialWindowMetrics: {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 24, bottom: 16, left: 0, right: 0 },
  },
};
