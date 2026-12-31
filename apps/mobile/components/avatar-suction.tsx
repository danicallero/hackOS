import MaskedView from "@react-native-masked-view/masked-view";
import * as Device from "expo-device";
import { Image, type ImageProps } from "expo-image";
import { useMemo } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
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
 * the camera). Null where there is no black frame to hide in: a sheet, or a window on a Mac.
 */
export function useAvatarIsland({
  origin,
  centreX,
  safeTop,
}: {
  /** Where the page starts in the window. */
  origin: { x: number; y: number };
  centreX: number;
  safeTop: number;
}): ProfileRect | null {
  const { target, lateral } = useCameraTarget(safeTop);
  return useMemo(() => {
    if (isIPadAppOnMac()) return null;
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
  }, [target, lateral, origin, centreX]);
}

type SuctionPose = SharedValue<ProfileSuctionPose | null>;
type Circle = { centreX: number; centreY: number; radius: number };

export interface SuctionPicture {
  source: ImageProps["source"];
  /** The soft copy's blur, in the source's pixels. */
  blur: number;
}

/** The soft copy is blurred by 12 pt of the avatar at rest, whatever the size of its file. */
export function suctionBlur(sourceWidth: number, avatarWidth: number): number {
  return PROFILE_SUCTION_SOFT_BLUR * Math.max(1, sourceWidth / Math.max(1, avatarWidth));
}

/**
 * A blurred copy stored under the photo's cache key was served as the photo, on disk across
 * launches: it has a key of its own.
 */
export function softCopySource<T extends { cacheKey?: string; uri?: string }>(source: T): T {
  return { ...source, cacheKey: `${source.cacheKey ?? source.uri}:soft` };
}

/** The neck that joins the avatar to the island, in the page's coordinates. Goes under the avatar. */
export function SuctionNeck({
  pose,
  circle,
  visibility,
  island,
  picture,
}: {
  pose: SuctionPose;
  /** The avatar's circle now, when it is not the pose's own. */
  circle?: SharedValue<Circle | null>;
  visibility?: SharedValue<number>;
  island: ProfileRect;
  picture: SuctionPicture;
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
      style={[{ ...size, left: 0, position: "absolute", top: 0 }, shown]}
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
export function SuctionVeil({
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
