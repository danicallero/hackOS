import MaskedView from "@react-native-masked-view/masked-view";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { apiImageSource } from "@/lib/directory";
import { ambientVeil, heroTint, pageTint, type RGB } from "@/lib/hero-tint";
import { useImageTint } from "@/lib/image-tint";

/** The hero box: it starts above the content to cover the pull-down bounce. */
const HERO_TOP = -300;
const HERO_HEIGHT = 620;

const box = {
  height: HERO_HEIGHT,
  left: 0,
  position: "absolute",
  right: 0,
  top: HERO_TOP,
} as const;

/** Style blur needs Android 12 (RenderEffect); older devices keep the single-color wash. */
const canBlur = Platform.OS !== "android" || Number(Platform.Version) >= 31;

/**
 * A page header washed in an image's own colors (H44, H48): the image itself,
 * enlarged and softly blurred, under a veil
 * of the page color and fading into the page, so each side keeps its color.
 * It is the same request as the avatar or logo on the page, so the image is
 * downloaded once: iOS blurs the rendered backdrop, Android blurs the image with a style
 * filter, since Glide would fetch a transformed one again. Private photos stay
 * in memory only, like the avatar (#934). Without an image the hero is the
 * single-color wash (`fallback`, blue for people and projects).
 *
 * `overscroll` (the pull-down distance beyond the resting top, 0 or negative)
 * cancels the elastic bounce: the wash stays pinned to the top while a natural
 * scroll still carries it up with the content.
 */
export function ImageHero({
  uri,
  dark,
  fallback,
  testID,
  transition = 600,
  overscroll,
}: {
  uri: string | null | undefined;
  dark: boolean;
  fallback?: RGB;
  testID?: string;
  /** Fade-in ms; 0 when the photo is already on screen elsewhere. */
  transition?: number;
  /** Pull-down elastic offset (≤0): moves the wash back up to keep it pinned. */
  overscroll?: SharedValue<number>;
}) {
  const pinned = useAnimatedStyle(
    () => ({ transform: [{ translateY: overscroll?.value ?? 0 }] }),
    [overscroll],
  );
  if (!uri || !canBlur) {
    return (
      <Animated.View
        testID={testID}
        pointerEvents="none"
        style={[
          box,
          { experimental_backgroundImage: heroTint(null, dark, fallback).gradient },
          pinned,
        ]}
      />
    );
  }
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      style={[box, { overflow: "hidden" }, pinned]}
    >
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <View
            style={{
              experimental_backgroundImage:
                "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 60%, rgba(0,0,0,0) 100%)",
              flex: 1,
            }}
          />
        }
      >
        <Image
          accessible={false}
          cachePolicy="memory"
          contentFit="cover"
          source={apiImageSource(uri)}
          // A slow connection fades the colors in instead of popping them.
          transition={transition}
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [{ scale: 1.4 }],
              ...(Platform.OS === "android" ? { filter: [{ blur: 32 }] } : null),
            },
          ]}
          testID={testID ? `${testID}-image` : undefined}
        />
        {/* H44, H48: blur rendered points, so SVGs and different source resolutions stay consistent. */}
        {Platform.OS === "ios" ? (
          <BlurView
            intensity={100}
            tint={dark ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: ambientVeil(dark) }]} />
      </MaskedView>
    </Animated.View>
  );
}

/**
 * H44, H48: the rest of the page in the picture's color. A flat gradient: a blur this large
 * under the scrolling content cost frames and legibility.
 */
export function ImageBackdrop({
  uri,
  dark,
  fallback,
  strong = false,
}: {
  uri: string | null | undefined;
  dark: boolean;
  fallback?: RGB;
  strong?: boolean;
}) {
  const { color } = useImageTint(uri);
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { experimental_backgroundImage: pageTint(color, dark, fallback, strong) },
      ]}
    />
  );
}

/** Label color on an `ImageHero`: the page's own over an image, else the wash's pick. */
export function useImageHeroForeground(
  uri: string | null | undefined,
  dark: boolean,
  fallback?: RGB,
): string | undefined {
  return uri && canBlur ? undefined : heroTint(null, dark, fallback).foreground;
}
