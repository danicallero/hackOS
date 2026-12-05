import { useEffect, useRef, useState } from "react";
import { type ColorValue, Text, useWindowDimensions, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import {
  FormModalPeoplePicker,
  type FormModalPersonCandidate,
} from "@/components/form-modal-sections";
import { Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { fetchScheduleOwnerCandidates } from "@/lib/schedule";
import { colors, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/** H48/H59: a speaker of an activity; the list order is the display order. */
export type SpeakerEntry = { userId: number; name: string };

const personName = (person: FormModalPersonCandidate) =>
  [person.name, person.surname].filter(Boolean).join(" ").trim() || person.email;

function RowAction({
  label,
  icon,
  disabled,
  tint,
  onPress,
}: {
  label: string;
  icon: "chevron.up" | "chevron.down" | "xmark";
  disabled?: boolean;
  tint?: ColorValue;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={{
        alignItems: "center",
        justifyContent: "center",
        minHeight: 44,
        minWidth: 36,
        opacity: disabled ? 0.3 : 1,
      }}
    >
      <SymbolView
        accessible={false}
        name={icon}
        size={16}
        tintColor={tint ?? colors.secondaryLabel}
        weight="semibold"
      />
    </PressableFeedback>
  );
}

/** Ordered speakers, searched like the overseers. They travel with the item itself, in create and edit alike. */
export function SpeakersField({
  speakers,
  onChange,
}: {
  speakers: SpeakerEntry[];
  onChange: (speakers: SpeakerEntry[]) => void;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FormModalPersonCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<Error | null>(null);
  const requestId = useRef(0);
  const picked = new Set(speakers.map((speaker) => speaker.userId));

  async function search() {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const request = ++requestId.current;
    setSearching(true);
    setSearchError(null);
    try {
      const users = await fetchScheduleOwnerCandidates(trimmed);
      if (request === requestId.current) {
        setResults(users);
        setSearched(true);
      }
    } catch (cause) {
      if (request === requestId.current) {
        setResults([]);
        setSearchError(cause instanceof Error ? cause : new Error("Search failed"));
      }
    } finally {
      if (request === requestId.current) setSearching(false);
    }
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= speakers.length) return;
    const next = [...speakers];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }

  return (
    <FormModalPeoplePicker
      title={t("scheduleSpeakersLabel")}
      accessibilityLabel={t("scheduleOwnerSearchPlaceholder")}
      query={query}
      onChangeQuery={(value) => {
        setQuery(value);
        setResults([]);
        setSearched(false);
      }}
      onClear={() => {
        setQuery("");
        setResults([]);
        setSearched(false);
      }}
      onSearch={() => void search()}
      editable={!searching}
      searching={searching}
      searched={searched}
      searchError={searchError}
      candidates={results.filter((candidate) => !picked.has(candidate.id))}
      emptyResultsLabel={t("scheduleOwnerSearchEmpty")}
      renderCandidateAction={(candidate) => (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={`${t("add")}: ${personName(candidate)}`}
          onPress={() =>
            onChange([...speakers, { userId: candidate.id, name: personName(candidate) }])
          }
          hitSlop={8}
          style={{ alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 44 }}
        >
          <Text style={{ color: colors.accent, fontSize: type.callout.fontSize }}>{t("add")}</Text>
        </PressableFeedback>
      )}
    >
      {speakers.map((speaker, index) => (
        <View key={speaker.userId}>
          <View style={{ backgroundColor: colors.separator, height: 0.5, marginLeft: 16 }} />
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              minHeight: 44,
              paddingLeft: 16,
              paddingRight: 8,
              paddingVertical: 2,
            }}
          >
            <Text
              numberOfLines={accessibilityText ? undefined : 1}
              style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}
            >
              {speaker.name}
            </Text>
            <RowAction
              label={`${t("scheduleMoveUp")}: ${speaker.name}`}
              icon="chevron.up"
              disabled={index === 0}
              onPress={() => move(index, index - 1)}
            />
            <RowAction
              label={`${t("scheduleMoveDown")}: ${speaker.name}`}
              icon="chevron.down"
              disabled={index === speakers.length - 1}
              onPress={() => move(index, index + 1)}
            />
            <RowAction
              label={`${t("scheduleSpeakerRemove")}: ${speaker.name}`}
              icon="xmark"
              tint={colors.destructive}
              onPress={() => onChange(speakers.filter((entry) => entry.userId !== speaker.userId))}
            />
          </View>
        </View>
      ))}
    </FormModalPeoplePicker>
  );
}

type CompanyOption = { id: number; name: string };

/** Companies linked to an activity: the staff list with a check on each linked one. */
export function CompaniesField({
  enterpriseIds,
  onChange,
}: {
  enterpriseIds: number[];
  onChange: (enterpriseIds: number[]) => void;
}) {
  const { t } = useLocale();
  const [options, setOptions] = useState<CompanyOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ enterprises: CompanyOption[] }>("/api/enterprises")
      .then((response) => {
        if (!cancelled) setOptions(response.enterprises);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed || (options !== null && options.length === 0)) return null;
  return (
    <Section title={t("scheduleCompaniesLabel")}>
      {options === null ? (
        <View style={{ alignItems: "center", padding: 16 }}>
          <AppActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : (
        options.map((company, index) => {
          const linked = enterpriseIds.includes(company.id);
          return (
            <View key={company.id}>
              {index > 0 ? <Separator inset={16} /> : null}
              <PressableFeedback
                feedback="row"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: linked }}
                onPress={() =>
                  onChange(
                    linked
                      ? enterpriseIds.filter((id) => id !== company.id)
                      : [...enterpriseIds, company.id],
                  )
                }
                style={{
                  alignItems: "center",
                  flexDirection: "row",
                  gap: 12,
                  minHeight: 48,
                  paddingHorizontal: 16,
                }}
              >
                <Text style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}>
                  {company.name}
                </Text>
                {linked ? (
                  <SymbolView
                    accessible={false}
                    name="checkmark"
                    size={16}
                    tintColor={colors.accent}
                    weight="semibold"
                  />
                ) : null}
              </PressableFeedback>
            </View>
          );
        })
      )}
    </Section>
  );
}
