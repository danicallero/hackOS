import { Children, createContext, isValidElement, type ReactNode, use } from "react";
import { type ColorValue, Text, useWindowDimensions, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors, isAccessibilityTextSize, radius, space, type } from "@/theme";

/** Set for tiles that are all figures, which fit three across. One word among them makes it two. */
const Figures = createContext(true);

export function StatTiles({ children }: { children: ReactNode }) {
  const figures = Children.toArray(children).every(
    (child) => isValidElement<{ value: unknown }>(child) && typeof child.props.value === "number",
  );
  return (
    <Figures value={figures}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{children}</View>
    </Figures>
  );
}

/** Every figure with its name under it. */
export function StatTile({
  label,
  value,
  detail,
  icon,
  fill,
}: {
  label: string;
  /** A number is set larger than a word or a date. */
  value: number | string;
  detail?: string;
  icon?: SymbolViewProps["name"];
  /** Only where the card colour is already the ground: on a wash, or inside a card. */
  fill?: ColorValue;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const counted = typeof value === "number";
  const figures = use(Figures);
  return (
    <View
      accessible
      accessibilityLabel={[label, String(value), detail].filter(Boolean).join(", ")}
      style={{
        backgroundColor: fill ?? ink.card,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexBasis: stacked ? "100%" : figures && counted ? "28%" : "45%",
        flexGrow: 1,
        gap: space.xxs,
        maxWidth: "100%",
        minWidth: 0,
        padding: space.md,
      }}
    >
      {icon ? (
        <SymbolView
          accessible={false}
          name={icon}
          size={18}
          tintColor={ink.scheme ? ink.label : colors.accent}
        />
      ) : null}
      <Text
        dynamicTypeRamp={counted ? "title2" : "headline"}
        style={[
          counted ? type.title2 : type.headline,
          { color: ink.label, fontVariant: ["tabular-nums"] },
        ]}
      >
        {value}
      </Text>
      <Text style={[type.footnote, { color: ink.secondaryLabel }]}>{label}</Text>
      {detail ? (
        <Text style={[type.caption, { color: ink.secondaryLabel, fontVariant: ["tabular-nums"] }]}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}
