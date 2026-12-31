import MaskedView from "@react-native-masked-view/masked-view";
import * as Device from "expo-device";
import { Image, type ImageProps } from "expo-image";
import { type ReactNode, useMemo, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View, type ViewProps } from "react-native";
import { GestureDetector, type GestureType } from "react-native-gesture-handler";
import Animated, {
  type AnimatedProps,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { apiImageSource } from "@/lib/directory";
import { mascotAvatar } from "@/lib/mascot-avatar";
import {
  PROFILE_SUCTION_SOFT_BLUR,
  PROFILE_SUCTION_SOFT_DIM,
  type ProfileCameraCutoutFrame,
  profileSuctionBlackPath,
  resolveProfileCameraTarget,
} from "@/lib/profile-avatar-collapse";
import type { ProfileRect, ProfileSuctionPose } from "@/lib/profile-page";
import CameraCapabilities from "@/modules/camera-capabilities";
import type { DivisionRegion } from "@/modules/fold-region";
import { isIPadAppOnMac } from "@/theme/apple-platform";
import { colors } from "@/theme/colors";
import { useOcclusionRegion } from "@/theme/fold-region";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const SHADE_REACH = 1000;
const SHADE_FALLOFF = 36;
const SHADE = `linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) ${(
  (SHADE_REACH / (SHADE_REACH + SHADE_FALLOFF)) * 100
).toFixed(2)}%, rgba(0,0,0,0) 100%)`;

/** Where the avatar drains without a camera above it: a notch-sized gap just past the top edge. */
const TOP_EDGE_SLIT = { width: 150, height: 30 };

function islandFrameForRegion(region: DivisionRegion | null): ProfileCameraCutoutFrame | null {
  // H7: a top-connected occlusion is a notch, not a floating island.
  if (!region || region.y <= 0 || region.width < 24 || region.height < 24) return null;
  const inset = 4;
  return {
    left: region.x + inset,
    top: region.y + inset,
    width: region.width - 2 * inset,
    height: region.height - 2 * inset,
  };
}

/** #935 */
function useCameraTarget(safeTop: number) {
  const { width, height } = useWindowDimensions();
  const region = useOcclusionRegion();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the window's size moves the cutout.
  const cutouts = useMemo(() => {
    if (Platform.OS !== "android") return null;
    try {
      return CameraCapabilities?.getDisplayCutoutRects?.() ?? null;
    } catch {
      return null;
    }
  }, [width, height]);
  const island = useMemo(() => islandFrameForRegion(region), [region]);
  const lateral = island !== null && Math.abs(island.left + island.width / 2 - width / 2) > 40;
  const target = useMemo(
    () =>
      resolveProfileCameraTarget({
        cameraCutoutFrame: island,
        displayCutoutRects: cutouts,
        height,
        deviceName: Device.deviceName,
        modelId: Device.modelId,
        platform: Platform.OS,
        safeAreaTop: safeTop,
        screenWidth: width,
      }),
    [island, cutouts, height, safeTop, width],
  );
  return { target, lateral };
}

/**
 * H7, H22, H55, #935: what the photo of a page drains into, in the page's coordinates: the camera
 * above it, or the display's top edge when there is none there (an iPad, a foldable, a pane beside
 * the camera). Null where there is no black frame to hide in (a sheet, a window on a Mac) and with
 * Reduce Motion.
 */
export function useAvatarIsland({
  origin,
  centreX,
  safeTop,
  inSheet = false,
}: {
  /** Where the page starts in the window. */
  origin: { x: number; y: number };
  centreX: number;
  safeTop: number;
  /** A sheet's own window hides that it starts under the display's edge, so its page tells. */
  inSheet?: boolean;
}): ProfileRect | null {
  const reduceMotion = useReducedMotion();
  const { target, lateral } = useCameraTarget(safeTop);
  return useMemo(() => {
    if (reduceMotion || inSheet || isIPadAppOnMac()) return null;
    const left = target.left - origin.x;
    const above = Math.abs(left + target.width / 2 - centreX) <= 40;
    if (target.hasCutout && !lateral && above)
      return { left, top: target.top - origin.y, width: target.width, height: target.height };
    // A sheet ends before the frame: what goes past its edge would be black over the page behind.
    if (origin.y > 0) return null;
    return {
      left: centreX - TOP_EDGE_SLIT.width / 2,
      top: -TOP_EDGE_SLIT.height,
      ...TOP_EDGE_SLIT,
    };
  }, [target, lateral, origin, centreX, inSheet, reduceMotion]);
}

type SuctionPose = SharedValue<ProfileSuctionPose | null>;
type Circle = { centreX: number; centreY: number; radius: number };

interface SuctionPicture {
  source: ImageProps["source"];
  /** The soft copy's blur, in the source's pixels. */
  blur: number;
}

/** The soft copy is blurred by 12 pt of the avatar at rest, whatever the size of its file. */
function suctionBlur(sourceWidth: number, avatarWidth: number): number {
  return PROFILE_SUCTION_SOFT_BLUR * Math.max(1, sourceWidth / Math.max(1, avatarWidth));
}

/**
 * A blurred copy stored under the photo's cache key was served as the photo, on disk across
 * launches: it has a key of its own.
 */
function softCopySource<T extends { cacheKey?: string; uri?: string }>(source: T): T {
  return { ...source, cacheKey: `${source.cacheKey ?? source.uri}:soft` };
}

/** The neck that joins the avatar to the island, in the page's coordinates. Goes under the avatar. */
function SuctionNeck({
  pose,
  circle,
  visibility,
  island,
  picture,
  space,
}: {
  pose: SuctionPose;
  /** The avatar's circle now, when it is not the pose's own. */
  circle?: SharedValue<Circle | null>;
  visibility?: SharedValue<number>;
  island: ProfileRect;
  picture: SuctionPicture;
  space?: AnimatedProps<ViewProps>["style"];
}) {
  const window = useWindowDimensions();
  const size = { height: window.height, width: window.width };
  const path = useAnimatedProps(() => {
    const p = pose.value;
    if (!p) return { d: "" };
    const c = circle?.value ?? p;
    return {
      d: profileSuctionBlackPath(island, c.centreX, c.centreY, Math.max(0.01, c.radius), p.suction),
    };
  });
  const shown = useAnimatedStyle(() => ({
    opacity: (pose.value?.alpha ?? 0) * (visibility?.value ?? 1),
  }));
  // The neck is the blurred photo drawn on up to the island, black only where it meets it (H55).
  const photo = useAnimatedStyle(() => {
    const p = pose.value;
    if (!p) return { height: 0, width: 0 };
    const width = Math.max(p.radius * 2, island.width);
    return {
      height: Math.max(0, p.centreY + p.radius - island.top),
      transform: [{ translateX: p.centreX - width / 2 }, { translateY: island.top }],
      width,
    };
  });
  const darkening = useAnimatedStyle(() => ({
    opacity: Math.max(
      PROFILE_SUCTION_SOFT_DIM,
      (pose.value?.darkening ?? 0) * (visibility?.value ?? 1),
    ),
  }));
  const shape = (
    <Svg testID="profile-avatar-suction" {...size} viewBox={`0 0 ${window.width} ${window.height}`}>
      <AnimatedPath animatedProps={path} fill={colors.cutout} />
    </Svg>
  );
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ ...size, left: 0, position: "absolute", top: 0 }, space, shown]}
    >
      {Platform.OS === "android" ? (
        // Android's mask view does not redraw an animated mask: the neck is the shape itself.
        shape
      ) : (
        <MaskedView style={StyleSheet.absoluteFill} maskElement={shape}>
          <Animated.View
            style={[{ left: 0, overflow: "hidden", position: "absolute", top: 0 }, photo]}
          >
            <Image
              accessible={false}
              source={picture.source}
              cachePolicy="none"
              blurRadius={picture.blur}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
            />
            <Animated.View
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.cutout }, darkening]}
            />
          </Animated.View>
          <View
            style={{
              experimental_backgroundImage: SHADE,
              height: SHADE_REACH + SHADE_FALLOFF,
              left: 0,
              position: "absolute",
              right: 0,
              top: island.top + island.height - SHADE_REACH,
            }}
          />
        </MaskedView>
      )}
    </Animated.View>
  );
}

