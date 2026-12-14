"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ChatCircleIcon } from "@phosphor-icons/react/dist/csr/ChatCircle";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { TabBar } from "@/components/common/tab-bar";
import { PendingList } from "@/components/logistics/pending-list";
import {
  ActivityName,
  ANSWER_ORDER,
  ANSWER_STATES,
  AnswerCell,
  askedActivities,
  CompactTotals,
  type MemberItem,
  memberName,
  ownFirst,
  PersonCell,
  STICKY,
} from "@/components/logistics/rsvp-matrix";
import { Button } from "@/components/ui/button";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useLocale } from "@/lib/i18n";
import { rsvpWhen } from "@/lib/rsvp";
import { useMe } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { cn } from "@/lib/utils";
import {
  type AskedPeople,
  type AskedPerson,
  activitiesAskingNobody,
  useAskedPeople,
} from "./asked-people";
import { AttendingDiets } from "./attending-diets";
import {
  type DietEntry,
  DietsTable,
  DietTiles,
  dietLabel,
  useDiets,
  WITH_NOTES,
} from "./diets-view";
import {
  applyFacets,
  type Choice,
  type Facet,
  facetCounts,
  facetFilters,
  groupNames,
  groupOptions,
  optionNames,
  type Person,
  roleOptions,
  searchPeople,
} from "./people";

export type AttendanceView = "rsvp" | "diets";

const VIEW_LABEL = { rsvp: "rsvpOverviewTitle", diets: "rsvpTabDietary" } as const;
/** The tabs this page had before its two views, still reached from saved links. */
const OLD_TABS = { activities: "rsvp", dietary: "diets" } as const;
const PEOPLE_PER_PAGE = 50;

const isChosen = (chosen: readonly Choice[], value: string) =>
  chosen.length === 0 || chosen.some((choice) => choice.value === value);

/**
 * RSVP answers and diets over one toolbar, whose search, role and company
 * survive changing view (H43, H55). The caller decides `views` by capability.
 */
