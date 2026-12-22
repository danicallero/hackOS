import { type Dispatch, type SetStateAction, useState } from "react";
import { Text, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { MarkdownText } from "@/components/markdown-text";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { formatDeviceClock } from "@/lib/clock-options";
import { useLocale } from "@/lib/i18n";
import type { RsvpAnswer, RsvpItem } from "@/lib/rsvps";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

const ANSWERS: RsvpAnswer[] = ["yes", "no", "unsure"];
const GLYPH = 40;
const CONTROL_HEIGHT = 36;

function byDay(items: RsvpItem[], language: string) {
  const days: { label: string; items: RsvpItem[] }[] = [];
  for (const item of items) {
    const day = formatDeviceClock(item.date, language, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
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
  showTitle = true,
}: {
  items: RsvpItem[];
  draft: Record<number, RsvpAnswer>;
  setDraft: Dispatch<SetStateAction<Record<number, RsvpAnswer>>>;
  disabled?: boolean;
  showTitle?: boolean;
}) {
  const { t, language } = useLocale();
  const ink = useInk();
  const values = [t("rsvpYes"), t("rsvpNo"), t("rsvpUnsure")];
  if (!items.length) return null;
  return (
    <View style={{ gap: space.xl }}>
      {showTitle ? (
        <Text
          accessibilityRole="header"
          style={{ ...type.headline, color: ink.secondaryLabel, paddingHorizontal: space.lg }}
        >
          {t("profileRsvpTitle")}
        </Text>
      ) : null}
      {byDay(items, language).map((day) => (
        <View key={day.label} style={{ gap: space.md }}>
          <Text
            accessibilityRole="header"
            style={{
              ...type.subhead,
              color: ink.secondaryLabel,
              fontWeight: "600",
              paddingHorizontal: space.lg,
            }}
          >
            {day.label}
          </Text>
          {day.items.map((item) => {
            const answer = item.locked ? item.answer : (draft[item.activityId] ?? item.answer);
            return (
              <View
                key={item.activityId}
                style={{
                  backgroundColor: ink.card,
                  borderCurve: "continuous",
                  borderRadius: radius.container,
                  gap: space.lg,
                  padding: space.lg,
                }}
              >
                <View style={{ flexDirection: "row", gap: space.md }}>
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
                  <View style={{ flex: 1, gap: space.xxs, minWidth: 0 }}>
                    <Text selectable style={{ ...type.headline, color: ink.label }}>
                      {item.name}
                    </Text>
                    <Text selectable style={{ ...type.subhead, color: ink.secondaryLabel }}>
                      {[
                        formatDeviceClock(item.date, language, {
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                        item.location,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </Text>
                    {item.description ? (
                      <RsvpDescription name={item.name}>{item.description}</RsvpDescription>
                    ) : null}
                  </View>
                </View>
                <View style={{ gap: space.sm }}>
                  <AnswerPills
                    label={item.name}
                    values={values}
                    selected={answer ? ANSWERS.indexOf(answer) : -1}
                    disabled={disabled || item.locked}
                    onChange={(selected) => {
                      const next = ANSWERS[selected];
                      if (next) setDraft((current) => ({ ...current, [item.activityId]: next }));
                    }}
                  />
                  <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                    {item.locked ? (
                      <SymbolView
                        accessible={false}
                        name="lock.fill"
                        size={12}
                        tintColor={ink.secondaryLabel}
                      />
                    ) : null}
                    <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
                      {item.locked
                        ? t("rsvpAnswersClosed")
                        : t("rsvpAnswerBy", {
                            when: formatDeviceClock(item.closesAt, language, {
                              day: "numeric",
                              month: "long",
                              hour: "2-digit",
                              minute: "2-digit",
                            }),
                          })}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function RsvpDescription({ name, children }: { name: string; children: string }) {
  const { t } = useLocale();
  const ink = useInk();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={`${t("scheduleDescription")}: ${name}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={{
          alignItems: "center",
          alignSelf: "flex-start",
          flexDirection: "row",
          gap: space.xs,
          minHeight: MIN_TARGET,
        }}
      >
        <Text style={{ ...type.subhead, color: ink.label, fontWeight: "600" }}>
          {t("scheduleDescription")}
        </Text>
        <SymbolView
          accessible={false}
          name={open ? "chevron.up" : "chevron.down"}
          size={12}
          tintColor={ink.label}
        />
      </PressableFeedback>
      {open ? <MarkdownText compact>{children}</MarkdownText> : null}
    </View>
  );
}

/** Not a segmented control: on a tinted card its track and thumb barely show the choice. */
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
  const onWash = ink.scheme === "dark";
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: space.sm }}>
      {values.map((value, index) => {
        const chosen = index === selected;
        return (
          <PressableFeedback
            key={value}
            feedback="opacity"
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${value}`}
            accessibilityState={{ checked: chosen, disabled }}
            disabled={disabled}
            onPress={() => onChange(index)}
            style={{
              alignItems: "center",
              backgroundColor: chosen
                ? onWash
                  ? colors.onBackdrop
                  : colors.accentSurface
                : onWash
                  ? colors.onBackdropTrack
                  : ink.separator,
              borderRadius: radius.full,
              flex: 1,
              justifyContent: "center",
              minHeight: CONTROL_HEIGHT,
              opacity: disabled && !chosen ? 0.5 : 1,
              paddingHorizontal: space.sm,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                ...type.subhead,
                color: chosen
                  ? onWash
                    ? colors.onBackdropInverse
                    : colors.onAccentSurface
                  : ink.label,
                fontWeight: chosen ? "600" : "400",
              }}
            >
              {value}
            </Text>
          </PressableFeedback>
        );
      })}
    </View>
  );
}
