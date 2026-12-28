import { ordinal } from "@hackos/shared/ordinal";
import { type ColorValue, Text, type TextStyle, View } from "react-native";
import { type Ink, useInk } from "@/components/form-ink";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { useLocale } from "@/lib/i18n";
import type { QueuePlace } from "@/lib/projects";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

/** Fits 99th; the challenges of a project start level after it. */
export const QUEUE_LINE_LEAD = 36;
const ROOM_WIDTH = 160;

/** A team that must move takes the colour of its step, except on a wash, where only the label reads. */
function textInk(place: QueuePlace, page: Ink): ColorValue {
  if (page.scheme === "dark") return page.label;
  if (place.tone === "warning") return colors.warningText;
  if (place.tone === "accent") return colors.interactiveText;
  return page.label;
}

/** The figure is what is read; its ending only says that it is a place. */
function PlaceNumber({
  position,
  figure,
  suffix,
}: {
  position: number;
  figure: TextStyle;
  suffix: TextStyle;
}) {
  const page = useInk();
  const { language } = useLocale();
  const digits = String(position);
  const ending = ordinal(position, language).slice(digits.length);
  // The º of ".º" is a small raised letter by itself.
  const endingSize = ending.endsWith("º") ? figure.fontSize : suffix.fontSize;
  return (
    <Text
      maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
      numberOfLines={1}
      testID="queue-position"
      style={[figure, { color: page.label, fontVariant: ["tabular-nums"] }]}
    >
      {digits}
      <Text style={{ color: page.secondaryLabel, fontSize: endingSize, fontWeight: "600" }}>
        {ending}
      </Text>
    </Text>
  );
}

/** H38: what closes the line of a queue: the time left or, once called, the room to be in. */
export function QueuePlaceEnd({ place }: { place: QueuePlace }) {
  const page = useInk();
  if (place.room)
    return (
      <Text
        numberOfLines={2}
        style={[
          type.subhead,
          { color: textInk(place, page), fontWeight: "600", maxWidth: ROOM_WIDTH },
        ]}
      >
        {place.room}
      </Text>
    );
  if (!place.eta) return null;
  return (
    <Text
      numberOfLines={1}
      style={[type.subhead, { color: page.label, fontVariant: ["tabular-nums"] }]}
    >
      {place.eta}
    </Text>
  );
}

/** H38: one queue of a project in a list: the place, what it is for and the time left. */
export function QueuePlaceLine({ place, title }: { place: QueuePlace; title: string }) {
  const page = useInk();
  return (
    <TitleLine trailing={<QueuePlaceEnd place={place} />}>
      <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
        <View style={{ minWidth: QUEUE_LINE_LEAD }}>
          {place.position != null ? (
            <PlaceNumber
              position={place.position}
              figure={{ ...type.subhead, fontWeight: "600" }}
              suffix={type.caption}
            />
          ) : (
            <SymbolView
              accessible={false}
              name={place.icon}
              size={17}
              tintColor={textInk(place, page)}
            />
          )}
        </View>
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

/** H38: the same place at the head of a row of its own. */
export function QueuePlaceFigure({ place }: { place: QueuePlace }) {
  const page = useInk();
  return (
    <View accessible={false} style={{ alignItems: "flex-start", minWidth: MIN_TARGET }}>
      {place.position != null ? (
        <PlaceNumber
          position={place.position}
          // A pure function of the digit count: shrink-to-fit froze at a tiny size (R55).
          figure={place.position < 100 ? type.title2 : type.headline}
          suffix={type.footnote}
        />
      ) : (
        <SymbolView
          accessible={false}
          name={place.icon}
          size={22}
          tintColor={place.icon === "checkmark.circle" ? page.secondaryLabel : textInk(place, page)}
        />
      )}
    </View>
  );
}
