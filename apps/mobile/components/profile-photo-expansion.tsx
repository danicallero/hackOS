import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { type ReactElement, type ReactNode, useEffect, useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  type RefreshControlProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppRefreshControl } from "@/components/app-refresh-control";
import type { ProfileAvatarCollapseController } from "@/components/profile-avatar-collapse";
import { apiImageSource } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import {
  profilePhotoFrameAt,
  profilePhotoHeldOffset,
  profilePhotoPullScale,
  profilePhotoRubberBand,
  profilePhotoShape,
} from "@/lib/profile-photo-expansion";

/** Dark behind the status bar's light text, gone before the photo's middle. */
const TOP_SCRIM = "linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 100%)";
/** Stacking inside the scroll content: page, photo, floating controls. */
const PHOTO_LAYER = 20;
const PINNED_LAYER = 31;
/** Room for a floating control below the status bar, inside the scrim. */
const SCRIM_BELOW_INSET = 64;
/** iOS moves the content itself past its top; Android's scroll views stay put. */
const CONTENT_BOUNCES = Platform.OS === "ios";

/**
 * Everything in the scroll content that sits below the photo (H55). It moves down to make room for
 * it, by transform, so the page is never laid out again during the gesture.
 */
export function ProfilePhotoPage({
  controller,
  children,
  style,
}: {
  controller: ProfileAvatarCollapseController;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { carryDistance, expansion, open, pageShift, pull, reduceMotion, scrollOffset } =
    controller;
  const moved = useAnimatedStyle(() => {
    const held = reduceMotion
      ? scrollOffset.value
      : profilePhotoHeldOffset(scrollOffset.value, carryDistance, expansion.value);
    const shape = reduceMotion ? (open.value ? 1 : 0) : profilePhotoShape(expansion.value);
    return {
      transform: [
        {
          translateY:
            scrollOffset.value - held + (CONTENT_BOUNCES ? 0 : pull.value) + shape * pageShift,
        },
      ],
    };
  }, [carryDistance, pageShift, reduceMotion]);
  return (
    <Animated.View testID="profile-photo-page" style={[style, moved]}>
      {children}
    </Animated.View>
  );
}

/**
 * Controls of the scroll content that float over the photo (H28, H55): they scroll away with the
 * page but stay put while the photo stretches under them.
 */
export function ProfilePhotoPinned({
  controller,
  children,
}: {
  controller: ProfileAvatarCollapseController;
  children: ReactNode;
}) {
  const { expandable, pull } = controller;
  const pinned = useAnimatedStyle(
    () => ({ transform: [{ translateY: CONTENT_BOUNCES && expandable ? -pull.value : 0 }] }),
    [expandable],
  );
  return (
    <Animated.View
      testID="profile-photo-pinned"
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { zIndex: PINNED_LAYER }, pinned]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * The real photo, over its own circle and up to its whole size (H7, H55). It lives in the scroll
 * content, under the page's floating controls. Place it after the content it covers; `left` is
 * where that content container starts in the pane.
 */
export function ProfilePhotoExpansion({
  controller,
  image,
  persist = false,
  left = 0,
}: {
  controller: ProfileAvatarCollapseController;
  image: string | null | undefined;
  /** The signed-in person's own photo: kept on disk to show offline. */
  persist?: boolean;
  left?: number;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const {
    anchorFrame,
    carryDistance,
    expanded,
    expandedFrame,
    expansion,
    pull,
    reduceMotion,
    restingOffset,
    scrollOffset,
    setPhotoLoaded,
    setPhotoExpanded,
  } = controller;
  const [failed, setFailed] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new photo loads again.
  useEffect(() => {
    setFailed(null);
    return () => setPhotoLoaded(false);
  }, [image, setPhotoLoaded]);

  const anchor = anchorFrame ?? { left: 0, top: 0, width: 1, height: 1 };
  const frame = expandedFrame ?? { ...anchor, bleeds: false };
  // Takes the live values as arguments: Reanimated only re-runs a style for the shared values its own
  // worklet mentions, not for those read inside a function it calls.
  const layoutAt = (offset: number, photo: number, pulled: number, resting: number) => {
    "worklet";
    const held = reduceMotion ? offset : profilePhotoHeldOffset(offset, carryDistance, photo);
    const circle = {
      centerX: anchor.left + anchor.width / 2,
      centerY: anchor.top + anchor.height / 2 + pulled,
      size: anchor.width * (reduceMotion ? 1 : profilePhotoPullScale(pulled)),
    };
    const shape = reduceMotion ? 1 : profilePhotoShape(photo);
    const at = profilePhotoFrameAt(circle, frame, shape, pulled);
    // From the pane to the scroll content, which iOS has already moved by the pull.
    const content = resting + offset - held - (CONTENT_BOUNCES ? pulled : 0);
    return { ...at, left: at.left - left, top: at.top + content };
  };
  const clipStyle = useAnimatedStyle(() => {
    const at = layoutAt(scrollOffset.value, expansion.value, pull.value, restingOffset.value);
    const shape = profilePhotoShape(expansion.value);
    return {
      borderRadius: at.borderRadius,
      height: at.height,
      opacity: reduceMotion || shape === 0 ? shape : 1,
      transform: [{ translateX: at.left }, { translateY: at.top }],
      width: at.width,
    };
  }, [anchorFrame, expandedFrame, carryDistance, left, reduceMotion]);
  const imageStyle = useAnimatedStyle(() => {
    const at = layoutAt(scrollOffset.value, expansion.value, pull.value, restingOffset.value);
    return {
      transform: [
        { translateX: (at.width - frame.width) / 2 },
        { translateY: (at.height - frame.height) / 2 },
        { scale: at.imageScale },
      ],
    };
  }, [anchorFrame, expandedFrame, carryDistance, left, reduceMotion]);
  const scrimStyle = useAnimatedStyle(() => ({ opacity: profilePhotoShape(expansion.value) }));
  const source = useMemo(() => (image ? apiImageSource(image) : null), [image]);

  if (!source || failed === image) return null;
  return (
    <Animated.View
      testID="profile-photo-expansion"
      pointerEvents={expanded ? "auto" : "none"}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
      onAccessibilityEscape={() => setPhotoExpanded(false)}
      style={[
        { left: 0, overflow: "hidden", position: "absolute", top: 0, zIndex: PHOTO_LAYER },
        clipStyle,
      ]}
    >
      {expanded && frame.bleeds ? <StatusBar style="light" animated /> : null}
      <Animated.View
        style={[{ height: frame.height, position: "absolute", width: frame.width }, imageStyle]}
      >
        <Image
          testID="profile-photo-expansion-image"
          accessible={false}
          source={source}
          cachePolicy={persist ? "disk" : "memory"}
          contentFit="cover"
          onLoad={() => setPhotoLoaded(true)}
          onError={() => {
            setFailed(image ?? null);
            setPhotoLoaded(false);
          }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {frame.bleeds ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              experimental_backgroundImage: TOP_SCRIM,
              height: insets.top + SCRIM_BELOW_INSET,
              left: 0,
              position: "absolute",
              right: 0,
              top: 0,
            },
            scrimStyle,
          ]}
        />
      ) : null}
      <Pressable
        accessibilityLabel={t("profilePhotoShrink")}
        accessibilityRole="imagebutton"
        onPress={() => setPhotoExpanded(false)}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

/**
 * The pull on Android, whose scroll views report nothing past their top (H55). The pan runs beside
 * the native scroll and feeds the same elastic distance iOS gets from its bounce.
 */
export function ProfilePhotoPull({
  controller,
  children,
}: {
  controller: ProfileAvatarCollapseController;
  children: ReactElement;
}) {
  const { expandable, pull, scrollOffset, touching, trackExpansion } = controller;
  const start = useSharedValue<number | null>(null);
  if (Platform.OS !== "android") return children;
  // The scroll view needs its own handler for the pan to be declared simultaneous with it.
  const scroll = Gesture.Native();
  const pan = Gesture.Pan()
    .enabled(expandable)
    .activeOffsetY([-8, 8])
    .failOffsetX([-24, 24])
    .simultaneousWithExternalGesture(scroll)
    .onStart(() => {
      touching.value = true;
      start.value = null;
    })
    .onUpdate(({ translationY }) => {
      if (scrollOffset.value > 0) {
        start.value = null;
        pull.value = 0;
        return;
      }
      if (start.value === null) start.value = translationY;
      pull.value = profilePhotoRubberBand(translationY - start.value, PULL_DIMENSION);
      trackExpansion(scrollOffset.value);
    })
    .onFinalize(() => {
      touching.value = false;
      pull.value = withSpring(0, { duration: 400, dampingRatio: 1 });
    });
  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false} style={{ flex: 1 }}>
        <GestureDetector gesture={scroll}>{children}</GestureDetector>
      </View>
    </GestureDetector>
  );
}

/**
 * One pull, one meaning (H55): where a photo can open, the pull opens it and `onExpand` refreshes,
 * so the refresh control stands down. It is replaced, never removed: React Native renders a scroll
 * view with and without one as different trees, and switching remounts the whole page, whose photo
 * then loads again and switches back.
 */
export function profileRefreshControl(
  controller: ProfileAvatarCollapseController,
  props: RefreshControlProps,
) {
  if (Platform.OS === "android")
    return <AppRefreshControl {...props} enabled={!controller.expandable} />;
  return controller.expandable ? <NoRefreshControl /> : <AppRefreshControl {...props} />;
}

function NoRefreshControl() {
  return null;
}

/** The travel the elastic pull approaches, close to a phone's height as in UIKit. */
const PULL_DIMENSION = 800;
