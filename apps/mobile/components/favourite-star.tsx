import type { ColorValue } from "react-native";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";

export function FavouriteStar({
  on,
  size = 20,
  tintColor = on ? colors.warning : colors.secondaryLabel,
}: {
  on: boolean;
  size?: number;
  tintColor?: ColorValue;
}) {
  return (
    <SymbolView
      accessible={false}
      name={on ? "star.fill" : "star"}
      size={size}
      tintColor={tintColor}
    />
  );
}