export function AttendancePanel({ views }: { views: readonly AttendanceView[] }) {
  const { t, language } = useLocale();
  const { tab: view, setTab } = useUrlTab<AttendanceView>({
    values: views,
    defaultValue: views[0] ?? "rsvp",
    aliases: OLD_TABS,
  });
  const [query, setQuery] = usePersistedState("attendance:q", "");
  const [roles, setRoles] = usePersistedState<Choice[]>("attendance:role", []);
  const [companies, setCompanies] = usePersistedState<Choice[]>("attendance:company", []);
  const [activities, setActivities] = usePersistedState<Choice[]>("attendance:activity", []);
  const [answers, setAnswers] = usePersistedState<Choice[]>("attendance:answer", []);
  const [chosenDiets, setChosenDiets] = usePersistedState<Choice[]>("attendance:diet", []);

  const rsvps = useAskedPeople(view === "rsvp");
  const diets = useDiets(view === "diets");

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
  const allActivities = askedActivities(rsvps.data?.people ?? []);
  const activityNames = allActivities.map(({ item }) => item.name);
  const repeatedNames = new Set(
    activityNames.filter((name, index) => activityNames.indexOf(name) !== index),
  );
  const stateOf = (item: MemberItem) => item.answer ?? "unanswered";
  const inActivities = (item: MemberItem) => isChosen(activities, String(item.activityId));
  // Activity and answer look at the same cells, so "Saturday lunch" and "No" finds its noes.
  const rsvpFacets: Facet<AskedPerson>[] = [
    ...personFacets,
    {
      id: "activity",
      label: t("activity"),
      icon: CalendarDotsIcon,
      chosen: activities,
      onChange: setActivities,
      optionsOf: (person) =>
        person.items
          .filter((item) => isChosen(answers, stateOf(item)))
          .map((item) => ({
            value: String(item.activityId),
            label: repeatedNames.has(item.name)
              ? `${item.name}, ${rsvpWhen(item, language)}`
              : item.name,
          })),
      order: allActivities.map(({ item }) => String(item.activityId)),
    },
    {
      id: "answer",
      label: t("rsvpAnswerFilter"),
      icon: ChatCircleIcon,
      chosen: answers,
      onChange: setAnswers,
      optionsOf: (person) =>
        [...new Set(person.items.filter(inActivities).map(stateOf))].map((state) => ({
          value: state,
          label: t(ANSWER_STATES[state].label),
          tone: ANSWER_STATES[state].tone,
        })),
      order: ANSWER_ORDER,
    },
  ];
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
  const dietFacets = [...personFacets, dietFacet];

  const asked = searchPeople(rsvps.data?.people ?? [], query, (person) =>
    [memberName(person), groupNames(person.enterprises)].join(" "),
  );
  const restricted = searchPeople(diets.data?.entries ?? [], query, (entry) =>
    [
      memberName(entry),
      groupNames(entry.enterprises),
      entry.notes,
      ...entry.intolerances.map((item) => dietLabel(item.label, language)),
    ].join(" "),
  );
  const isRsvp = view === "rsvp";
  const filters = isRsvp ? facetFilters(asked, rsvpFacets) : facetFilters(restricted, dietFacets);
  const shownAsked = applyFacets(asked, rsvpFacets).map((person) => ({
    ...person,
    items: person.items.filter(inActivities),
  }));
  const shownRestricted = applyFacets(restricted, dietFacets);
  const loaded = isRsvp ? rsvps.data !== null : diets.data !== null;
  const shownCount = isRsvp ? shownAsked.length : shownRestricted.length;
  const filtered =
    query.trim() !== "" ||
    filters.some((filter) => filter.type === "multiple" && filter.value.length > 0);
  const clear = () => {
    setQuery("");
    for (const reset of [
      setRoles,
      setCompanies,
      ...(isRsvp ? [setActivities, setAnswers] : [setChosenDiets]),
    ])
      reset([]);
  };
  // Any change of filter starts again from the first page.
  const pageKey = JSON.stringify([query, roles, companies, activities, answers, chosenDiets]);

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
        <PendingList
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
            <AskedSheet
              key={pageKey}
              people={shownAsked}
              summaries={rsvps.data?.activities ?? []}
              everyone={!filtered}
            />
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

function AskedSheet({
  people,
  summaries,
  everyone,
}: {
  people: AskedPerson[];
  summaries: AskedPeople["activities"];
  everyone: boolean;
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const asked = askedActivities(people);
  const activities = everyone
    ? [...asked, ...activitiesAskingNobody(summaries, asked, language)].sort((a, b) =>
        a.item.startsAt.localeCompare(b.item.startsAt),
      )
    : asked;
  if (activities.length === 0) return <EmptyState title={t("rsvpNoAskedActivities")} />;
  const columns: Column<AskedPerson>[] = [
    {
      id: "person",
      header: t("columnPerson"),
      footer: t("sponsorRsvpTotal"),
      headerClassName: cn(STICKY, "min-w-36 bg-muted py-2 pl-4 align-bottom md:w-64 md:min-w-56"),
      className: cn(STICKY, "h-14 whitespace-normal py-2 pl-4 font-medium"),
      cell: (person) => (
        <PersonCell
          member={person}
          description={[optionNames(roleOptions(person, t)), groupNames(person.enterprises)]
            .filter(Boolean)
            .join(", ")}
        />
      ),
    },
    ...activities.map(({ item, totals }) => ({
      id: String(item.activityId),
      header: (
        <div className="flex items-end">
          <div className="min-w-0">
            <ActivityName item={item} />
          </div>
          <AttendingDiets
            activity={summaries.find((summary) => summary.activityId === item.activityId)}
          />
        </div>
      ),
      footer: <CompactTotals totals={totals} />,
      headerClassName: "h-auto min-w-36 whitespace-normal py-2 align-bottom",
      cell: (person: AskedPerson) => <AnswerCell member={person} activityId={item.activityId} />,
    })),
  ];
  return (
    <DataTable
      grid="rsvp"
      columns={columns}
      data={ownFirst(people, me?.id)}
      getRowId={(person) => String(person.userId)}
      pageSize={PEOPLE_PER_PAGE}
    />
  );
}
