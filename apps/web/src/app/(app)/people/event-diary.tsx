"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useHeldList } from "@/hooks/use-held-list";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiErrorText } from "@/lib/api-error-text";
import { DIARY_KEY, fetchDiary } from "@/lib/diary";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { writeServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { CompanyCollection } from "./company-collection";
import {
  ContactNote,
  type DiaryEntry,
  FavouritesToggle,
  hasContactNote,
  PersonActions,
  useDiaryMutations,
} from "./diary-actions";
import {
  PersonMobileRow,
  type PersonRowModel,
  personColumns,
  personHref,
  useChallengeNames,
} from "./person-row";

export type { SponsorCard } from "@/lib/sponsor-collection";
export type { DiaryEntry } from "./diary-actions";

/** Matches the API's order: favorites first, then newest. */
function sortEntries(entries: DiaryEntry[]): DiaryEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(b.starred) - Number(a.starred) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id - a.id,
  );
}

function searchText(entry: DiaryEntry): string {
  const person = entry.person;
  return normalizeSearchText(
    [
      person?.displayName,
      person?.headline,
      ...(person?.projects.map((project) => project.name) ?? []),
      person?.locationNote,
      ...(person?.challenges.map((challenge) => challenge.name) ?? []),
      entry.note,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

/** #935: People are contacts saved by scanning; there is no browsable directory. */
export function EventDiary() {
  const { t } = useLocale();
  const { isPureApplicant } = useSessionContext();
  if (isPureApplicant) return <AccessDenied ask={t("diaryAccessDeniedDesc")} />;
  return <DiaryPage />;
}

type DiaryView = "people" | "companies";

const VIEWS: DiaryView[] = ["people", "companies"];

type PeopleRow = PersonRowModel & { entry: DiaryEntry };

function DiaryPage() {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const { tab, setTab } = useUrlTab<DiaryView>({ values: VIEWS, defaultValue: "people" });
  const { nameOf } = useChallengeNames();

  const { data, error, stale, staleError, refetch } = useLiveQuery(
    fetchDiary<DiaryEntry>,
    domainScope(SSE_TOPICS.DIRECTORY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: DIARY_KEY },
  );
  const entries = data?.items ?? null;
  // A failed refresh keeps what is shown; only a failed first read blocks the table.
  const loadError =
    entries === null && error ? apiErrorText(error, t, t("diaryCouldNotLoad")) : null;
  const load = useCallback(() => refetch(), [refetch]);

  const [search, setSearch] = useState("");
  const [favouritesOnly, setFavouritesOnly] = useState(false);

  // Local edits go to the shared diary value so the person page and the next mount agree.
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  const replaceEntry = useCallback((next: DiaryEntry) => {
    const current = entriesRef.current ?? [];
    writeServerState(DIARY_KEY, {
      items: sortEntries([...current.filter((entry) => entry.id !== next.id), next]),
    });
  }, []);
  const removeEntry = useCallback((id: number) => {
    const current = entriesRef.current ?? [];
    writeServerState(DIARY_KEY, { items: current.filter((item) => item.id !== id) });
  }, []);
  const { handlers, dialogs } = useDiaryMutations({
    onReplace: replaceEntry,
    onRemoved: removeEntry,
  });

  const people = useMemo(
    () => (entries ?? []).filter((entry) => entry.kind === "person"),
    [entries],
  );

  const columns = useMemo(() => personColumns<PeopleRow>(t, nameOf), [t, nameOf]);
  const needle = normalizeSearchText(search);
  // H55: unstarring under "favourites" keeps the person until the filter changes.
  const held = useHeldList(
    people.filter(
      (entry) =>
        // A note being written stays on screen, so filtering never drops its draft.
        handlers.editingNotes.has(entry.id) ||
        ((!favouritesOnly || entry.starred) && (!needle || searchText(entry).includes(needle))),
    ),
    (entry) => entry.id,
    { scope: JSON.stringify([needle, favouritesOnly]), source: people },
  );
  const rows = useMemo<PeopleRow[]>(
    () =>
      held.items.map((entry) => {
        const name = entry.person?.displayName ?? t("diaryPersonUnavailable");
        return {
          key: String(entry.id),
          entry,
          person: entry.person,
          note: hasContactNote(entry, handlers) ? (
            <ContactNote mark={entry} handlers={handlers} clamp />
          ) : null,
          actions: <PersonActions name={name} mark={entry} handlers={handlers} />,
        };
      }),
    [held.items, handlers, t],
  );
  const filtering = needle.length > 0 || favouritesOnly;

  const peopleView = (
    <div className="space-y-4">
      {people.length > 0 && (
        <ListToolbar
          search={{
            id: "diary-search",
            label: t("searchPeople"),
            value: search,
            onValueChange: setSearch,
          }}
          actions={
            <FavouritesToggle
              pressed={favouritesOnly}
              onPressedChange={setFavouritesOnly}
              compact={isMobile}
            />
          }
        />
      )}
      {stale && <StaleDataNotice error={staleError} onRetry={load} />}
      <DataTable
        label={t("diaryPeopleTab")}
        columns={columns}
        data={rows}
        getRowId={(row) => row.key}
        // The first cell sits inside the row's link, which cannot hold a form.
        getRowHref={(row) => (handlers.editingNotes.has(row.entry.id) ? null : personHref(row))}
        renderMobileRow={(row) => <PersonMobileRow row={row} t={t} nameOf={nameOf} />}
        loading={entries === null && !loadError}
        error={
          loadError ? { title: t("diaryCouldNotLoad"), cause: error, onRetry: load } : undefined
        }
        empty={{ title: t("diaryEmpty"), description: t("diaryEmptyDescription"), art: "contacts" }}
        filteredEmpty={{
          active: filtering,
          onClear: () => {
            setSearch("");
            setFavouritesOnly(false);
          },
        }}
      />
    </div>
  );

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageLayout width="workspace">
        <PageHeader
          title={t("diary")}
          nav={
            <UnderlineNav
              label={t("diary")}
              value={tab}
              onValueChange={setTab}
              items={[
                { value: "people", label: t("diaryPeopleTab") },
                { value: "companies", label: t("diaryCompaniesTab") },
              ]}
            />
          }
        />
        <TabsContent value="people">{peopleView}</TabsContent>
        <TabsContent value="companies">
          <CompanyCollection />
        </TabsContent>
        {dialogs}
      </PageLayout>
    </Tabs>
  );
}
