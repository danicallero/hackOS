import MaskedView from "@react-native-masked-view/masked-view";
import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors, type FillToken, radius, space } from "@/theme";

const BADGE = 20;
/** How far the badge hangs out of the picture, at its lower trailing corner. */
const HANG = space.xxs;
const GAP = space.hair;

function cutPath(size: number) {
  const centre = size + HANG - BADGE / 2;
  const hole = BADGE / 2 + GAP;
  return [
    `M0 0H${size}V${size}H0Z`,
    `M${centre - hole} ${centre}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0 ${-hole * 2} 0Z`,
  ].join("");
}

/** A picture and what kind of thing it announces, parted by a cut like `OverlapStack` (H50, H55). */
export function KindBadged({
  size,
  symbol,
  fill,
  children,
}: {
  size: number;
  symbol: SymbolViewProps["name"];
  fill: FillToken;
  children: ReactNode;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: size, width: size }}
    >
      <MaskedView
        style={{ flex: 1 }}
        maskElement={
          <Svg width={size} height={size}>
            <Path d={cutPath(size)} fill="black" fillRule="evenodd" />
          </Svg>
        }
      >
        {children}
      </MaskedView>
      <View
        style={{
          alignItems: "center",
          backgroundColor: colors[fill],
          borderRadius: radius.full,
          bottom: -HANG,
          height: BADGE,
          justifyContent: "center",
          position: "absolute",
          right: -HANG,
          width: BADGE,
        }}
      >
        <SymbolView accessible={false} name={symbol} size={11} tintColor={colors.onBadge} />
      </View>
    </View>
  );
}
