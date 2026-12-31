import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { Image, type ImageProps } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { SymbolView } from "@/components/symbol";
import { apiImageSource } from "@/lib/directory";
import { prefetchImageTint } from "@/lib/image-tint";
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

/** #934: a person's photo over their mascot. Decorative: callers show the name beside it. */
export function PersonAvatar({
  size,
  name,
  userId,
  uri,
  persist = false,
  onPhotoWidth,
  testID,
}: {
  size: number;
  userId?: string | number;
  name?: string | null;
  uri: string | null | undefined;
  /** Cached on disk to survive offline launches. */
  persist?: boolean;
  /** The photo's width in its own pixels, once it loads. */
  onPhotoWidth?: (width: number) => void;
  testID?: string;
}) {
  // The photo route is private, so it is fetched with the session.
  const photo = useApiImage(uri, persist);
  const fallbackFade = useFallbackFade(photo.loaded);
  useEffect(() => prefetchImageTint(uri), [uri]);
  // One tree for every state, so the image is not remounted when it loads.
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        alignItems: "center",
        backgroundColor: colors.elevatedSurface,
        borderCurve: "continuous",
        borderRadius: size / 2,
        height: size,
        justifyContent: "center",
        overflow: "hidden",
        width: size,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: name ? colors.accentSurface : undefined,
          },
          fallbackFade,
        ]}
      >
        {name ? (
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
        ) : (
          <SymbolView
            accessible={false}
            name="person.fill"
            size={size * 0.45}
            tintColor={colors.secondaryLabel}
          />
        )}
      </Animated.View>
      {photo.props ? (
        <Image
          {...photo.props}
          onLoad={(event) => {
            photo.props?.onLoad?.(event);
            onPhotoWidth?.(event.source.width);
          }}
          testID={testID ? `${testID}-image` : undefined}
          accessible={false}
          contentFit="cover"
          style={{ height: size, width: size }}
        />
      ) : null}
    </View>
  );
}
