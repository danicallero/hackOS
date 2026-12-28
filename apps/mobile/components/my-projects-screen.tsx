import { projectCreationHold } from "@hackos/shared/event-dates";
import { resolveRoom } from "@hackos/shared/localized-text";
import { type Href, useFocusEffect, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useChallengeCompanies } from "@/components/challenge-rows";
import { CoachMark, useCoachMark } from "@/components/coach-mark";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { QueueReveal } from "@/components/my-queue-screen";
import { EmptyState } from "@/components/native-ui";
import { NewProjectModal } from "@/components/new-project-screen";
import { PageRow, RowList } from "@/components/page-section";
import {
  PROJECT_TILE,
  ProjectRow,
  ProjectRowsSkeleton,
  ProjectThumb,
} from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useReveal } from "@/components/reveal-overlay";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { TitledPage } from "@/components/titled-page";
import { useColorScheme } from "@/components/useColorScheme";
import { apiFetch } from "@/lib/api";
import { hasOpenQueueEntry } from "@/lib/coach-mark";
import { formatEventTime } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { subscribeToCategory } from "@/lib/notification-events";
import {
  type NativeProject,
  type ProjectInvite,
  type ProjectQueueEntry,
  prizeWords,
  projectStateOf,
  queueBriefFor,
  queueEntryOf,
  queuePlaceOf,
  queueStatusOf,
  settleProjectDrafts,
} from "@/lib/projects";
import { useCachedApi } from "@/lib/use-cached-api";
import { useEventDates } from "@/lib/use-event-dates";
import { type MyQueue, useMyQueue } from "@/lib/use-my-queue";
import { useQueueChanges } from "@/lib/use-queue-changes";
import { useWaitClock } from "@/lib/use-wait-clock";
import { colors, space } from "@/theme";

function isInQueue({ status }: ProjectQueueEntry) {
  return ["waiting", "called", "in_room", "presenting"].includes(status);
}

