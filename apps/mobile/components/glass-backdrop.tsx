import { BlurTargetView, BlurView } from "expo-blur";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedProps } from "react-native-reanimated";
import { useColorScheme } from "@/components/useColorScheme";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors } from "@/theme/colors";

/** RenderEffect, which blurs on the GPU, starts here; older versions would blur on the CPU. */
const ANDROID_LIVE_BLUR_API = 31;
/** expo-blur ties its tint to its strength: undivided, a low one blurs enough and barely tints. */
export const BLUR_INTENSITY = 16;

type BlurTarget = RefObject<View | null>;
type Attach = (view: View | null) => void;

const GlassBackdropContext = createContext<BlurTarget | null>(null);
const AttachContext = createContext<Attach | null>(null);
const WindowBackdropContext = createContext<BlurTarget | null>(null);

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

function hasAndroidLiveBlur(): boolean {
  return Platform.OS === "android" && Number(Platform.Version) >= ANDROID_LIVE_BLUR_API;
}

function useAttached(attach: Attach | null) {
  const view = useRef<View>(null);
  useLayoutEffect(() => {
    if (!attach) return;
    attach(view.current);
    return () => attach(null);
  }, [attach]);
  return view;
}

/** expo-blur looks its target up only when the prop changes, so glass gets it once it is mounted. */
function useBlurTarget() {
  const [view, attach] = useState<View | null>(null);
  const target = useMemo<BlurTarget | null>(() => (view ? { current: view } : null), [view]);
  return { attach, target };
}

/**
 * H55: Android glass blurs one named view, so this joins `GlassBackdropContent` and the glass over
 * it. Around a page that brings its own, the outer one wins and takes in the route's buttons.
 */
export function GlassBackdrop({ children }: { children: ReactNode }) {
  const outer = useContext(AttachContext);
  const { attach, target } = useBlurTarget();
  if (outer || !hasAndroidLiveBlur()) return children;
  return (
    <AttachContext.Provider value={attach}>
      <GlassBackdropContext.Provider value={target}>{children}</GlassBackdropContext.Provider>
    </AttachContext.Provider>
  );
}

export function GlassBackdropContent({ children }: { children: ReactNode }) {
  const attach = useContext(AttachContext);
  useColorScheme();
  const view = useAttached(attach);
  const side = useSideInsets();
  if (!attach) return children;
  return (
    // The target clips, and a page's wash runs under the side insets, so it takes them too.
    <BlurTargetView
      ref={view}
      style={{ flex: 1, marginLeft: -side.left, marginRight: -side.right }}
      testID="glass-backdrop-content"
    >
      {/* expo-blur fills what a page leaves see-through with the scheme the app started in. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
      <View style={{ flex: 1, marginLeft: side.left, marginRight: side.right }}>
        {/* Glass inside the blurred view would draw itself without end. */}
        <DetachedBackdrop>{children}</DetachedBackdrop>
      </View>
    </BlurTargetView>
  );
}

/**
 * A `Modal` is a window of its own, but React's context reaches into it: content that took the
 * page's backdrop from below would become what that page blurs while blurring the page itself, a
 * loop that crashes the renderer.
 */
export function DetachedBackdrop({ children }: { children: ReactNode }) {
  return (
    <AttachContext.Provider value={null}>
      <GlassBackdropContext.Provider value={null}>{children}</GlassBackdropContext.Provider>
    </AttachContext.Provider>
  );
}

/** What a menu or a sheet blurs: it opens in a window of its own, over everything below. */
export function WindowBackdrop({ children }: { children: ReactNode }) {
  const { attach, target } = useBlurTarget();
  const view = useAttached(attach);
  if (!hasAndroidLiveBlur()) return children;
  return (
    <WindowBackdropContext.Provider value={target}>
      <BlurTargetView ref={view} style={{ flex: 1 }}>
        {children}
      </BlurTargetView>
    </WindowBackdropContext.Provider>
  );
}

/** Null where there is nothing to blur, and the surface stays opaque. */
export function useGlassBackdrop(): BlurTarget | null {
  return useContext(GlassBackdropContext);
}

export function useWindowBackdrop(): BlurTarget | null {
  return useContext(WindowBackdropContext);
}

export function LiveBlur({
  target,
  dark,
  progress,
}: {
  target: BlurTarget;
  dark: boolean;
  progress?: SharedValue<number>;
}) {
  const animated = useAnimatedProps(() => ({
    intensity: BLUR_INTENSITY * (progress ? progress.value : 1),
  }));
  return (
    <AnimatedBlurView
      animatedProps={progress ? animated : undefined}
      blurMethod="dimezisBlurViewSdk31Plus"
      blurReductionFactor={1}
      blurTarget={target}
      intensity={progress ? 0 : BLUR_INTENSITY}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      tint={dark ? "dark" : "light"}
    />
  );
}

export function GlassBackdropFill({
  target,
  dark,
  thick = false,
  onWash = false,
}: {
  target: BlurTarget;
  dark: boolean;
  /** For a panel of text, which needs a calmer ground than a button. */
  thick?: boolean;
  /** Over a painted page, whose colour the veil lets through. */
  onWash?: boolean;
}) {
  const veil = onWash
    ? colors.onBackdropCard
    : dark
      ? thick
        ? colors.glassDarkThickVeil
        : colors.glassDarkVeil
      : thick
        ? colors.glassLightThickVeil
        : colors.glassLightVeil;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="glass-backdrop-fill">
      <LiveBlur target={target} dark={dark} />
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: veil,
            experimental_backgroundImage: dark ? colors.glassDarkSheen : colors.glassLightSheen,
          },
        ]}
      />
    </View>
  );
}
