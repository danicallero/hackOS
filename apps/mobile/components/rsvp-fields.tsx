import { type Dispatch, type ReactNode, type SetStateAction, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { MarkdownText } from "@/components/markdown-text";
import { GroupTitle, Section } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { FILL } from "@/components/title-line";
import { formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { RsvpAnswer, RsvpItem } from "@/lib/rsvps";
import {
  CHEVRON_SIZE,
  colors,
  isAccessibilityTextSize,
  MIN_TARGET,
  radius,
  space,
  type,
} from "@/theme";
import { rowShare } from "@/theme/row-share";

const ANSWERS: RsvpAnswer[] = ["yes", "no", "unsure"];
const GLYPH = 40;
const PILL_HEIGHT = 36;
const PILL_REACH = (MIN_TARGET - PILL_HEIGHT) / 2;

function byDay(items: RsvpItem[], language: string, timeZone: string) {
  const days: { label: string; items: RsvpItem[] }[] = [];
  for (const item of items) {
    const day = formatEventTime(
      item.date,
      language,
      { weekday: "long", day: "numeric", month: "long" },
      timeZone,
    );
    const label = day.charAt(0).toLocaleUpperCase(language) + day.slice(1);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  return days;
}

/** H59 */
export function RsvpFields({
  items,
  draft,
  setDraft,
  disabled = false,
}: {
  items: RsvpItem[];
  draft: Record<number, RsvpAnswer>;
  setDraft: Dispatch<SetStateAction<Record<number, RsvpAnswer>>>;
  disabled?: boolean;
}) {
  const { language } = useLocale();
  const eventZone = useEventTimeZone();
  if (!items.length) return null;
  return (
    <View style={{ gap: space.xxl }}>
      {byDay(items, language, eventZone).map((day) => (
        <View key={day.label} style={{ gap: space.sm }}>
          <DayHeader label={day.label} items={day.items} />
          {day.items.map((item) => (
            <RsvpCard
              key={item.activityId}
              item={item}
              answer={item.locked ? item.answer : (draft[item.activityId] ?? item.answer)}
              disabled={disabled || item.locked}
              closedAlone={item.locked && day.items.some((other) => !other.locked)}
              onAnswer={(answer) =>
                setDraft((current) => ({ ...current, [item.activityId]: answer }))
              }
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** The day's first deadline: answering before it is in time for every activity under it. */
function DayHeader({ label, items }: { label: string; items: RsvpItem[] }) {
  const { t, language } = useLocale();
  const eventZone = useEventTimeZone();
  const ink = useInk();
  const [first] = items
    .filter((item) => !item.locked)
    .map((item) => item.closesAt)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return (
    <View style={{ gap: space.hair }}>
      <GroupTitle title={label} />
      <View style={{ paddingHorizontal: space.lg }}>
        {first ? (
          <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
            {t("rsvpAnswerBy", {
              when: formatEventTime(
                first,
                language,
                { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" },
                eventZone,
              ),
            })}
          </Text>
        ) : (
          <Closed />
        )}
      </View>
    </View>
  );
}

function Closed() {
  const { t } = useLocale();
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
      <SymbolView accessible={false} name="lock.fill" size={12} tintColor={ink.secondaryLabel} />
      <Text style={{ ...type.footnote, color: ink.secondaryLabel, flexShrink: 1 }}>
        {t("rsvpAnswersClosed")}
      </Text>
    </View>
  );
}

function RsvpCard({
  item,
  answer,
  disabled,
  closedAlone,
  onAnswer,
}: {
  item: RsvpItem;
  answer: RsvpAnswer | null;
  disabled: boolean;
  /** Other activities of the day are still open, so the day cannot say it. */
  closedAlone: boolean;
  onAnswer: (answer: RsvpAnswer) => void;
}) {
  const { t, language } = useLocale();
  const eventZone = useEventTimeZone();
  const ink = useInk();
  const [open, setOpen] = useState(false);
  const when = [
    formatEventTime(item.date, language, { hour: "2-digit", minute: "2-digit" }, eventZone),
    item.location,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Section>
      <View style={{ gap: space.md, padding: space.lg }}>
        {item.description ? (
          <View style={{ gap: space.sm }}>
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel={`${t("scheduleDescription")}: ${item.name}`}
              accessibilityValue={{ text: when }}
              accessibilityState={{ expanded: open }}
              onPress={() => setOpen((current) => !current)}
              style={{ minHeight: MIN_TARGET }}
            >
              <ActivityLine
                item={item}
                when={when}
                trailing={
                  <SymbolView
                    accessible={false}
                    name={open ? "chevron.up" : "chevron.down"}
                    size={CHEVRON_SIZE}
                    tintColor={ink.secondaryLabel}
                  />
                }
              />
            </PressableFeedback>
            {open ? <MarkdownText compact>{item.description}</MarkdownText> : null}
          </View>
        ) : (
          <ActivityLine item={item} when={when} />
        )}
        <AnswerPills
          label={item.name}
          values={[t("rsvpYes"), t("rsvpNo"), t("rsvpUnsure")]}
          selected={answer ? ANSWERS.indexOf(answer) : -1}
          disabled={disabled}
          onChange={(selected) => {
            const next = ANSWERS[selected];
            if (next) onAnswer(next);
          }}
        />
        {closedAlone ? <Closed /> : null}
      </View>
    </Section>
  );
}

/** At accessibility text sizes the text goes under the glyph and takes the width of the card. */
function ActivityLine({
  item,
  when,
  trailing,
}: {
  item: RsvpItem;
  when: string;
  trailing?: ReactNode;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const glyph = (
    <View
      style={{
        alignItems: "center",
        backgroundColor: ink.glass,
        borderRadius: radius.full,
        height: GLYPH,
        justifyContent: "center",
        width: GLYPH,
      }}
    >
      <SymbolView
        accessible={false}
        name={item.isMeal ? "fork.knife" : "calendar"}
        size={18}
        tintColor={ink.label}
      />
    </View>
  );
  const text = (
    <View style={stacked ? undefined : FILL}>
      <Text style={{ ...type.headline, color: ink.label }}>{item.name}</Text>
      <Text style={{ ...type.subhead, color: ink.secondaryLabel }}>{when}</Text>
    </View>
  );
  return stacked ? (
    <View style={{ gap: space.sm }}>
      <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "space-between" }}>
        {glyph}
        {trailing}
      </View>
      {text}
    </View>
  ) : (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.md }}>
      {glyph}
      {text}
      {trailing}
    </View>
  );
}

/**
 * Not a segmented control: on a tinted card its track and thumb barely show the choice. Three
 * filled pills wait for an answer; once there is one, only that one stays filled.
 */
function AnswerPills({
  label,
  values,
  selected,
  disabled,
  onChange,
}: {
  label: string;
  values: string[];
  selected: number;
  disabled: boolean;
  onChange: (index: number) => void;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const answered = selected >= 0;
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        columnGap: space.sm,
        flexDirection: stacked ? "column" : "row",
        marginVertical: -PILL_REACH,
      }}
    >
      {values.map((value, index) => {
        const chosen = index === selected;
        return (
          <PressableFeedback
            key={value}
            feedback="scale"
            haptic="selection"
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${value}`}
            accessibilityState={{ checked: chosen, disabled }}
            disabled={disabled}
            focusRadius={radius.full}
            onPress={() => onChange(index)}
            style={{ ...rowShare(!stacked), paddingVertical: PILL_REACH }}
          >
            <View
              style={{
                alignItems: "center",
                backgroundColor: chosen
                  ? colors.onBackdrop
                  : answered
                    ? "transparent"
                    : colors.onBackdropTrack,
                borderRadius: radius.full,
                justifyContent: "center",
                minHeight: PILL_HEIGHT,
                paddingHorizontal: space.sm,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  ...type.subhead,
                  color: chosen ? colors.onBackdropInverse : ink.label,
                  fontWeight: chosen ? "600" : "400",
                }}
              >
                {value}
              </Text>
            </View>
          </PressableFeedback>
        );
      })}
    </View>
  );
}
