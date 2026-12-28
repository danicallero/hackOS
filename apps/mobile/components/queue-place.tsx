import { type HiddenPlaces, hiddenPlacesText } from "@hackos/shared/queue-ladder";
import { type ColorValue, Text, useWindowDimensions, View } from "react-native";
import { type Ink, useInk } from "@/components/form-ink";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { eventMoment } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { QueuePlace } from "@/lib/projects";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, isAccessibilityTextSize } from "@/theme/dynamic-type";

/** The next team stands out in full ink, a team that must move takes the colour of its step. */
function inkOf(place: QueuePlace, page: Ink): { background: ColorValue; ink: ColorValue } {
  if (place.tone === "warning")
    return { background: colors.warningSurface, ink: colors.onWarningSurface };
  if (place.tone === "accent")
    return { background: colors.accentSurface, ink: colors.onAccentSurface };
  if (place.next) return { background: colors.label, ink: colors.background };
  return { background: page.card, ink: page.label };
}

/** H38: one queue of a project in a list: the place, what it is for and the time left. */
export function QueuePlaceLine({ place, title }: { place: QueuePlace; title: string }) {
  const page = useInk();
  const { background, ink } = inkOf(place, page);
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const short = (color: ColorValue) => (
    <>
      <SymbolView accessible={false} name={place.icon} size={12} tintColor={color} />
      <Text
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        style={[
          type.footnote,
          { color, fontVariant: ["tabular-nums"], fontWeight: place.urgent ? "700" : "400" },
        ]}
      >
        {place.short}
      </Text>
    </>
  );
  const mark = (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.xxs,
        justifyContent: "center",
        minWidth: 44,
        ...(place.urgent
          ? {
              backgroundColor: background,
              borderRadius: radius.full,
              paddingHorizontal: space.sm,
              paddingVertical: space.hair,
            }
          : null),
      }}
    >
      {short(place.urgent ? ink : page.label)}
    </View>
  );
  return (
    <TitleLine
      trailing={
        place.eta ? (
          <Text
            numberOfLines={1}
            style={[type.subhead, { color: page.label, fontVariant: ["tabular-nums"] }]}
          >
            {place.eta}
          </Text>
        ) : null
      }
    >
      <View
        style={{
          alignItems: stacked ? "flex-start" : "center",
          flexDirection: stacked ? "column" : "row",
          gap: stacked ? space.xs : space.sm,
        }}
      >
        {mark}
        <Text
          numberOfLines={1}
          style={[type.subhead, { color: page.secondaryLabel, flexShrink: 1 }]}
        >
          {title}
        </Text>
      </View>
    </TitleLine>
  );
}

/** H38: what a team reads until the judging starts, instead of its place. */
export function HiddenPlacesNote({ hidden }: { hidden: HiddenPlaces }) {
  const page = useInk();
  const { t, language } = useLocale();
  return (
    <Text
      testID="queue-hidden"
      style={[type.subhead, { color: page.secondaryLabel, textAlign: "center" }]}
    >
      {hiddenPlacesText(hidden, t, eventMoment(language))}
    </Text>
  );
}

/** H38: the same place at the head of a row on the project's own page. */
export function QueuePlaceTile({ place }: { place: QueuePlace }) {
  const page = useInk();
  const { background, ink } = inkOf(place, page);
  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        backgroundColor: background,
        borderCurve: "continuous",
        borderRadius: radius.control,
        height: MIN_TARGET,
        justifyContent: "center",
        minWidth: MIN_TARGET,
        paddingHorizontal: space.xs,
      }}
    >
      {place.position != null ? (
        <Text
          dynamicTypeRamp="title2"
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={[type.title2, { color: ink, fontVariant: ["tabular-nums"] }]}
        >
          {place.position}
        </Text>
      ) : (
        <SymbolView accessible={false} name={place.icon} size={20} tintColor={ink} />
      )}
    </View>
  );
}
