import { SSE_TOPICS } from "@hackos/shared/events";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ScrollView, useColorScheme, View } from "react-native";
import { useChallengeCompanies } from "@/components/challenge-rows";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import type { HeaderFilter } from "@/components/header-actions";
import { ImageStrip } from "@/components/image-strip";
import { ListFooter } from "@/components/list-footer";
import { EmptyState, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { SectionTitle } from "@/components/page-section";
import { PaneNativeStack } from "@/components/pane-native-stack";
import { ProjectDetailScreen } from "@/components/project-detail-screen";
import { ProjectRow, ProjectRowsSkeleton, ProjectThumb } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useScrollBleed } from "@/components/side-bleed";
import { TitledPage } from "@/components/titled-page";
import { TwoPane, useTwoPane } from "@/components/two-pane";
import { useWinnerCardWidth, WinnerCard } from "@/components/winner-card";
import { ApiError, apiFetch } from "@/lib/api";
import { formatEventTime } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { filterBarItems } from "@/lib/pane-header-items";
import {
  fetchChallengeCatalogue,
  type GalleryPage,
  mergeProjects,
  type NativeProject,
  winsOf,
} from "@/lib/projects";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { toError } from "@/lib/to-error";
import { useEndReached } from "@/lib/use-infinite-list";
import { useRead } from "@/lib/use-read";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { space } from "@/theme";
import { isIPadAppOnMac } from "@/theme/apple-platform";

/** H18: not open yet is a date, not a permission error. */
export function galleryClosedNotice(
  error: Error | null,
  t: ReturnType<typeof useLocale>["t"],
  language: ReturnType<typeof useLocale>["language"],
) {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  const details = error.details as { reason?: string; opensAt?: string | null } | undefined;
  if (!details?.reason?.startsWith("gallery_")) return null;
  if (details.reason !== "gallery_closed" || !details.opensAt) return t("galleryNotOpen");
  return t("galleryOpensOn", {
    date: formatEventTime(details.opensAt, language, { dateStyle: "long", timeStyle: "short" }),
  });
}

interface GallerySnapshot {
  projects: NativeProject[];
  page: number;
  total: number;
  loaded: number;
  at: number;
}

const GalleryRow = memo(function GalleryRow({
  project,
  sponsor,
  separated,
  onOpen,
}: {
  project: NativeProject;
  sponsor?: { logoUrl: string | null; logoNegativeUrl?: string | null } | null;
  separated: boolean;
  onOpen: (id: number) => void;
}) {
  useColorScheme();
  const { t } = useLocale();
  const wins = winsOf(project);
  const won = wins.length > 0;
  const titles = won
    ? wins.map((item) => item.challengeTitle)
    : project.challenges.map((challenge) => challenge.title);
  return (
    <View>
      {separated ? <Separator inset={72 + space.md} /> : null}
      <ProjectRow
        name={project.name}
        leading={
          <ProjectThumb
            name={project.name}
            challengeTitle={project.challenges[0]?.title}
            files={project.files}
            sponsor={sponsor}
            won={won}
          />
        }
        label={won ? t("projectWinner") : undefined}
        subtitle={titles.filter(Boolean).join(", ") || undefined}
        subtitleTone={won ? "gold" : undefined}
        onPress={() => onOpen(project.id)}
      />
    </View>
  );
});

const FRESH_MS = 30_000;
const POLL_MS = 60_000;

/**
 * H18: audience and publication policy are server-owned, so the snapshot is memory-only, keyed by
 * account.
 */
const snapshots = new Map<string, GallerySnapshot>();

export function clearGallerySnapshots() {
  snapshots.clear();
}

