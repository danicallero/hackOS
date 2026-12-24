import { projectCreationHold } from "@hackos/shared/event-dates";
import { resolveRoom } from "@hackos/shared/localized-text";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { useChallengeCompanies } from "@/components/challenge-rows";
import { CoachMark, useCoachMark } from "@/components/coach-mark";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { QueueReveal } from "@/components/my-queue-screen";
import { EmptyState, LegacyHeaderIconButton, LegacyScreenHeader } from "@/components/native-ui";
import { NewProjectModal } from "@/components/new-project-screen";
import { PageRow, RowList } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import {
  PROJECT_TILE,
  ProjectRow,
  ProjectRowsSkeleton,
  ProjectThumb,
} from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useReveal } from "@/components/reveal-overlay";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { apiFetch } from "@/lib/api";
import { useBarTitleOptions } from "@/lib/bar-title";
import { hasOpenQueueEntry } from "@/lib/coach-mark";
import { formatEventTime } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { subscribeToCategory } from "@/lib/notification-events";
import {
  type NativeProject,
  type ProjectInvite,
  type ProjectQueueEntry,
  projectStateOf,
  queueBriefFor,
  queueListEntryOf,
  settleProjectDrafts,
} from "@/lib/projects";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useCachedApi } from "@/lib/use-cached-api";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, radius, space } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { SCREEN_TITLE } from "@/theme/screen-title";

function queueGroupNeedsAction(status: string) {
  return status === "called" || status === "in_room" || status === "presenting";
}

/** H19 */
function useCreationHoldText(held: boolean): string | null {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  // The dates describe the current edition only.
  const enabled = held && me?.edition?.isCurrent !== false;
  const fetchEvent = useCallback(
    () => apiFetch<Parameters<typeof projectCreationHold>[0]>("/api/public/event"),
    [],
  );
  const { data, error, load } = useCachedApi("public:event-dates", fetchEvent, { enabled });
  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);
  if (!held || (enabled && !data && !error)) return null;
  const hold = projectCreationHold(enabled ? data : null);
  if (hold.reason === "closed") return t("projectCreationClosed");
  if (hold.reason === "unavailable") return t("projectCreationUnavailable");
  return t("projectCreationOpensOn", {
    date: formatEventTime(hold.opensAt, language, { dateStyle: "long", timeStyle: "short" }),
  });
}

