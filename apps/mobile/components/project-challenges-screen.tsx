import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import { useLocale } from "@/lib/i18n";
import { fetchChallengeCatalogue, type NativeProject } from "@/lib/projects";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";

type Chosen = NativeProject["challenges"];

/** H21: each tap saves at once. */
export function ProjectChallengesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLocale();
  const [all, setAll] = useState<{ id: number; title: string }[] | null>(null);
  const [chosen, setChosen] = useState<Chosen>([]);
  const [editable, setEditable] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [challenges, project] = await Promise.all([
        fetchChallengeCatalogue(language),
        apiFetch<NativeProject>(`/api/me/projects/${id}`),
      ]);
      setAll(challenges);
      setChosen(project.challenges);
      setEditable(project.canEdit === true);
      setError(null);
    } catch (cause) {
      setError(toError(cause));
    } finally {
      setLoading(false);
    }
  }, [id, language]);
  useEffect(() => {
    void load();
  }, [load]);
  async function toggle(challenge: { id: number; title: string }, selected: boolean) {
    if (saving || !editable) return;
    setSaving(true);
    const before = chosen;
    setChosen(
      selected
        ? chosen.filter((item) => item.id !== challenge.id)
        : [...chosen, { id: challenge.id, title: challenge.title }],
    );
    try {
      await apiMutation(
        `/api/me/projects/${id}/challenges/${challenge.id}`,
        undefined,
        selected ? "DELETE" : "PUT",
      );
      const fresh = await apiFetch<NativeProject>(`/api/me/projects/${id}`);
      setChosen(fresh.challenges);
    } catch (cause) {
      setChosen(before);
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => {
        void toggle(challenge, selected);
      });
      // The server list is the truth (phase closed, already chosen).
      await load();
    } finally {
      setSaving(false);
    }
  }
  const required = chosen.filter((item) => item.mandatory);
  const entity = (item: { id: number; title: string }, locked = false): PickerEntity => ({
    key: String(item.id),
    kind: "plain",
    name: item.title,
    locked,
    section: required.length > 0 ? t(locked ? "projectRequired" : "projectChallenges") : undefined,
  });
  const isRequired = (id: number) => required.some((item) => item.id === id);
  // Never selection order.
  const options = [
    ...required.map((item) => entity(item, true)),
    ...(all ?? []).filter((item) => !isRequired(item.id)).map((item) => entity(item)),
  ];
  return (
    <SearchablePickerSheet
      glassBackground
      title={t("projectChallenges")}
      searchPlaceholder={t("projectSearchChallenges")}
      query={query}
      onQuery={setQuery}
    >
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      <EntityChoices
        query={query}
        options={options}
        selected={chosen.map((item) => entity(item, item.mandatory))}
        loading={all === null && loading && !error}
        failed={error !== null}
        disabled={!editable}
        onToggle={({ key, name }, selected) => toggle({ id: Number(key), title: name }, selected)}
        empty={
          query.trim() ? undefined : (
            <EmptyState icon="flag" title={t("mobileStatesNoChallenges")} />
          )
        }
      />
    </SearchablePickerSheet>
  );
}