/** H18: no persistent gallery cache. */
export function ProjectGalleryScreen() {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const params = useLocalSearchParams<{ challengeId?: string }>();
  const [challengeIds, setChallengeIds] = useState<number[]>(
    params.challengeId ? [Number(params.challengeId)] : [],
  );
  const [challenges, setChallenges] = useState<{ id: number; title: string }[]>([]);
  const snapshotKey = `${me?.id ?? "anonymous"}|${search.trim()}|${challengeIds.join(",")}`;
  const snapshotKeyRef = useRef(snapshotKey);
  const initial = snapshots.get(snapshotKey);
  const [projects, setProjects] = useState<NativeProject[]>(initial?.projects ?? []);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [loaded, setLoaded] = useState(initial?.loaded ?? 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [moreError, setMoreError] = useState<Error | null>(null);
  const appending = useRef(false);
  const generation = useRef(0);
  const filter = useMemo<HeaderFilter["filter"]>(
    () => ({
      accessibilityLabel: t("projectChallenges"),
      active: challengeIds.length > 0,
      items: [
        ...(challengeIds.length > 0
          ? [{ id: "all", label: t("scheduleFilterClear"), selected: false }]
          : []),
        ...challenges.map((item) => ({
          id: String(item.id),
          label: item.title,
          selected: challengeIds.includes(item.id),
        })),
      ],
      onSelect: (id) =>
        setChallengeIds((current) =>
          id === "all"
            ? []
            : current.includes(Number(id))
              ? current.filter((value) => value !== Number(id))
              : [...current, Number(id)],
        ),
    }),
    [challengeIds, challenges, t],
  );
  const listOptions = useMemo(() => fixedScrollHeaderOptions(t("gallery")), [t]);
  const paneItems = useMemo(() => filterBarItems(filter), [filter]);

  const panes = useTwoPane({ nativeBars: isRealLiquidGlassAvailable() && !isIPadAppOnMac() });
  const twoPane = panes.enabled;
  const load = useCallback(
    async (nextPage = 1, quiet = false) => {
      const request = ++generation.current;
      const key = snapshotKey;
      snapshotKeyRef.current = key;
      if (!quiet) setLoading(true);
      setError(null);
      setMoreError(null);
      appending.current = nextPage > 1;
      try {
        const fetchPage = async (pageNumber: number) => {
          const query = new URLSearchParams({
            page: String(pageNumber),
            pageSize: "20",
            search: search.trim(),
          });
          // The API filters by one challenge; several are matched here against each project's own list.
          if (challengeIds.length === 1) query.set("challengeId", String(challengeIds[0]));
          const result = await apiFetch<GalleryPage>(`/api/public/projects?${query}`);
          const items =
            challengeIds.length > 1
              ? result.items.filter((item) =>
                  item.challenges.some((challenge) => challengeIds.includes(challenge.id)),
                )
              : result.items;
          return { items, count: result.items.length, total: result.total };
        };
        const previous = snapshots.get(key);
        // A quiet refresh re-reads every page already shown, so it never drops loaded rows.
        const pageNumbers =
          quiet && nextPage === 1
            ? Array.from({ length: previous?.page ?? 1 }, (_, index) => index + 1)
            : [nextPage];
        let fetched: NativeProject[] = [];
        let fetchedCount = 0;
        let latestTotal = 0;
        for (const pageNumber of pageNumbers) {
          const result = await fetchPage(pageNumber);
          if (request !== generation.current) return;
          fetched = [...fetched, ...result.items];
          fetchedCount += result.count;
          latestTotal = result.total;
        }
        const lastPage = pageNumbers[pageNumbers.length - 1] ?? nextPage;
        const append = nextPage > 1;
        const nextProjects = append ? [...(previous?.projects ?? []), ...fetched] : fetched;
        const nextLoaded = (append ? (previous?.loaded ?? 0) : 0) + fetchedCount;
        snapshots.set(key, {
          projects: nextProjects,
          page: lastPage,
          total: latestTotal,
          loaded: nextLoaded,
          at: Date.now(),
        });
        setProjects((current) => mergeProjects(current, nextProjects));
        setLoaded(nextLoaded);
        setTotal(latestTotal);
      } catch (cause) {
        if (request !== generation.current) return;
        (nextPage > 1 ? setMoreError : setError)(toError(cause));
        // A policy change withdraws data; transport failures keep the rendered pages.
        if (cause instanceof ApiError && cause.status === 403) {
          setProjects([]);
          snapshots.delete(key);
        }
      } finally {
        if (request === generation.current) {
          appending.current = false;
          setLoading(false);
        }
      }
    },
    [search, challengeIds, snapshotKey],
  );
  const hasMore = loaded < total;
  const loadMore = useCallback(() => {
    // Read from the snapshot: right after a new filter the state still counts the previous one.
    const known = snapshots.get(snapshotKey);
    if (known && known.loaded < known.total && !appending.current) void load(known.page + 1);
  }, [load, snapshotKey]);
  /** A failed page waits for Retry instead of loading again on the next scroll. */
  const end = useEndReached(moreError ? undefined : loadMore);
  // Several challenges are matched here, so a whole page can match nothing and never move the end.
  useEffect(() => {
    void loaded;
    if (challengeIds.length > 1 && !loading && !moreError) loadMore();
  }, [challengeIds.length, loaded, loading, moreError, loadMore]);
  const readChallenges = useCallback(() => fetchChallengeCatalogue(language), [language]);
  const catalogue = useRead(readChallenges, setChallenges);
  // A new filter swaps in its remembered result at once, or empties until it loads.
  useEffect(() => {
    if (snapshotKeyRef.current === snapshotKey) return;
    snapshotKeyRef.current = snapshotKey;
    const known = snapshots.get(snapshotKey);
    setProjects(known?.projects ?? []);
    setTotal(known?.total ?? 0);
    setLoaded(known?.loaded ?? 0);
  }, [snapshotKey]);
  const refreshQuietly = useCallback(() => {
    void load(1, true);
    void catalogue.retry();
  }, [load, catalogue.retry]);
  const streamDown = useStreamRefresh(refreshQuietly, {
    publicContent: true,
    domains: [SSE_TOPICS.PROJECTS, SSE_TOPICS.DIRECTORY],
  });
  useFocusEffect(
    useCallback(() => {
      const known = snapshots.get(snapshotKey);
      const fresh = known !== undefined && Date.now() - known.at < FRESH_MS;
      const timer = fresh
        ? undefined
        : setTimeout(() => {
            void load(1, known !== undefined);
          }, 250);
      // Backup only while a stream is down; connected streams drive every refresh.
      const poll = setInterval(() => {
        if (snapshots.has(snapshotKey) && streamDown()) void load(1, true);
      }, POLL_MS);
      return () => {
        clearTimeout(timer);
        clearInterval(poll);
      };
    }, [load, snapshotKey, streamDown]),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const openProject = useCallback(
    (id: number) =>
      twoPane
        ? setSelectedId(id)
        : router.push({ pathname: "/projects/[id]", params: { id: String(id), gallery: "1" } }),
    [router, twoPane],
  );
  const closed = galleryClosedNotice(error, t, language);
  const winnerWidth = useWinnerCardWidth();
  const unfiltered = !search.trim() && challengeIds.length === 0;
  const winners = unfiltered ? projects.filter((project) => project.winners?.length) : [];
  const filtered = !unfiltered;
  // A search that finds nothing keeps both panes: its field stands in the bar of the list.
  const showDetailPane = twoPane && (projects.length > 0 || filtered);
  const nativePane = showDetailPane && panes.native;
  const navigation = useNavigation();
  useLayoutEffect(() => {
    // Options merge: what the page set on the route must not stay over the bar of its pane.
    if (nativePane)
      navigation.setOptions({ headerSearchBarOptions: undefined, headerShown: false });
  }, [navigation, nativePane]);
  const bleed = useScrollBleed();
  const { companies } = useChallengeCompanies(
    projects.flatMap((project) => project.challenges.slice(0, 1).map((challenge) => challenge.id)),
  );
  const empty = !loading && !hasMore && projects.length === 0;
  return (
    <TwoPane
      layout={{ ...panes, enabled: showDetailPane }}
      placeholder={{ icon: "hammer", art: "build", title: t("galleryChooseProject") }}
      detail={
        selectedId !== null ? (
          <ProjectDetailScreen embedded gallery="1" id={String(selectedId)} />
        ) : null
      }
    >
      <PaneNativeStack enabled={nativePane} rootOptions={listOptions}>
        <TitledPage
          title={t("gallery")}
          back="/(tabs)/queue"
          pane={showDetailPane ? panes.pane : undefined}
          paneItems={paneItems}
          onRefresh={() => Promise.all([load(1, true), catalogue.retry()])}
          actions={[{ filter }]}
          search={{
            label: t("projectSearch"),
            placeholder: t("projectSearch"),
            query: search,
            onChange: setSearch,
          }}
        >
          {({ column, contentStyle, scroll, title }) => (
            <ScrollView
              testID="gallery-list"
              {...scroll}
              onScroll={(event) => {
                scroll.onScroll?.(event);
                end.onScroll(event);
              }}
              onContentSizeChange={end.onContentSizeChange}
              onLayout={end.onLayout}
              style={[scroll.style, showDetailPane ? null : bleed.scroll]}
              contentContainerStyle={{
                ...contentStyle,
                ...(showDetailPane ? null : bleed.column(column.content)),
                gap: space.xl,
              }}
            >
              {title}
              {catalogue.error ? (
                <RequestFeedback error={catalogue.error} onRetry={catalogue.retry} />
              ) : null}
              {error && !closed ? (
                <RequestFeedback error={error} onRetry={() => void load()} />
              ) : null}
              {closed ? <EmptyState icon="clock" art="clock" title={closed} /> : null}
              {closed || error || !empty ? null : filtered ? (
                <NoResultsState
                  onClear={challengeIds.length > 0 ? () => setChallengeIds([]) : undefined}
                />
              ) : (
                <EmptyState icon="hammer" art="folder" title={t("projectNoProjects")} />
              )}
              {winners.length > 0 ? (
                <View style={{ gap: space.sm }}>
                  <SectionTitle>{t("galleryWinners")}</SectionTitle>
                  <ImageStrip
                    tileWidth={winnerWidth}
                    gap={space.md}
                    edge={showDetailPane ? column.content.paddingHorizontal : undefined}
                  >
                    {winners.map((project, index) => (
                      <WinnerCard
                        key={project.id}
                        project={project}
                        index={index}
                        onOpen={openProject}
                      />
                    ))}
                  </ImageStrip>
                </View>
              ) : null}
              {projects.length > 0 ? (
                <View>
                  {projects.map((project, index) => (
                    <GalleryRow
                      key={project.id}
                      project={project}
                      sponsor={
                        project.challenges[0] ? companies.get(project.challenges[0].id) : null
                      }
                      separated={index > 0}
                      onOpen={openProject}
                    />
                  ))}
                </View>
              ) : null}
              {loading && projects.length === 0 && !error ? <ProjectRowsSkeleton /> : null}
              <ListFooter
                loading={loading && projects.length > 0}
                error={moreError}
                onRetry={loadMore}
              />
            </ScrollView>
          )}
        </TitledPage>
      </PaneNativeStack>
    </TwoPane>
  );
}
