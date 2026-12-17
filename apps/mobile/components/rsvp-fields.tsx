import { type Dispatch, type SetStateAction, useState } from "react";
import { Text, View } from "react-native";
import { AuthLink } from "@/components/auth-ui";
import { useInk } from "@/components/form-ink";
import { Section, Separator } from "@/components/native-ui";
import { SegmentedControl } from "@/components/segmented-control";
import { formatDeviceClock } from "@/lib/clock-options";
import { useLocale } from "@/lib/i18n";
import { type RsvpAnswer, type RsvpItem, unansweredRsvps } from "@/lib/rsvps";
import { space, type } from "@/theme";

const ANSWERS: RsvpAnswer[] = ["yes", "no", "unsure"];

/** H59: the same optional yes/no/unsure editor in Account and next-entry onboarding. */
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
  const [marked, setMarked] = useState<number[]>([]);
  if (!items.length) return null;
  const rest = unansweredRsvps(items, draft);
  const undoable = marked.filter((id) => draft[id] === "unsure");
  function markRest() {
    setMarked(rest);
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(rest.map((id) => [id, "unsure" as const])),
    }));
  }
  function undoMark() {
    setMarked([]);
    setDraft((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !undoable.includes(Number(id)))),
    );
  }
  return (
    <Section title={showTitle ? t("profileRsvpTitle") : undefined}>
      {items.map((item, index) => {
        const answer = item.locked ? item.answer : (draft[item.activityId] ?? item.answer);
        return (
          <View key={item.activityId}>
            {index > 0 ? <Separator /> : null}
            <View style={{ gap: space.sm, padding: space.lg }}>
              <Text selectable style={{ color: ink.label, fontSize: type.body.fontSize }}>
                {item.name}
              </Text>
              <Text
                selectable
                style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}
              >
                {formatDeviceClock(item.date, language, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
              {item.description ? (
                <Text
                  selectable
                  style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}
                >
                  {item.description}
                </Text>
              ) : null}
              {disabled || item.locked ? (
                <Text
                  selectable
                  style={{ color: ink.secondaryLabel, fontSize: type.body.fontSize }}
                >
                  {answer ? values[ANSWERS.indexOf(answer)] : t("rsvpUnanswered")}
                  {item.locked ? ` (${t("rsvpClosed")})` : ""}
                </Text>
              ) : (
                <SegmentedControl
                  label={item.name}
                  appearance={ink.scheme}
                  values={values}
                  selectedIndex={answer ? ANSWERS.indexOf(answer) : -1}
                  onChange={(selected) => {
                    const next = ANSWERS[selected];
                    if (next) setDraft((current) => ({ ...current, [item.activityId]: next }));
                  }}
                />
              )}
            </View>
          </View>
        );
      })}
      {!disabled && (rest.length || undoable.length) ? (
        <>
          <Separator />
          <AuthLink
            role="button"
            label={t(rest.length ? "rsvpMarkRestUnsure" : "rsvpMarkRestUndo")}
            onPress={rest.length ? markRest : undoMark}
          />
        </>
      ) : null}
    </Section>
  );
}