/** What darkens and blurs the photo on its way in. Goes over it, inside its clipped circle. */
function SuctionVeil({
  pose,
  visibility,
  island,
  top,
  scale,
  picture,
}: {
  pose: SuctionPose;
  visibility?: SharedValue<number>;
  island: ProfileRect;
  /** The photo's top edge now, in the page's coordinates. */
  top: SharedValue<number>;
  /** How much the photo is scaled, where it shrinks by a transform. */
  scale?: SharedValue<number>;
  picture: SuctionPicture;
}) {
  // The open photo is never darkened or blurred: the suck-in reaches it only once it is nearly the circle.
  const softCopy = useAnimatedStyle(() => ({
    opacity: (pose.value?.softCopy ?? 0) * (visibility?.value ?? 1),
  }));
  const darkening = useAnimatedStyle(() => ({
    opacity: (pose.value?.darkening ?? 0) * (visibility?.value ?? 1),
  }));
  const shade = useAnimatedStyle(() => ({
    opacity: (pose.value?.islandShade ?? 0) * (visibility?.value ?? 1),
    transform: [
      {
        translateY:
          (island.top + island.height - top.value) / Math.max(0.01, scale?.value ?? 1) -
          SHADE_REACH,
      },
    ],
  }));
  return (
    <>
      {/* Android leaves a blurred image drawn once its parent fades out: there the darkening alone carries the suck-in. */}
      {Platform.OS === "android" ? null : (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, softCopy]}>
          <Image
            accessible={false}
            source={picture.source}
            cachePolicy="none"
            blurRadius={picture.blur}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: `rgba(0,0,0,${PROFILE_SUCTION_SOFT_DIM})` },
            ]}
          />
        </Animated.View>
      )}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.cutout }, darkening]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            experimental_backgroundImage: SHADE,
            height: SHADE_REACH + SHADE_FALLOFF,
            left: 0,
            position: "absolute",
            right: 0,
            top: 0,
          },
          shade,
        ]}
      />
    </>
  );
}

