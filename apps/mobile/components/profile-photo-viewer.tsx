import { Image, type ImageSource } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FloatingGlassButton } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import type { ProfileRect } from "@/lib/profile-page";
import {
  PROFILE_PHOTO_OPEN_SPRING,
  PROFILE_PHOTO_RELEASE_SPRING,
} from "@/lib/profile-photo-expansion";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors } from "@/theme/colors";
import { zIndex } from "@/theme/tokens";

/** A drag this far (a share of the screen's height) or a fling this fast closes the viewer. */
const DISMISS_SHARE = 0.12;
const DISMISS_VELOCITY = 1000;
/** The black fades out over this share of the screen's height of drag. */
const FADE_SHARE = 0.4;
const ZOOM_MAX = 6;
const DOUBLE_TAP_ZOOM = 2.5;
/** A closing photo this close to the header's is there: the page takes over without its tail. */
const LANDED = 0.01;
const CONTROL_INSET = 16;

/**
 * The profile photo on black (H7, H55): it flies out of the open photo in the header, pinches
 * and pans to zoom, and a drag up or down carries it with the finger while the black fades over
 * the page; let go past the threshold and it lands back on the header's open photo, otherwise it
 * settles.
 */
export function ProfilePhotoViewer({
  from,
  to,
  covering,
  source,
  cachePolicy,
  name,
  editControl,
  onClose,
}: {
  /** The photo's frame in the header as the viewer opens. */
  from: ProfileRect;
  /** The header's open photo at rest, where the viewer lands as it closes. */
  to: ProfileRect;
  /** Set while the viewer's own picture covers the header's photo. */
  covering: SharedValue<boolean>;
  source: ImageSource | number;
  /** The header's cache, so the picture is the one already decoded there. */
  cachePolicy: "memory-disk" | "memory";
  name: string;
  /** A control in the bar's trailing corner (the photo's edit menu). */
  editControl?: ReactNode;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const target = { left: 0, top: (height - width) / 2, width, height: width };
  const progress = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const zoom = useSharedValue(1);
  const zoomStart = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const panStart = useSharedValue({ x: 0, y: 0 });
  const closing = useSharedValue(false);
  const [displayed, setDisplayed] = useState(false);
  // Liquid glass does not render under a parent's opacity: the bar's keys mount and unmount.
  const [chrome, setChrome] = useState(false);

  useEffect(() => {
    // Opens only once its own picture is drawn: until then the header's photo stays in place.
    if (!displayed) return;
    covering.value = true;
    progress.value = withSpring(1, PROFILE_PHOTO_OPEN_SPRING);
    return () => {
      covering.value = false;
    };
  }, [covering, displayed, progress]);

  useAnimatedReaction(
    () => !closing.value && progress.value > 0.5 && Math.abs(dragY.value) <= 4,
    (next, previous) => {
      if (next !== previous) runOnJS(setChrome)(next);
    },
  );
  useAnimatedReaction(
    () => closing.value && progress.value < LANDED,
    (landed, previous) => {
      if (!landed || previous) return;
      covering.value = false;
      runOnJS(onClose)();
    },
  );

  const close = () => {
    "worklet";
    if (closing.value) return;
    closing.value = true;
    zoom.value = withTiming(1, { duration: 200 });
    panX.value = withTiming(0, { duration: 200 });
    panY.value = withTiming(0, { duration: 200 });
    progress.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
  };

  const drag = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      panStart.value = { x: panX.value, y: panY.value };
    })
    .onUpdate((event) => {
      if (closing.value) return;
      if (zoom.value > 1.01) {
        panX.value = panStart.value.x + event.translationX;
        panY.value = panStart.value.y + event.translationY;
        return;
      }
      dragX.value = event.translationX * 0.3;
      dragY.value = event.translationY;
    })
    .onEnd((event) => {
      if (closing.value || zoom.value > 1.01) return;
      const far = Math.abs(event.translationY) > height * DISMISS_SHARE;
      const fast = Math.abs(event.velocityY) > DISMISS_VELOCITY;
      if (far || fast) close();
      else {
        dragX.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
        dragY.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
      }
    });
  const pinch = Gesture.Pinch()
    .onStart(() => {
      zoomStart.value = zoom.value;
    })
    .onUpdate((event) => {
      zoom.value = Math.max(0.8, Math.min(ZOOM_MAX, zoomStart.value * event.scale));
    })
    .onEnd(() => {
      if (zoom.value < 1) {
        zoom.value = withSpring(1, PROFILE_PHOTO_RELEASE_SPRING);
        panX.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
        panY.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
      }
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const zoomed = zoom.value > 1.01;
      zoom.value = withSpring(zoomed ? 1 : DOUBLE_TAP_ZOOM, PROFILE_PHOTO_RELEASE_SPRING);
      panX.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
      panY.value = withSpring(0, PROFILE_PHOTO_RELEASE_SPRING);
    });
  const gestures = Gesture.Simultaneous(drag, pinch, doubleTap);

  const backdrop = useAnimatedStyle(() => ({
    opacity: progress.value * (1 - Math.min(1, Math.abs(dragY.value) / (height * FADE_SHARE))),
  }));
  const frame = useAnimatedStyle(() => {
    const p = progress.value;
    // It opens from the header's photo and lands on its open frame at rest.
    const start = closing.value ? to : from;
    return {
      height: start.height + (target.height - start.height) * p,
      transform: [
        { translateX: start.left + (target.left + dragX.value - start.left) * p },
        { translateY: start.top + (target.top + dragY.value - start.top) * p },
        { translateX: panX.value },
        { translateY: panY.value },
        { scale: zoom.value },
      ],
      width: start.width + (target.width - start.width) * p,
    };
  });

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="light" hidden={Platform.OS === "android"} animated />
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.cutout }, backdrop]}
        />
        <GestureDetector gesture={gestures}>
          <Animated.View testID="profile-photo-viewer" style={StyleSheet.absoluteFill}>
            <Animated.View
              style={[
                {
                  left: 0,
                  opacity: displayed ? 1 : 0,
                  overflow: "hidden",
                  position: "absolute",
                  top: 0,
                },
                frame,
              ]}
            >
              <Image
                source={source}
                cachePolicy={cachePolicy}
                allowDownscaling={false}
                accessibilityLabel={name}
                contentFit="cover"
                transition={0}
                onDisplay={() => setDisplayed(true)}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </Animated.View>
        </GestureDetector>
        {chrome ? (
          <>
            <FloatingGlassButton
              top={insets.top + 8}
              side="left"
              icon="xmark"
              colorScheme="dark"
              tintColor={colors.onStage}
              accessibilityLabel={t("close")}
              onPress={() => close()}
            />
            {editControl ? (
              <View
                style={{
                  position: "absolute",
                  right: CONTROL_INSET + side.right,
                  top: insets.top + 8,
                  zIndex: zIndex.viewerControl,
                }}
              >
                {editControl}
              </View>
            ) : null}
          </>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}