/** H19-H21 */
export function MyProjectsScreen() {
  const { t, language } = useLocale();
  const readable = useParticipantLayout("list");
  const router = useRouter();
  const navigation = useNavigation();
  const scrollRef = useRef<ScrollView>(null);
  const trueTop = useTrueTopScroll(scrollRef);
  const bottomInset = useRouterTabBarScrollBottomInset();
  const { me } = useMeContext();
  const cachePrefix = `user:${me?.id ?? "unknown"}`;
  const fetchProjects = useCallback(async () => {
    // H20: an editor closed a moment ago may still be saving its draft or name.
    await settleProjectDrafts();
    return apiFetch<{ projects: NativeProject[]; canCreate: boolean }>("/api/me/projects");
  }, []);
  const fetchInvites = useCallback(
    () => apiFetch<{ invites: ProjectInvite[] }>("/api/me/projects/invites"),
    [],
  );
  // Shares My queue's cache entry, so either screen warms the other offline.
  const fetchQueue = useCallback(async () => {
    const entries = await apiFetch<ProjectQueueEntry[]>("/api/queue/me");
    return Array.isArray(entries) ? entries : [];
  }, []);
  const options = { enabled: me !== null, backgroundRevalidationMs: 0, cacheFirst: true };
  const mine = useCachedApi(`${cachePrefix}:projects`, fetchProjects, options);
  const invitations = useCachedApi(`${cachePrefix}:project-invites`, fetchInvites, options);
  const entries = useCachedApi(`${cachePrefix}:queue`, fetchQueue, options);
  const loadMine = mine.load;
  const loadInvites = invitations.load;
  const loadQueue = entries.load;
  const load = useCallback(
    () => Promise.all([loadMine(), loadInvites(), loadQueue()]).then(() => undefined),
    [loadMine, loadInvites, loadQueue],
  );
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);
  const projects = mine.data?.projects ?? null;
  const canCreate = mine.data?.canCreate ?? false;
  const empty = projects?.length === 0 && !mine.error;
  const creationHold = useCreationHoldText(empty && !canCreate);
  const invites = invitations.data?.invites ?? [];
  const queue = entries.data ?? [];
  // A failed secondary read must not hide the participant's own projects.
  const error = mine.error ?? (projects ? (invitations.error ?? entries.error) : null);
  const staleSince = mine.staleSince;
  useFocusEffect(
    useCallback(() => {
      void load();
      return subscribeToCategory("queue", () => void load());
    }, [load]),
  );
  const glassAvailable = isRealLiquidGlassAvailable();
  const barTitle = useBarTitleOptions(t("projects"));
  const openInvites = useCallback(() => router.push("/queue/invites"), [router]);
  const openGallery = useCallback(() => router.push("/projects/gallery"), [router]);
  const [creating, setCreating] = useState(false);
  const queueReveal = useReveal(t("projectQueue"));
  const openQueue = queueReveal.show;
  const queueHint = useCoachMark({
    name: "projects-queue",
    userId: me?.id,
    // The projects decide whether "+" stands beside the queue button.
    enabled: !mine.loading && !creating && hasOpenQueueEntry(queue),
    anchor: queueReveal.anchor,
    barItemLabel: t("projectQueue"),
  });
  const { markSeen, putAway, whileFocused } = queueHint;
  useFocusEffect(whileFocused);
  // Opening My queue by any path means the hint did its job.
  useEffect(() => {
    if (queueReveal.open) markSeen();
  }, [queueReveal.open, markSeen]);
  // Pressing the tab again scrolls to the top without leaving the screen or touching its content.
  useEffect(() => {
    const stops: (() => void)[] = [];
    for (let level = navigation; level; level = level.getParent())
      stops.push(level.addListener("tabPress" as never, putAway));
    return () => {
      for (const stop of stops) stop();
    };
  }, [navigation, putAway]);
  const openNew = useCallback(() => {
    putAway();
    setCreating(true);
  }, [putAway]);
  const closeNew = useCallback(() => setCreating(false), []);
  const created = useCallback(
    (id: number) => {
      // H19: the creator's card is replaced by the project, so a dismissal never races the push.
      router.replace(`/projects/${id}`);
      setCreating(false);
    },
    [router],
  );
  const androidHeader = process.env.EXPO_OS === "android";
  const androidTopInset = useAndroidTopInset();
  useLayoutEffect(() => {
    if (androidHeader) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    navigation.setOptions({
      ...(glassAvailable ? fixedScrollHeaderOptions(t("projects")) : barTitle),
      headerShown: true,
      headerRight: glassAvailable
        ? undefined
        : () => (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <CircleButton icon="photo.on.rectangle" label={t("gallery")} onPress={openGallery} />
              <View ref={queueReveal.anchor} collapsable={false}>
                <CircleButton icon="list.number" label={t("projectQueue")} onPress={openQueue} />
              </View>
              {canCreate ? (
                <CircleButton icon="plus" label={t("createProject")} onPress={openNew} />
              ) : null}
            </View>
          ),
    });
  }, [
    androidHeader,
    navigation,
    t,
    glassAvailable,
    canCreate,
    openNew,
    openQueue,
    openGallery,
    barTitle,
    queueReveal.anchor,
  ]);

  const firstChallenges = projects?.flatMap((project) => project.challenges.slice(0, 1)) ?? [];
  const { companies } = useChallengeCompanies(firstChallenges.map((challenge) => challenge.id));
  const _dark = useColorScheme() === "dark";

  function rowFor(project: NativeProject) {
    const state = projectStateOf(project);
    const mine = queueBriefFor(queue, project.id);
    const waiting = mine.filter((entry) => entry.status === "waiting");
    const badge = { label: t(state.shortKey), tone: state.tone };
    const company = project.challenges[0] ? companies.get(project.challenges[0].id) : null;
    const leading = (
      <ProjectThumb
        name={project.name}
        challengeTitle={project.challenges[0]?.title}
        files={project.files}
        sponsor={company}
        badge={badge}
      />
    );
    const subtitle = project.challenges.map((challenge) => challenge.title).join(", ") || undefined;
    // Most urgent first, so it survives the ellipsis.
    const ordered = [
      ...mine.filter((entry) => queueGroupNeedsAction(entry.status)),
      ...waiting.sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9)),
    ];
    const status = ordered.map((entry) => {
      const atDoor = queueGroupNeedsAction(entry.status);
      return {
        icon: (atDoor
          ? entry.status === "called"
            ? "door.left.hand.closed"
            : "door.left.hand.open"
          : "list.number") as SymbolViewProps["name"],
        text: queueListEntryOf(
          { ...entry, room: entry.room && resolveRoom(entry.room, language) },
          t,
        ),
      };
    });
    return { subtitle, leading, status };
  }
  return (
    <View onTouchStart={putAway} style={{ flex: 1, backgroundColor: colors.background }}>
      {androidHeader ? (
        <LegacyScreenHeader
          actions={
            <>
              <GlassView
                colorScheme="auto"
                glassEffectStyle="regular"
                isInteractive
                style={{ borderRadius: radius.full, height: 44, width: 44 }}
              >
                <LegacyHeaderIconButton
                  accessibilityLabel={t("gallery")}
                  icon="photo.on.rectangle"
                  onPress={openGallery}
                />
              </GlassView>
              <View ref={queueReveal.anchor} collapsable={false}>
                <GlassView
                  colorScheme="auto"
                  glassEffectStyle="regular"
                  isInteractive
                  style={{ borderRadius: radius.full, height: 44, width: 44 }}
                >
                  <LegacyHeaderIconButton
                    accessibilityLabel={t("projectQueue")}
                    icon="list.number"
                    onPress={openQueue}
                  />
                </GlassView>
              </View>
              {canCreate ? (
                <GlassView
                  colorScheme="auto"
                  glassEffectStyle="regular"
                  isInteractive
                  style={{ borderRadius: radius.full, height: 44, width: 44 }}
                >
                  <LegacyHeaderIconButton
                    accessibilityLabel={t("createProject")}
                    icon="plus"
                    onPress={openNew}
                  />
                </GlassView>
              ) : null}
            </>
          }
          cancelLabel={t("cancel")}
          onCloseSearch={() => undefined}
          onOpenSearch={() => undefined}
          onSearchQueryChange={() => undefined}
          searchEnabled={false}
          searchLabel=""
          searchOpen={false}
          searchPlaceholder=""
          searchQuery=""
          title={t("projects")}
          topInset={androidTopInset}
        />
      ) : null}
      <ScrollView
        ref={scrollRef}
        {...trueTop.scrollProps}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
        contentContainerStyle={{
          gap: 24,
          paddingTop: space.sm,
          ...readable.content,
          paddingBottom: bottomInset + 24,
        }}
      >
        <StaleDataBanner updatedAt={staleSince} />
        {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
        {projects === null && !error ? <ProjectRowsSkeleton /> : null}
        {invites.length > 0 ? (
          <RowList>
            <PageRow
              title={t("projectInvitations")}
              subtitle={String(invites.length)}
              onPress={openInvites}
            />
          </RowList>
        ) : null}
        {projects?.length === 0 && !error ? (
          <EmptyState
            bare
            icon="hammer"
            art="build"
            title={t("projectNoProjects")}
            description={
              canCreate ? t("projectNoProjectsDescription") : (creationHold ?? undefined)
            }
            action={canCreate ? { label: t("createProject"), onPress: openNew } : undefined}
          />
        ) : null}
        {projects?.length ? (
          <RowList inset={PROJECT_TILE + space.md}>
            {projects.map((project) => {
              const row = rowFor(project);
              return (
                <ProjectRow
                  key={project.id}
                  name={project.name}
                  leading={row.leading}
                  status={row.status}
                  subtitle={row.subtitle}
                  onPress={() => router.push(`/projects/${project.id}`)}
                />
              );
            })}
          </RowList>
        ) : null}
      </ScrollView>
      {glassAvailable ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.View hidesSharedBackground>
            <Text accessibilityRole="header" style={{ color: colors.label, ...SCREEN_TITLE }}>
              {t("projects")}
            </Text>
          </Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}
      {glassAvailable ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            separateBackground
            icon="photo.on.rectangle"
            accessibilityLabel={t("gallery")}
            onPress={openGallery}
          />
          <Stack.Toolbar.Button
            separateBackground
            icon="list.number"
            accessibilityLabel={t("projectQueue")}
            onPress={openQueue}
          />
          {canCreate ? (
            <Stack.Toolbar.Button
              separateBackground
              icon="plus"
              accessibilityLabel={t("createProject")}
              onPress={openNew}
            />
          ) : null}
        </Stack.Toolbar>
      ) : null}

      {canCreate ? (
        <NewProjectModal visible={creating} onClose={closeNew} onCreated={created} />
      ) : null}
      <CoachMark
        frame={queueHint.frame}
        text={t("coachProjectsQueue")}
        onDismiss={markSeen}
        onTargetPress={openQueue}
      />
      <QueueReveal
        reveal={queueReveal}
        toolbar={glassAvailable ? { edge: "right", trailing: canCreate ? 56 : 0 } : undefined}
      />
    </View>
  );
}

function CircleButton({
  icon,
  label,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: colors.surface,
        borderRadius: radius.full,
        height: 44,
        justifyContent: "center",
        width: 44,
      }}
    >
      <SymbolView name={icon} tintColor={colors.accent} size={19} weight="semibold" />
    </PressableFeedback>
  );
}
