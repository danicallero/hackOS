import { type Dispatch, type SetStateAction, useState } from "react";
import { Text, View } from "react-native";
import { AuthLink } from "@/components/auth-ui";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { formatDeviceClock } from "@/lib/clock-options";
import { useLocale } from "@/lib/i18n";
import { type RsvpAnswer, type RsvpItem, unansweredRsvps } from "@/lib/rsvps";
import { colors, radius, space, type } from "@/theme";

const ANSWERS: RsvpAnswer[] = ["yes", "no", "unsure"];
const GLYPH = 40;
const CONTROL_HEIGHT = 36;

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
    <View style={{ gap: space.md }}>
      {showTitle ? (
        <Text
          accessibilityRole="header"
          style={{ ...type.headline, color: ink.secondaryLabel, paddingHorizontal: space.lg }}
        >
          {t("profileRsvpTitle")}
        </Text>
      ) : null}
      {items.map((item) => {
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
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                    item.location,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
                {item.description ? (
                  <Text
                    selectable
                    style={{ ...type.footnote, color: ink.secondaryLabel, marginTop: space.xxs }}
                  >
                    {item.description}
                  </Text>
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
              {item.locked ? (
                <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                  <SymbolView
                    accessible={false}
                    name="lock.fill"
                    size={12}
                    tintColor={ink.secondaryLabel}
                  />
                  <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
                    {t("rsvpAnswersClosed")}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      {!disabled && (rest.length || undoable.length) ? (
        <AuthLink
          role="button"
          label={t(rest.length ? "rsvpMarkRestUnsure" : "rsvpMarkRestUndo")}
          onPress={rest.length ? markRest : undoMark}
        />
      ) : null}
    </View>
  );
}

/**
 * The answers as three pills rather than a segmented control: on a tinted card the system
 * control's track and thumb are both pale veils and the choice barely shows. Here the chosen
 * answer is solid light with dark text.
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
              adjustsFontSizeToFit
              minimumFontScale={0.8}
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
