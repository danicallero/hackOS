import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { fetchChallengeCatalogue, type NativeProject, projectMutation } from "@/lib/projects";

type Chosen = NativeProject["challenges"];

/**
 * H21: pick the challenges a project competes in, in a sheet like Invite
 * teammate. Each tap saves at once, so the sheet only needs Done. Mandatory
 * challenges are pinned first and locked; the rest scale with native search.
 */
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
      setError(cause as Error);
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
    setError(null);
    setChosen(
      selected
        ? chosen.filter((item) => item.id !== challenge.id)
        : [...chosen, { id: challenge.id, title: challenge.title }],
    );
    try {
      await projectMutation(
        `/api/me/projects/${id}/challenges/${challenge.id}`,
        selected ? "DELETE" : "PUT",
      );
      // The server's project is the truth: reflect exactly what it stored.
      const fresh = await apiFetch<NativeProject>(`/api/me/projects/${id}`);
      setChosen(fresh.challenges);
    } catch (cause) {
      setChosen(before);
      // The server list is the truth (phase closed, already chosen); keep the reason visible.
      await load();
      setError(cause as Error);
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
  // Required ones are pinned first; the rest keep the catalogue's order, never selection order.
  const options = [
    ...required.map((item) => entity(item, true)),
    ...(all ?? []).filter((item) => !isRequired(item.id)).map((item) => entity(item)),
  ];
  return (
    <SearchablePickerSheet
      title={t("projectChallenges")}
      searchPlaceholder={t("projectSearchChallenges")}
      query={query}
      onQuery={setQuery}
    >
      {error ? (
        <RequestFeedback error={error} onRetry={() => void load()} retrying={loading || saving} />
      ) : null}
      <EntityChoices
        query={query}
        options={options}
        selected={chosen.map((item) => entity(item, item.mandatory))}
        loading={all === null && loading && !error}
        failed={error !== null}
        disabled={!editable}
        onToggle={({ key, name }, selected) => toggle({ id: Number(key), title: name }, selected)}
        empty={<EmptyState icon="magnifyingglass" title={t("projectNoGallery")} />}
      />
    </SearchablePickerSheet>
  );
}