/** H19 */
function useCreationHoldText(held: boolean): string | null {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  // The dates describe the current edition only.
  const enabled = held && me?.edition?.isCurrent !== false;
  const { data, error, load } = useEventDates({ enabled });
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

/** H38: during the judging, when the tab opens with My queue. */
export function ProjectsBesideQueue() {
  return <MyProjects queue={useMyQueue()} back="/(tabs)/queue" />;
}

/** H19-H21 */
export function MyProjects({
  queue: entries,
  back,
  onCreating,
}: {
  queue: MyQueue;
  /** Set when My queue is the page below, so nothing here opens it. */
  back?: Href;
  onCreating?: (creating: boolean) => void;
}) {
  const navigation = useNavigation();
  const { t, language } = useLocale();
  const at = useWaitClock();
  const router = useRouter();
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
  const options = { enabled: me !== null, backgroundRevalidationMs: 0, cacheFirst: true };
  const mine = useCachedApi(`${cachePrefix}:projects`, fetchProjects, options);
  const invitations = useCachedApi(`${cachePrefix}:project-invites`, fetchInvites, options);
  const loadMine = mine.load;
  const loadInvites = invitations.load;
  const loadQueue = entries.load;
  const load = useCallback(
    () => Promise.all([loadMine(), loadInvites(), loadQueue()]).then(() => undefined),
    [loadMine, loadInvites, loadQueue],
  );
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
  useQueueChanges(loadQueue);
  const glassAvailable = isRealLiquidGlassAvailable();
  const openInvites = useCallback(() => router.push("/queue/invites"), [router]);
  const openGallery = useCallback(() => router.push("/projects/gallery"), [router]);
  const [creating, setCreating] = useState(false);
  const queueReveal = useReveal(t("projectQueue"));
  const openQueue = queueReveal.show;
  const queueHint = useCoachMark({
    name: "projects-queue",
    userId: me?.id,
    // The projects decide whether "+" stands beside the queue button.
    enabled: !back && !mine.loading && !creating && hasOpenQueueEntry(queue),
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
  useEffect(() => onCreating?.(creating), [creating, onCreating]);
  const openNew = useCallback(() => {
    putAway();
    setCreating(true);
  }, [putAway]);
  const closeNew = useCallback(() => setCreating(false), []);
  const created = useCallback(
    (id: number) => {
      // H19: the creator's card is replaced by the project, so a dismissal never races the push.
      // On Android the creator is a modal, not a route: replacing would take the tabs away (#1948).
      if (Platform.OS === "ios") router.replace(`/projects/${id}`);
      else router.push(`/projects/${id}`);
      setCreating(false);
    },
    [router],
  );

  const firstChallenges = projects?.flatMap((project) => project.challenges.slice(0, 1)) ?? [];
  const { companies } = useChallengeCompanies(firstChallenges.map((challenge) => challenge.id));
  useColorScheme();

  function rowFor(project: NativeProject) {
    const state = projectStateOf(project);
    const { prizes, entered } = prizeWords(project, t);
    const won = prizes.length > 0;
    const company = project.challenges[0] ? companies.get(project.challenges[0].id) : null;
    const leading = (
      <ProjectThumb
        name={project.name}
        challengeTitle={project.challenges[0]?.title}
        files={project.files}
        sponsor={company}
      />
    );
    // H38: until the judging starts there is no place, so the challenge stays with the others.
    const mine = won
      ? []
      : queueBriefFor(queue, project.id).filter(
          (entry) => isInQueue(entry) && (entry.status !== "waiting" || entry.position != null),
        );
    const queues = mine.map((entry) => {
      const place = { ...entry, room: entry.room && resolveRoom(entry.room, language) };
      return {
        id: entry.entryId,
        // The queue answers in the event's language, the project in the reader's.
        title:
          project.challenges.find((item) => queueEntryOf([entry], project.id, item))?.title ??
          entry.challengeTitle,
        label: queueStatusOf(place, at, t).label,
        place: queuePlaceOf(place, at, t),
      };
    });
    const queued = new Set(
      project.challenges.filter((challenge) => queueEntryOf(mine, project.id, challenge)),
    );
    const titles = project.challenges
      .filter((item) => !queued.has(item))
      .map((item) => item.title)
      .join(", ");
    return {
      subtitle: won ? entered : titles || undefined,
      leading,
      queues,
      // A prize already says it, with its challenge.
      state: won ? undefined : t(state.key),
      prizes,
      draft: state.key === "projectDraft",
    };
  }
  return (
    <View onTouchStart={putAway} style={{ flex: 1, backgroundColor: colors.background }}>
      <TitledPage
        title={t("projects")}
        back={back}
        gap={space.xxl}
        onRefresh={load}
        actions={[
          {
            icon: "photo.on.rectangle",
            label: t("gallery"),
            onPress: openGallery,
          },
          !back && {
            icon: "list.number",
            label: t("projectQueue"),
            anchor: queueReveal.anchor,
            onPress: openQueue,
          },
          canCreate && "gap",
          canCreate && {
            icon: "plus",
            label: t("createProject"),
            prominent: true,
            onPress: openNew,
          },
        ]}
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
                  queues={row.queues}
                  label={row.state}
                  prizes={row.prizes}
                  draft={row.draft}
                  subtitle={row.subtitle}
                  onPress={() => router.push(`/projects/${project.id}`)}
                />
              );
            })}
          </RowList>
        ) : null}
      </TitledPage>
      {canCreate ? (
        <NewProjectModal visible={creating} onClose={closeNew} onCreated={created} />
      ) : null}
      {back ? null : (
        <>
          <CoachMark
            frame={queueHint.frame}
            text={t("coachProjectsQueue")}
            onDismiss={markSeen}
            onTargetPress={openQueue}
          />
          <QueueReveal
            queue={entries}
            reveal={queueReveal}
            toolbar={glassAvailable ? { edge: "right", trailing: canCreate ? 56 : 0 } : undefined}
          />
        </>
      )}
    </View>
  );
}
