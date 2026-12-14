"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { ChatCircleIcon } from "@phosphor-icons/react/dist/csr/ChatCircle";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { useEffect } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import { TabBar } from "@/components/common/tab-bar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useUrlTab } from "@/lib/url-tab";
import type { DietEntry } from "./diets-view";
import { DietsTable, DietTiles, dietLabel, useDiets, WITH_NOTES } from "./diets-view";
import {
  applyFacets,
  type Choice,
  type Facet,
  facetCounts,
  facetFilters,
  groupNames,
  groupOptions,
  type Person,
  personName,
  roleOptions,
  searchPeople,
} from "./people";
import {
  ANSWER_ORDER,
  ANSWER_STATES,
  type AskedPerson,
  answerStates,
  RsvpSheet,
  useAskedPeople,
} from "./rsvp-sheet";

export type AttendanceView = "rsvp" | "diets";

const VIEW_LABEL = { rsvp: "rsvpOverviewTitle", diets: "rsvpTabDietary" } as const;

/**
 * RSVP answers and diets over one toolbar, whose search, role and company
 * survive changing view (H43, H55). The caller decides `views` by capability.
 */
export function AttendancePanel({
  views,
  scope = null,
  companyId,
}: {
  views: readonly AttendanceView[];
  /** Whose RSVPs the first view shows. */
  scope?: SheetScope | null;
  companyId?: number;
}) {
  const { t, language } = useLocale();
  const { tab: view, setTab } = useUrlTab<AttendanceView>({
    values: views,
    defaultValue: views[0] ?? "rsvp",
    param: "view",
  });
  const [query, setQuery] = usePersistedState("attendance:q", "");
  const [roles, setRoles] = usePersistedState<Choice[]>("attendance:role", []);
  const [companies, setCompanies] = usePersistedState<Choice[]>("attendance:company", []);
  const [answers, setAnswers] = usePersistedState<Choice[]>("attendance:answer", []);
  const [chosenDiets, setChosenDiets] = usePersistedState<Choice[]>("attendance:diet", []);
  useEffect(() => {
    if (companyId !== undefined) setCompanies([{ value: String(companyId), label: "" }]);
  }, [companyId, setCompanies]);

  const rsvps = useAskedPeople(scope, view === "rsvp");
  const diets = useDiets(view === "diets");

  // A representative's own company is short enough to read whole.
  if (views.length === 1 && view === "rsvp" && scope !== "all")
    return rsvps.data ? (
      <RsvpSheet people={rsvps.data} />
    ) : (
      <Pending error={rsvps.error} fallback="couldNotLoadRsvps" onRetry={rsvps.refetch} />
    );

  const personFacets: Facet<Person>[] = [
    {
      id: "role",
      label: t("colRole"),
      icon: UserIcon,
      chosen: roles,
      onChange: setRoles,
      optionsOf: (person) => roleOptions(person, t),
    },
    {
      id: "company",
      label: t("colEnterprise"),
      icon: BuildingsIcon,
      chosen: companies,
      onChange: setCompanies,
      optionsOf: (person) => groupOptions(person.enterprises),
    },
  ];
  const answerFacet: Facet<AskedPerson> = {
    id: "answer",
    label: t("rsvpAnswerFilter"),
    icon: ChatCircleIcon,
    chosen: answers,
    onChange: setAnswers,
    optionsOf: (person) =>
      answerStates(person).map((state) => ({
        value: state,
        label: t(ANSWER_STATES[state].label),
        tone: ANSWER_STATES[state].tone,
      })),
    order: ANSWER_ORDER,
  };
  const dietFacet: Facet<DietEntry> = {
    id: "diet",
    label: t("dietaryFilter"),
    icon: ForkKnifeIcon,
    chosen: chosenDiets,
    onChange: setChosenDiets,
    optionsOf: (entry) => [
      ...entry.intolerances.map((item) => ({
        value: String(item.id),
        label: dietLabel(item.label, language),
      })),
      ...(entry.notes ? [{ value: WITH_NOTES, label: t("dietaryWithNotes") }] : []),
    ],
    order: [...(diets.data?.byIntolerance ?? []).map(({ id }) => String(id)), WITH_NOTES],
  };

  const asked = searchPeople(rsvps.data ?? [], query, (person) =>
    [personName(person), groupNames(person.enterprises)].join(" "),
  );
  const restricted = searchPeople(diets.data?.entries ?? [], query, (entry) =>
    [
      personName(entry),
      groupNames(entry.enterprises),
      entry.notes,
      ...entry.intolerances.map((item) => dietLabel(item.label, language)),
    ].join(" "),
  );
  const rsvpFacets = [...personFacets, answerFacet];
  const dietFacets = [...personFacets, dietFacet];
  const isRsvp = view === "rsvp";
  const filters = isRsvp ? facetFilters(asked, rsvpFacets) : facetFilters(restricted, dietFacets);
  const shownAsked = applyFacets(asked, rsvpFacets);
  const shownRestricted = applyFacets(restricted, dietFacets);
  const loaded = isRsvp ? rsvps.data !== null : diets.data !== null;
  const shownCount = isRsvp ? shownAsked.length : shownRestricted.length;
  const filtered =
    query.trim() !== "" ||
    filters.some((filter) => filter.type === "multiple" && filter.value.length > 0);
  const clear = () => {
    setQuery("");
    for (const reset of [setRoles, setCompanies, isRsvp ? setAnswers : setChosenDiets]) reset([]);
  };
  // Any change of filter starts again from the first page.
  const pageKey = JSON.stringify([query, roles, companies, answers, chosenDiets]);

  return (
    <div className="space-y-4">
      <ListToolbar
        scope={
          views.length > 1 && (
            <Tabs value={view} onValueChange={setTab}>
              <TabBar width="content" aria-label={t("attendanceTab")}>
                {views.map((item) => (
                  <TabsTrigger key={item} value={item}>
                    {t(VIEW_LABEL[item])}
                  </TabsTrigger>
                ))}
              </TabBar>
            </Tabs>
          )
        }
        search={{
          id: "attendance-search",
          label: t(isRsvp ? "sponsorRsvpSearch" : "dietarySearch"),
          value: query,
          onValueChange: setQuery,
        }}
        filters={filters}
        feedback={
          <p role="status" className="sr-only">
            {loaded && t("tableResultCount", { count: shownCount })}
          </p>
        }
      />
      {!loaded ? (
        <Pending
          error={isRsvp ? rsvps.error : diets.error}
          fallback={isRsvp ? "couldNotLoadRsvps" : "couldNotLoadDietary"}
          onRetry={isRsvp ? rsvps.refetch : diets.reload}
        />
      ) : (
        <>
          {!isRsvp && diets.data && diets.data.entries.length > 0 && (
            <DietTiles
              diets={diets.data}
              counts={facetCounts(restricted, dietFacets, dietFacet)}
              selected={chosenDiets.map(({ value }) => value)}
              onToggle={(value, label) =>
                setChosenDiets((current) =>
                  current.some((choice) => choice.value === value)
                    ? current.filter((choice) => choice.value !== value)
                    : [...current, { value, label }],
                )
              }
            />
          )}
          {shownCount === 0 && filtered ? (
            <EmptyState
              title={t("noFilteredResults")}
              action={
                <Button variant="outline" onClick={clear}>
                  {t("clearFilters")}
                </Button>
              }
            />
          ) : isRsvp ? (
            <RsvpSheet key={pageKey} people={shownAsked} />
          ) : shownCount === 0 ? (
            <EmptyState title={t("dietaryNone")} />
          ) : (
            <DietsTable key={pageKey} people={shownRestricted} />
          )}
        </>
      )}
    </div>
  );
}

function Pending({
  error,
  fallback,
  onRetry,
}: {
  error: unknown;
  fallback: "couldNotLoadRsvps" | "couldNotLoadDietary";
  onRetry: () => void;
}) {
  const { t } = useLocale();
  if (!error)
    return (
      <div className="space-y-2">
        {["head", "one", "two", "three", "four"].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    );
  const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
  return (
    <ContextualError
      message={apiErrorText(error, t, t(fallback))}
      onRetry={transient ? () => onRetry() : undefined}
    />
  );
}
