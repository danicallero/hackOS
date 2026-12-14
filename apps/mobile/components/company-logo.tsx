import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Desaturate } from "@/components/company-album";
import { useApiImage, useFallbackFade } from "@/components/person-avatar";
import { SymbolView } from "@/components/symbol";
import { useImageBleed } from "@/lib/image-tint";
import { colors, radius } from "@/theme";

const LOGO = 96;

/** The company's logo on its own tile (also the stand-scan celebration's centrepiece). */
export function Logo({
  profile,
  dark,
  muted,
  size = LOGO,
  flat = false,
}: {
  profile: { logoUrl: string | null; logoNegativeUrl?: string | null };
  dark: boolean;
  muted: boolean;
  size?: number;
  /** A list thumbnail: no shadow (a clipping parent would cut it) and the small-tile radius and margin. */
  flat?: boolean;
}) {
  // The negative artwork is drawn for dark grounds.
  const shown = dark && profile.logoNegativeUrl ? profile.logoNegativeUrl : profile.logoUrl;
  const photo = useApiImage(shown);
  const fallbackFade = useFallbackFade(photo.loaded);
  // Artwork without its own margin is drawn smaller so it never touches the tile (H44).
  const inset = useImageBleed(shown) ? 0.84 : 1;
  // A small tile keeps a thin margin so the logo is not shrunk to a speck.
  const large = size >= 64 && !flat;
  const margin = large ? 28 : Math.round(size * 0.16);
  const ground = dark && profile.logoNegativeUrl ? colors.elevatedSurface : colors.accentText;
  return (
    <View
      style={{
        backgroundColor: ground,
        borderCurve: "continuous",
        borderRadius: large ? radius.sheet : radius.control,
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
        {/* Under the logo, fading out as the logo dissolves in (H44). */}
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
            tintColor={colors.tertiaryLabel}
            accessible={false}
          />
        </Animated.View>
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
