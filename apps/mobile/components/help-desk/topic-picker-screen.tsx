import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { EntityChoices, type PickerEntity } from "@/components/entity-choices";
import { useInk } from "@/components/form-ink";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { type HelpTopic, helpMutation } from "@/lib/help-desk";
import { setTopicSelection, useTopicSelection } from "@/lib/help-topic-selection";
import { useLocale } from "@/lib/i18n";
import { space, type } from "@/theme";
import { HelpGlassInk } from "./surface";

const PAGE = 50;

/**
 * H61/H64: the shared category catalog in the same searchable sheet as the
 * project challenge picker. Tapping a row toggles it in the draft the form
 * that opened the sheet is holding; a name that is not in the catalog yet
 * can be added (it becomes a real topic everyone can pick). A request with
 * no topic chosen is unspecified.
 */
export function HelpTopicPickerScreen() {
  return (
    <HelpGlassInk>
      <HelpTopicPickerScreenBody />
    </HelpGlassInk>
  );
}

function HelpTopicPickerScreenBody() {
  const { t } = useLocale();
  const ink = useInk();
  const { selected, maximum, allowAdd } = useTopicSelection();
  // What the form held when the sheet opened: Close restores it.
  const opening = useRef(selected);
  const [query, setQuery] = useState("");
  const [topics, setTopics] = useState<HelpTopic[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [addError, setAddError] = useState<Error | null>(null);
  const [adding, setAdding] = useState(false);
  const [retry, setRetry] = useState(0);
  // H64: a request can only ask for what an available helper covers right now;
  // a helper editing their own categories sees the whole catalog.
  const availableOnly = !allowAdd;
  const latestSelected = useRef(selected);
  latestSelected.current = selected;
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry repeats the catalog request after an error.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        const search = query.trim();
        void apiFetch<{ topics: HelpTopic[] }>(
          `/api/helpdesk/topics?q=${encodeURIComponent(search)}&limit=${PAGE}${availableOnly ? "&available=1" : ""}`,
        )
          .then((result) => {
            if (!active) return;
            setTopics(result.topics);
            setError(null);
            // A complete, unfiltered answer is the whole current offer: a topic
            // chosen earlier that left it would route the request to nobody.
            if (availableOnly && !search && result.topics.length < PAGE) {
              const offered = new Set(result.topics.map((topic) => topic.id));
              const kept = latestSelected.current.filter((topic) => offered.has(topic.id));
              if (kept.length !== latestSelected.current.length) setTopicSelection(kept);
            }
          })
          .catch((cause) => {
            if (!active) return;
            // Rows of an earlier search must not pass for this one's answer.
            setTopics(null);
            setError(cause instanceof Error ? cause : new Error(String(cause)));
          });
      },
      topics === null ? 0 : 250,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [availableOnly, query, retry]);
  const name = query.trim().replace(/\s+/g, " ");
  const known = [...selected, ...(topics ?? [])].some(
    (topic) => topic.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );
  const full = selected.length >= maximum;
  const entity = (topic: HelpTopic): PickerEntity => ({
    key: `topic:${topic.id}`,
    kind: "plain",
    name: topic.name,
  });
  function toggle({ key }: PickerEntity) {
    const topic = [...selected, ...(topics ?? [])].find((item) => entity(item).key === key);
    if (!topic) return;
    setTopicSelection(
      selected.some((item) => item.id === topic.id)
        ? selected.filter((item) => item.id !== topic.id)
        : [...selected, topic],
    );
  }
  async function add() {
    if (!allowAdd || !name || known || adding || full) return;
    setAdding(true);
    setAddError(null);
    try {
      const { topic } = await helpMutation<{ topic: HelpTopic; created: boolean }>(
        "/api/helpdesk/topics",
        { name },
      );
      void haptic("success");
      if (!selected.some((item) => item.id === topic.id)) setTopicSelection([...selected, topic]);
      setQuery("");
      setRetry((value) => value + 1);
    } catch (cause) {
      setAddError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setAdding(false);
    }
  }
  return (
    <SearchablePickerSheet
      title={t("helpCategories")}
      searchPlaceholder={t(allowAdd ? "helpSearchAddCategories" : "helpSearchCategories")}
      query={query}
      onQuery={(next) => {
        setAddError(null);
        setQuery(next);
      }}
      onDiscard={() => {
        setTopicSelection(opening.current);
      }}
    >
      {error ? (
        <RequestFeedback
          error={error}
          message={error.message}
          onRetry={() => setRetry((v) => v + 1)}
        />
      ) : null}
      {addError ? (
        <RequestFeedback error={addError} message={addError.message} onRetry={() => void add()} />
      ) : null}
      <EntityChoices
        query={name}
        options={(topics ?? []).map(entity)}
        selected={selected.map(entity)}
        serverFiltered
        loading={topics === null && !error}
        failed={error !== null}
        full={full}
        onToggle={toggle}
        exclusive={
          allowAdd
            ? {
                label: t("helpNoneSelected"),
                selected: selected.length === 0,
                onPress: () => setTopicSelection([]),
              }
            : undefined
        }
        add={
          allowAdd && name && !known
            ? { title: `${t("add")} “${name}”`, onPress: () => void add() }
            : undefined
        }
        empty={<EmptyState icon="magnifyingglass" title={t("helpNoCategories")} />}
      />
      <Text style={{ ...type.compact, color: ink.secondaryLabel, paddingHorizontal: space.lg }}>
        {t(availableOnly ? "helpCategoriesPresentOnly" : "categoriesExplainer")}
      </Text>
    </SearchablePickerSheet>
  );
}
