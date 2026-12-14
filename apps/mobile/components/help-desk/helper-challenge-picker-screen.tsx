import { useRouter } from "expo-router";
import { useState } from "react";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import type { DirectoryEntry } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import { helpMutation, type MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useHelpResource } from "@/lib/use-help-resource";
import { HelpGlassInk } from "./surface";

/**
 * H61: which challenges alert this helper, in the same searchable sheet as the
 * request's challenge picker. Rows edit a draft; the checkmark saves it and
 * Close leaves the profile as it was. No challenge chosen means every request.
 */
export function HelperChallengePickerScreen() {
  return (
    <HelpGlassInk>
      <HelperChallengePickerScreenBody />
    </HelpGlassInk>
  );
}

function HelperChallengePickerScreenBody() {
  const { t } = useLocale();
  const router = useRouter();
  const result = useHelpResource<MyHelperProfile<DirectoryEntry>>("/api/me/helper-profile");
  const [query, setQuery] = useState("");
  // Null until a row is touched, so the saved choice shows as soon as it loads.
  const [draft, setDraft] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<Error | null>(null);

  const profile = result.data;
  const selected = draft ?? profile?.challengeIds ?? [];
  const inert = busy || !profile;
  const options: PickerEntity[] = (profile?.challengeOptions ?? []).map((challenge) => ({
    key: String(challenge.id),
    kind: "plain",
    name: challenge.name,
  }));
  function choose(next: number[]) {
    if (!busy) setDraft(next);
  }

  async function save() {
    if (inert) return;
    if (draft === null) {
      router.back();
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      const saved = await helpMutation<MyHelperProfile<DirectoryEntry>>(
        "/api/me/helper-profile",
        {
          published: profile.published,
          topicIds: profile.topics.map((topic) => topic.id),
          challengeIds: draft,
        },
        "PUT",
      );
      result.setData(saved);
      void haptic("success");
      router.back();
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SearchablePickerSheet
      title={t("helpChallengeAlerts")}
      searchPlaceholder={t("helpSearchChallenges")}
      query={query}
      onQuery={setQuery}
      onConfirm={() => void save()}
      confirmDisabled={inert}
      closeDisabled={busy}
    >
      <RequestFeedback
        loading={result.loading && !profile}
        error={result.error}
        onRetry={() => void result.load()}
      />
      {saveError ? <RequestFeedback error={saveError} onRetry={() => void save()} /> : null}
      {profile ? (
        <EntityChoices
          query={query}
          options={options}
          selected={options.filter((option) => selected.includes(Number(option.key)))}
          onToggle={({ key }, chosen) =>
            choose(
              chosen ? selected.filter((id) => id !== Number(key)) : [...selected, Number(key)],
            )
          }
          exclusive={{
            label: t("helpAlertsAll"),
            selected: selected.length === 0,
            onPress: () => choose([]),
          }}
          footer={t("helpChallengeAlertsNote")}
          empty={
            query.trim() ? undefined : (
              <EmptyState icon="flag" title={t("mobileStatesNoChallenges")} />
            )
          }
        />
      ) : null}
    </SearchablePickerSheet>
  );
}
