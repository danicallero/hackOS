import { useRouter } from "expo-router";
import { useState } from "react";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { setChallengeSelection, useChallengeSelection } from "@/lib/help-challenge-selection";
import type { HelpChallenge } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useHelpResource } from "@/lib/use-help-resource";
import { HelpGlassInk } from "./surface";

type PickableChallenge = HelpChallenge & { mine?: boolean };

/**
 * H65: the challenge a request is about, in the same searchable sheet as the
 * topic and project challenge pickers. One choice: tapping a row writes it to
 * the form's draft and closes the sheet; tapping the chosen one again leaves it unspecified. The requester's own
 * project challenges come first.
 */
export function HelpChallengePickerScreen() {
  return (
    <HelpGlassInk>
      <HelpChallengePickerScreenBody />
    </HelpGlassInk>
  );
}

function HelpChallengePickerScreenBody() {
  const { t } = useLocale();
  const router = useRouter();
  const { selected } = useChallengeSelection();
  const [query, setQuery] = useState("");
  const result = useHelpResource<{ challenges: PickableChallenge[] }>("/api/helpdesk/challenges");
  const challenges = result.data?.challenges ?? [];
  const mine = challenges.some((challenge) => challenge.mine);
  const entity = (challenge: PickableChallenge): PickerEntity => ({
    key: String(challenge.id),
    kind: "plain",
    name: challenge.name,
    section: mine ? t(challenge.mine ? "helpMyChallenges" : "helpAllChallenges") : undefined,
  });
  const options = [...challenges].sort((a, b) => Number(b.mine) - Number(a.mine)).map(entity);
  function choose(challenge: HelpChallenge | null) {
    setChallengeSelection(challenge ? { id: challenge.id, name: challenge.name } : null);
    router.back();
  }
  return (
    <SearchablePickerSheet
      title={t("helpChallenge")}
      searchPlaceholder={t("helpSearchChallenges")}
      query={query}
      onQuery={setQuery}
    >
      <RequestFeedback
        loading={result.loading && !result.data}
        error={result.error}
        onRetry={() => void result.load()}
      />
      {result.data ? (
        <EntityChoices
          query={query}
          options={options}
          selected={options.filter((option) => Number(option.key) === selected?.id)}
          onToggle={({ key }) =>
            choose(
              Number(key) === selected?.id
                ? null
                : (challenges.find((challenge) => challenge.id === Number(key)) ?? null),
            )
          }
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
