import { type ColorValue, Platform } from "react-native";
import Svg, { Path } from "react-native-svg";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";

const STAR_PATH =
  "M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z";

/** #935: Android's Material Symbols only ships the outlined `star`, so the filled one is a path. */
export function FavouriteStar({
  on,
  size = 20,
  tintColor = on ? colors.warning : colors.secondaryLabel,
}: {
  on: boolean;
  size?: number;
  tintColor?: ColorValue;
}) {
  if (Platform.OS !== "android") {
    return (
      <SymbolView
        accessible={false}
        name={on ? "star.fill" : "star"}
        size={size}
        tintColor={tintColor}
      />
    );
  }
  return (
    <Svg accessible={false} width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={STAR_PATH}
        fill={on ? (tintColor as string) : "none"}
        stroke={tintColor as string}
        strokeWidth={on ? 1 : 1.8}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
