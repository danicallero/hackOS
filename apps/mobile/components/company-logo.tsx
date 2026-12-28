import { Image } from "expo-image";
import { type ReactNode, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useApiImage, useFallbackFade } from "@/components/person-avatar";
import { SymbolView } from "@/components/symbol";
import { prefetchImageTint, useImageBleed } from "@/lib/image-tint";
import { colors, radius } from "@/theme";

const LOGO = 96;

/** Every tile large enough for the album or a page has the same corners. */
export const logoCorner = (size: number) =>
  size >= 64 ? radius.sheet : Math.min(radius.control, Math.round(size * 0.27));

/** Every company, everywhere (H44, H55). */
export function Logo({
  profile,
  muted = false,
  size = LOGO,
  flat = false,
  clear = 0,
  art,
}: {
  profile: { logoUrl: string | null; logoNegativeUrl?: string | null };
  muted?: boolean;
  size?: number;
  /** No shadow: a clipping parent would cut it. */
  flat?: boolean;
  /** The least margin on each side, for a tile whose edge another one covers. */
  clear?: number;
  /** Drawn in place of a logo to load, for a company that is only an example. */
  art?: ReactNode;
}) {
  const shown = profile.logoUrl;
  const photo = useApiImage(shown);
  const fallbackFade = useFallbackFade(photo.loaded);
  useEffect(() => prefetchImageTint(shown), [shown]);
  // Artwork without its own margin is drawn smaller so it never touches the tile (H44).
  const inset = useImageBleed(shown) ? 0.84 : 1;
  // A small tile keeps a thin margin so the logo is not shrunk to a speck.
  const large = size >= 64 && !flat;
  const margin = Math.max(large ? 28 : Math.round(size * 0.16), clear * 2);
  const ground = colors.accentText;
  const standIn = colors.onLogoPlate;
  return (
    <View
      style={{
        backgroundColor: ground,
        // A white tile vanishes on a white card or row; the hairline keeps its edge.
        ...(large
          ? null
          : { borderColor: colors.separator, borderWidth: StyleSheet.hairlineWidth }),
        borderCurve: "continuous",
        borderRadius: logoCorner(size),
        boxShadow: large ? "0 10px 28px rgba(0, 0, 0, 0.25)" : undefined,
        height: size,
        overflow: "hidden",
        width: size,
      }}
    >
      {/* Its own blend group with the card's ground, so Desaturate drains the logo, not the page. */}
      <View
        style={{
          alignItems: "center",
          backgroundColor: ground,
          flex: 1,
          isolation: "isolate",
          justifyContent: "center",
        }}
      >
        {art ? (
          <View style={{ opacity: muted ? 0.5 : 1 }}>{art}</View>
        ) : (
          // Under the logo, fading out as the logo dissolves in (H44).
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { alignItems: "center", justifyContent: "center" },
              fallbackFade,
            ]}
          >
            <SymbolView
              name="building.2"
              size={Math.round(size * 0.54)}
              tintColor={standIn}
              accessible={false}
            />
          </Animated.View>
        )}
        {photo.props ? (
          <Image
            {...photo.props}
            accessible={false}
            contentFit="contain"
            style={{
              height: (size - margin) * inset,
              opacity: muted ? 0.5 : 1,
              width: (size - margin) * inset,
            }}
          />
        ) : null}
        {muted ? <Desaturate /> : null}
      </View>
    </View>
  );
}

/**
 * Drains the color from whatever sits under it (the parent must `isolation: "isolate"`).
 * React Native's `filter` has no grayscale on iOS, and expo-image has no such prop.
 */
export function Desaturate() {
  return (
    <View
      pointerEvents="none"
      style={{
        backgroundColor: "gray",
        bottom: 0,
        left: 0,
        mixBlendMode: "saturation",
        position: "absolute",
        right: 0,
        top: 0,
      }}
    />
  );
}