/**
 * H7, H22, H55, #935: the round photo of every page that has one, and all it is drawn with on its way
 * into `useAvatarIsland`. The page only says where the photo is (`pose`, `frame`).
 */
export function SuctionAvatar({
  uri,
  userId,
  name,
  size,
  island,
  pose,
  circle,
  visibility,
  top,
  scale,
  space,
  frame,
  gesture,
  renderPhoto,
  children,
  ...photoProps
}: {
  uri: string | null | undefined;
  userId?: string | number;
  name: string;
  /** The avatar's width at rest. */
  size: number;
  /** Null draws the photo alone. */
  island: ProfileRect | null;
  pose: SuctionPose;
  circle?: SharedValue<Circle | null>;
  visibility?: SharedValue<number>;
  top: SharedValue<number>;
  scale?: SharedValue<number>;
  /** Places the page's coordinates, where the photo is not already drawn in them. */
  space?: AnimatedProps<ViewProps>["style"];
  /** The photo's own box now. */
  frame: AnimatedProps<ViewProps>["style"];
  gesture?: GestureType;
  renderPhoto: (onPhotoWidth: (width: number) => void) => ReactNode;
  /** Over the photo, inside its box. */
  children?: ReactNode;
} & Pick<
  AnimatedProps<ViewProps>,
  "testID" | "accessible" | "accessibilityRole" | "accessibilityLabel" | "onAccessibilityEscape"
>) {
  const [loaded, setLoaded] = useState<{ uri: string; width: number } | null>(null);
  // Until the photo loads, and if it never does, what shows is the mascot.
  const width = uri && loaded?.uri === uri ? loaded.width : null;
  const picture = useMemo(
    () => ({
      source:
        uri && width !== null ? softCopySource(apiImageSource(uri)) : mascotAvatar(userId, name),
      blur: suctionBlur(width ?? 0, size),
    }),
    [uri, width, userId, name, size],
  );
  const photo = (
    <Animated.View {...photoProps} style={[{ overflow: "hidden" }, frame]}>
      {renderPhoto((next) => {
        if (uri) setLoaded({ uri, width: next });
      })}
      {island ? (
        <SuctionVeil
          pose={pose}
          visibility={visibility}
          island={island}
          top={top}
          scale={scale}
          picture={picture}
        />
      ) : null}
      {children}
    </Animated.View>
  );
  return (
    <>
      {island ? (
        <SuctionNeck
          pose={pose}
          circle={circle}
          visibility={visibility}
          island={island}
          picture={picture}
          space={space}
        />
      ) : null}
      {gesture ? <GestureDetector gesture={gesture}>{photo}</GestureDetector> : photo}
    </>
  );
}
