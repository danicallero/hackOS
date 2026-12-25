import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { Image, type ImageProps } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { diaryInitials } from "@/lib/diary";
import { apiImageSource } from "@/lib/directory";
import { prefetchImageTint, useImageBleed } from "@/lib/image-tint";
import { mascotAvatar } from "@/lib/mascot-avatar";
import { colors } from "@/theme/colors";
import { motion } from "@/theme/tokens";

/** H55, #935: shared so a list row and the profile it opens change alike. */
export const IMAGE_FADE_MS = motion.duration.fast;

export interface ApiImage {
  loaded: boolean;
  props: Pick<ImageProps, "source" | "cachePolicy" | "onLoad" | "onError" | "transition"> | null;
}

export const loadingImageStyle = { position: "absolute", opacity: 0 } as const;

/**
 * #934: `persist` keeps the bytes on disk, only for the signed-in person's own photo; others stay in
 * memory so a hidden photo is gone after the next launch. All callers share one cache key.
 */
export function useApiImage(uri: string | null | undefined, persist = false): ApiImage {
  const [status, setStatus] = useState<{ uri: string; loaded: boolean } | null>(null);
  const reduceMotion = useReducedMotion();
  // Switching account goes through sign-in, which remounts every avatar, so
  // the session in the cache key is read once per photo.
  const source = useMemo(() => (uri ? apiImageSource(uri) : null), [uri]);
  const current = uri && status?.uri === uri ? status : null;
  if (!uri || !source || (current && !current.loaded)) return { loaded: false, props: null };
  return {
    loaded: current?.loaded ?? false,
    props: {
      source,
      cachePolicy: persist ? "memory-disk" : "memory",
      transition: reduceMotion ? 0 : IMAGE_FADE_MS,
      onLoad: () => setStatus({ uri, loaded: true }),
      onError: () => setStatus({ uri, loaded: false }),
    },
  };
}

/** H55 */
export function useFallbackFade(loaded: boolean) {
  const reduceMotion = useReducedMotion();
  return useAnimatedStyle(
    () => ({
      opacity: reduceMotion
        ? loaded
          ? 0
          : 1
        : withTiming(loaded ? 0 : 1, { duration: IMAGE_FADE_MS }),
    }),
    [loaded, reduceMotion],
  );
}

/** #934: person photos are round and cropped; sponsor logos keep their shape in a rounded tile. */
export function PersonAvatar({
  size,
  name,
  userId,
  uri,
  kind = "person",
  logoNegativeUrl,
  testID,
}: {
  size: number;
  userId?: string | number;
  name?: string | null;
  uri: string | null;
  kind?: "person" | "sponsor";
  logoNegativeUrl?: string | null;
  testID?: string;
}) {
  const dark = useColorScheme() === "dark";
  const negative = kind === "sponsor" && dark && !!logoNegativeUrl;
  const shown = negative ? logoNegativeUrl : uri;
  const photo = useApiImage(shown);
  const fallbackFade = useFallbackFade(photo.loaded);
  const bleed = useImageBleed(kind === "sponsor" ? shown : null);
  const imageSize = kind === "sponsor" && bleed ? size * 0.84 : size;
  useEffect(() => prefetchImageTint(shown), [shown]);
  const onPlate = kind === "sponsor" && !negative;
  const frame = {
    alignItems: "center" as const,
    backgroundColor: onPlate ? colors.accentText : colors.elevatedSurface,
    // A white logo tile vanishes on a white card or row; the hairline keeps its edge.
    ...(kind === "sponsor"
      ? { borderColor: colors.separator, borderWidth: StyleSheet.hairlineWidth }
      : null),
    borderCurve: "continuous" as const,
    borderRadius: kind === "person" ? size / 2 : size * 0.23,
    height: size,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
    width: size,
  };
  // One tree for every state, so the image is not remounted when it loads.
  return (
    <View testID={testID} style={frame}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: "center",
            justifyContent: "center",
            // Tinted like the account avatar, so it reads on grouped and plain grounds.
            backgroundColor: name ? colors.accentSurface : undefined,
          },
          fallbackFade,
        ]}
      >
        {kind === "person" && name ? (
          <Image
            testID={testID ? `${testID}-mascot` : undefined}
            source={mascotAvatar(userId, name)}
            accessible={false}
            contentFit="cover"
            style={{
              height: size,
              width: size,
              backgroundColor: mascotAvatarChoice(userId, name).background,
            }}
          />
        ) : name ? (
          <Text
            accessible={false}
            style={{ color: colors.onAccentSurface, fontSize: size * 0.36, fontWeight: "600" }}
          >
            {diaryInitials(name)}
          </Text>
        ) : (
          <SymbolView
            accessible={false}
            name={kind === "person" ? "person.fill" : "building.2"}
            size={size * 0.45}
            tintColor={onPlate ? colors.onLogoPlate : colors.secondaryLabel}
          />
        )}
      </Animated.View>
      {photo.props ? (
        <Image
          {...photo.props}
          testID={testID ? `${testID}-image` : undefined}
          accessible={false}
          contentFit={kind === "person" ? "cover" : "contain"}
          style={{ height: imageSize, width: imageSize }}
        />
      ) : null}
    </View>
  );
}
