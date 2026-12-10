import { SSE_TOPICS } from "@hackos/shared/events";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { useChallengeCompanies } from "@/components/challenge-rows";
import { FilterMenu, type FilterMenuProps } from "@/components/filter-menu";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EntryBackToolbar } from "@/components/header-back-button";
import {
  ActionButton,
  EmptyState,
  LegacyBackButton,
  LegacyScreenHeader,
  Separator,
} from "@/components/native-ui";
import { SectionTitle } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectCover } from "@/components/project-cover";
import { ProjectDetailScreen } from "@/components/project-detail-screen";
import {
  firstPhotoUri,
  ProjectRow,
  ProjectRowsSkeleton,
  ProjectThumb,
} from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView } from "@/components/symbol";
import { ApiError, apiFetch } from "@/lib/api";
import { formatEventTime } from "@/lib/event-time";
import { useBookCrease } from "@/lib/fold-region";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { safeBack } from "@/lib/navigation";
import { resolveListPaneWidth } from "@/lib/pane-width";
import {
  fetchChallengeCatalogue,
  type GalleryPage,
  mergeProjects,
  type NativeProject,
} from "@/lib/projects";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useAnimatedPaneWidth } from "@/lib/use-animated-pane-width";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { listDetailLayout } from "@/lib/window-size";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** H18: a gallery that is not open yet is a date, not a permission error. */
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

function groupByChallenge(projects: NativeProject[], group: boolean) {
  if (!group) return [{ key: "all", challenge: null, items: projects }];
  const order: number[] = [];
  const byChallenge = new Map<number, { title: string; items: NativeProject[] }>();
  const loose: NativeProject[] = [];
  for (const project of projects) {
    const first = project.challenges[0];
    if (!first) {
      loose.push(project);
      continue;
    }
    const entry = byChallenge.get(first.id) ?? { title: first.title, items: [] };
    if (!byChallenge.has(first.id)) order.push(first.id);
    entry.items.push(project);
    byChallenge.set(first.id, entry);
  }
  return [
    ...order.map((id) => ({
      key: String(id),
      challenge: { id, title: byChallenge.get(id)?.title ?? "" },
      items: byChallenge.get(id)?.items ?? [],
    })),
    ...(loose.length ? [{ key: "loose", challenge: null, items: loose }] : []),
  ];
}

/** A large cover in the featured row: the project's face, its name and what it won. */
function FeaturedCard({
  project,
  onOpen,
}: {
  project: NativeProject;
  onOpen: (id: number) => void;
}) {
  const win = project.winners?.[0];
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={[project.name, win?.challengeTitle].filter(Boolean).join(", ")}
      onPress={() => onOpen(project.id)}
      style={{ gap: space.xs, width: 220 }}
    >
      <ProjectCover
        name={project.name}
        seed={project.challenges[0]?.title}
        uri={firstPhotoUri(project.files)}
        width={220}
        height={132}
      />
      <Text numberOfLines={1} style={[type.headline, { color: colors.label }]}>
        {project.name}
      </Text>
      {win?.challengeTitle ? (
        <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
          <SymbolView name="trophy.fill" size={12} tintColor={colors.accent} accessible={false} />
          <Text
            numberOfLines={1}
            style={[type.footnote, { color: colors.secondaryLabel, flexShrink: 1 }]}
          >
            {win.challengeTitle}
          </Text>
        </View>
      ) : null}
    </PressableFeedback>
  );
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
  const { t } = useLocale();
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
            badge={
              project.winners?.length ? { label: t("projectShortWon"), tone: "accent" } : undefined
            }
          />
        }
        subtitle={project.challenges.map((challenge) => challenge.title).join(", ") || undefined}
        onPress={() => onOpen(project.id)}
      />
    </View>
  );
});

/** A visit this recent is shown as is; leaving and coming back must not refetch. */
const FRESH_MS = 30_000;
/** Backup poll, only while a gallery stream is disconnected. */
const POLL_MS = 60_000;

/**
 * H18: audience and publication policy remain entirely server-owned, so the
 * snapshot lives in memory only (never persisted) and is keyed by account.
 */
const snapshots = new Map<string, GallerySnapshot>();

/** Drops every remembered result (tests; the cache is otherwise per account and filter). */
export function clearGallerySnapshots() {
  snapshots.clear();
}

