import { createArtRotation } from "@hackos/shared/art-rotation";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useColorScheme } from "@/components/useColorScheme";
import { BRAND_ARTWORK, type EmptyArtKind } from "@/lib/brand-artwork";
import { artFill } from "@/theme/art-fill";

const WIDTH = 172;
/** The set is drawn on 120x90 and its hats, awnings and sparks overhang it. */
const BOX = { x: -6, y: -20, width: 134, height: 112 };

const rotation = createArtRotation(
  () => null,
  () => {},
);

/** H55: null where the deployment has no mascot, and the caller shows its symbol instead. */
export function emptyArt(kind: EmptyArtKind | undefined): readonly string[] | null {
  return (kind && BRAND_ARTWORK?.emptyArt[kind]) || null;
}

/** H55: the mascot on a screen or list with nothing in it. Kinds with several drawings take turns. */
export function EmptyArt({
  kind,
  drawings,
  onWash = false,
}: {
  kind: EmptyArtKind;
  drawings: readonly string[];
  onWash?: boolean;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const [variant] = useState(() => rotation.acquire(kind, drawings.length));
  useEffect(() => () => rotation.release(kind), [kind]);
  const fill = artFill[onWash ? "wash" : scheme];
  const markup = drawings[variant % drawings.length]
    .replaceAll("var(--background)", fill.paper)
    .replaceAll("var(--muted)", fill.shade);
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`empty-art-${kind}`}
    >
      <SvgXml
        color={fill.ink}
        height={(WIDTH * BOX.height) / BOX.width}
        width={WIDTH}
        xml={`<svg viewBox="${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`}
      />
    </View>
  );
}
