import { useRouter } from "expo-router";
import { useState } from "react";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import type { DirectoryEntry } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import type { MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { useHelpResource } from "@/lib/use-help-resource";
import { useLatestCallback } from "@/lib/use-latest-callback";
import { HelpGlassInk } from "./surface";

/** H61. No challenge chosen means every request. */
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
    try {
      const saved = await apiMutation<MyHelperProfile<DirectoryEntry>>(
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
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => void retry());
    } finally {
      setBusy(false);
    }
  }
  const retry = useLatestCallback(save);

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
            label: t("helpDeskAlertAll"),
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