/** H18: audience and publication policy remain entirely server-owned; no persistent gallery cache. */
export function ProjectGalleryScreen() {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const router = useRouter();
  const navigation = useNavigation();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const androidTopInset = useAndroidTopInset();
  const params = useLocalSearchParams<{ challengeId?: string }>();
  const [challengeIds, setChallengeIds] = useState<number[]>(
    params.challengeId ? [Number(params.challengeId)] : [],
  );
  const [challenges, setChallenges] = useState<{ id: number; title: string }[]>([]);
  const snapshotKey = `${me?.id ?? "anonymous"}|${search.trim()}|${challengeIds.join(",")}`;
  const snapshotKeyRef = useRef(snapshotKey);
  const initial = snapshots.get(snapshotKey);
  const [projects, setProjects] = useState<NativeProject[]>(initial?.projects ?? []);
  const [page, setPage] = useState(initial?.page ?? 1);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [loaded, setLoaded] = useState(initial?.loaded ?? 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const generation = useRef(0);
  const glassAvailable = isRealLiquidGlassAvailable();
  const filterItems: FilterMenuProps["items"] = [
    ...challenges.map((item) => ({
      id: String(item.id),
      label: item.title,
      selected: challengeIds.includes(item.id),
    })),
    ...(challengeIds.length > 0
      ? [{ id: "all", label: t("projectAllChallenges"), selected: false }]
      : []),
  ];
  const selectChallenge = (id: string) =>
    setChallengeIds((current) =>
      id === "all"
        ? []
        : current.includes(Number(id))
          ? current.filter((value) => value !== Number(id))
          : [...current, Number(id)],
    );
  const filter = (
    <FilterMenu
      accessibilityLabel={t("projectChallenges")}
      active={challengeIds.length > 0}
      items={filterItems}
      onSelect={selectChallenge}
    />
  );

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const crease = useBookCrease();
  const paneLayout = listDetailLayout(windowWidth, windowHeight, Platform.OS, crease);
  const twoPane = paneLayout.enabled;
  const listWidth = resolveListPaneWidth(windowWidth, paneLayout, crease);
  const listPaneStyle = useAnimatedPaneWidth(listWidth);
  const readable = useParticipantLayout("list");
  useLayoutEffect(() => {
    // Android draws its own header (same as Schedule and the People finder) below.
    if (Platform.OS === "android") {
      navigation.setOptions({ headerShown: false });
      return;
    }
    navigation.setOptions({
      // The same large title as the other pushed pages (Statistics, Storage); the soft scroll
      // edge lets the list pass under the bar with UIKit's blur instead of a hard cut.
      title: t("gallery"),
      headerShown: true,
      headerLargeTitle: Platform.OS === "ios",
      headerBlurEffect: "none",
      // Android has no large-title bar or content inset: a transparent header there floats over the list.
      headerTransparent: Platform.OS === "ios",
      headerStyle: Platform.OS === "ios" ? undefined : { backgroundColor: colors.background },
      scrollEdgeEffects: { top: "soft" },
      headerLargeTitleShadowVisible: false,
      headerShadowVisible: false,
      headerRight: glassAvailable ? undefined : () => filter,
      headerSearchBarOptions: {
        placeholder: t("projectSearch"),
        autoCapitalize: "none",
        hideWhenScrolling: false,
        allowToolbarIntegration: false,
        placement: "integratedButton" as const,
        ...searchBarTextHandlers(setSearch),
      },
    });
  });
  const load = useCallback(
    async (nextPage = 1, quiet = false) => {
      const request = ++generation.current;
      const key = snapshotKey;
      snapshotKeyRef.current = key;
      if (!quiet) setLoading(true);
      setError(null);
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
        setPage(lastPage);
        setTotal(latestTotal);
      } catch (cause) {
        if (request !== generation.current) return;
        setError(cause as Error);
        // A policy change withdraws data; transport failures keep the rendered pages.
        if (cause instanceof ApiError && cause.status === 403) {
          setProjects([]);
          snapshots.delete(key);
        }
      } finally {
        if (request === generation.current) setLoading(false);
      }
    },
    [search, challengeIds, snapshotKey],
  );
  useEffect(() => {
    void fetchChallengeCatalogue(language)
      .then(setChallenges)
      .catch(() => {});
  }, [language]);
  // A new filter swaps in its remembered result at once, or empties until it loads.
  useEffect(() => {
    if (snapshotKeyRef.current === snapshotKey) return;
    snapshotKeyRef.current = snapshotKey;
    const known = snapshots.get(snapshotKey);
    setProjects(known?.projects ?? []);
    setPage(known?.page ?? 1);
    setTotal(known?.total ?? 0);
    setLoaded(known?.loaded ?? 0);
  }, [snapshotKey]);
  const refreshQuietly = useCallback(() => {
    void load(1, true);
    void fetchChallengeCatalogue(language)
      .then(setChallenges)
      .catch(() => {});
  }, [load, language]);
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
  // An expanded window shows the project beside the list instead of pushing a route.
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const openProject = useCallback(
    (id: number) =>
      twoPane
        ? setSelectedId(id)
        : router.push({ pathname: "/projects/[id]", params: { id: String(id), gallery: "1" } }),
    [router, twoPane],
  );
  const closed = galleryClosedNotice(error, t, language);
  // Unfiltered, the page is discovery: winners first, then one section per challenge.
  const unfiltered = !search.trim() && challengeIds.length === 0;
  const winners = unfiltered ? projects.filter((project) => project.winners?.length) : [];
  const sections = groupByChallenge(projects, unfiltered);
  const showDetailPane = twoPane && projects.length > 0;
  const { companies } = useChallengeCompanies(
    projects.flatMap((project) => project.challenges.slice(0, 1).map((challenge) => challenge.id)),
  );
  const empty = !loading && projects.length === 0;
  return (
    <>
      <EntryBackToolbar fallback="/(tabs)/queue" />
      {Platform.OS === "android" ? (
        <LegacyScreenHeader
          actions={filter}
          cancelLabel={t("cancel")}
          leading={<LegacyBackButton onPress={() => safeBack(router, "/(tabs)/queue")} />}
          onCloseSearch={() => {
            setSearchOpen(false);
            setSearch("");
          }}
          onOpenSearch={() => setSearchOpen(true)}
          onSearchQueryChange={setSearch}
          searchLabel={t("projectSearch")}
          searchOpen={searchOpen}
          searchPlaceholder={t("projectSearch")}
          searchQuery={search}
          title={t("gallery")}
          topInset={androidTopInset}
        />
      ) : null}
      {glassAvailable ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.View hidesSharedBackground>{filter}</Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}
      <View style={{ flex: 1, flexDirection: "row" }}>
        <Animated.View
          style={[{ flex: showDetailPane ? 0 : 1 }, showDetailPane ? listPaneStyle : null]}
        >
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingVertical: 16,
              // Beside a detail, the pane is the column; alone, the readable column.
              ...(showDetailPane ? { paddingHorizontal: 16 } : readable.content),
              gap: 20,
              paddingBottom: empty ? 96 : 32,
              flexGrow: 1,
              // Center an empty state; a status notice stays at the top under the title.
              justifyContent: empty && !error ? "center" : undefined,
            }}
          >
            {closed ? (
              <EmptyState icon="clock" title={closed} />
            ) : error ? (
              <RequestFeedback
                error={error}
                onRetry={
                  error instanceof ApiError && error.status === 403 ? undefined : () => void load()
                }
              />
            ) : null}
            {!loading && !error && projects.length === 0 ? (
              <EmptyState
                icon="hammer"
                title={t(
                  search.trim() || challengeIds.length > 0
                    ? "scannerNoResults"
                    : "projectNoGallery",
                )}
              />
            ) : null}
            {winners.length > 0 ? (
              <View style={{ gap: space.sm }}>
                <SectionTitle>{t("galleryWinners")}</SectionTitle>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: space.md }}
                >
                  {winners.map((project) => (
                    <FeaturedCard key={project.id} project={project} onOpen={openProject} />
                  ))}
                </ScrollView>
              </View>
            ) : null}
            {sections.map((section) => (
              <View key={section.key} style={{ gap: space.xs }}>
                {section.challenge ? (
                  <PressableFeedback
                    feedback="opacity"
                    accessibilityRole="button"
                    accessibilityLabel={section.challenge.title}
                    onPress={() => setChallengeIds([section.challenge.id])}
                    style={{
                      alignItems: "center",
                      flexDirection: "row",
                      gap: space.xs,
                      minHeight: MIN_TARGET,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={[type.title3, { color: colors.label, flexShrink: 1 }]}
                    >
                      {section.challenge.title}
                    </Text>
                    <SymbolView
                      accessible={false}
                      name="chevron.right"
                      size={14}
                      weight="semibold"
                      tintColor={colors.secondaryLabel}
                    />
                  </PressableFeedback>
                ) : null}
                <View>
                  {section.items.map((project, index) => (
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
              </View>
            ))}
            {loading && projects.length === 0 && !error ? (
              <ProjectRowsSkeleton />
            ) : loading ? (
              <RequestFeedback loading compact />
            ) : null}
            {loaded < total ? (
              <ActionButton
                label={t("projectMore")}
                disabled={loading}
                onPress={() => void load(page + 1)}
              />
            ) : null}
          </ScrollView>
        </Animated.View>
        {showDetailPane ? (
          <View
            style={{
              borderLeftColor: colors.separator,
              borderLeftWidth: StyleSheet.hairlineWidth,
              flex: 1,
              // The crease stays page colour; the hairline and the detail start after it.
              marginLeft: paneLayout.gutter,
            }}
          >
            {selectedId !== null ? (
              <ProjectDetailScreen embedded gallery="1" id={String(selectedId)} />
            ) : (
              <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>
                <EmptyState icon="hammer" title={t("gallery")} />
              </View>
            )}
          </View>
        ) : null}
      </View>
    </>
  );
}
