import MaskedView from "@react-native-masked-view/masked-view";
import { Children, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { space } from "@/theme";

const GAP = space.hair;

/** How much of a tile the next one takes: its contents keep this margin, or they are cut. */
export const coveredBy = (overlap: number) => overlap + GAP;

/** The whole tile less the next one, which is grown by the gap. */
function cutPath(size: number, corner: number, overlap: number) {
  const radius = corner + GAP;
  const side = size + 2 * (GAP - radius);
  const arc = (x: number, y: number) => `a${radius} ${radius} 0 0 1 ${x} ${y}`;
  return [
    `M0 0H${size}V${size}H0Z`,
    `M${size - overlap - GAP + radius} ${-GAP}h${side}${arc(radius, radius)}`,
    `v${side}${arc(-radius, radius)}h${-side}${arc(-radius, -radius)}v${-side}${arc(radius, -radius)}Z`,
  ].join("");
}

/** Tiles over one another, parted by a cut rather than a ring: any wash shows through it (H55). */
export function OverlapStack({
  size,
  corner,
  overlap,
  children,
}: {
  size: number;
  corner: number;
  overlap: number;
  children: ReactNode;
}) {
  const tiles = Children.toArray(children);
  return (
    <View style={{ flexDirection: "row" }}>
      {tiles.map((tile, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the tiles inside
          key={index}
          style={{ height: size, marginLeft: index ? -overlap : 0, width: size }}
        >
          {index < tiles.length - 1 ? (
            <MaskedView
              style={{ flex: 1 }}
              maskElement={
                <Svg width={size} height={size}>
                  <Path d={cutPath(size, corner, overlap)} fill="black" fillRule="evenodd" />
                </Svg>
              }
            >
              {tile}
            </MaskedView>
          ) : (
            tile
          )}
        </View>
      ))}
    </View>
  );
}
