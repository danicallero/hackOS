import { EVENTS, type SseEnvelope } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import {
  compareQueueEntries,
  firstCalled,
  QUEUE_CARD_STEPS,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
} from "@hackos/shared/queue-ladder";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassIconButton } from "@/components/glass-icon-button";
import { EmptyState, Separator } from "@/components/native-ui";
import { RowList } from "@/components/page-section";
import { QueueNotificationsNotice } from "@/components/queue-notifications-notice";
import { QueueNow } from "@/components/queue-now";
import { QUEUE_ROW_INSET, QueueRow, QueueRowsSkeleton } from "@/components/queue-row";
import { QueueTutorial } from "@/components/queue-tutorial";
import { RequestFeedback } from "@/components/RequestFeedback";
import { type RevealController, RevealOverlay } from "@/components/reveal-overlay";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { TitledPage } from "@/components/titled-page";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { subscribeToCategory } from "@/lib/notification-events";
import { isServerEventConnected, subscribeToServerEvent } from "@/lib/server-events";
import type { MyQueue } from "@/lib/use-my-queue";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { useWaitClock } from "@/lib/use-wait-clock";
import { colors, space } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const POLL_MS = 15_000;

interface QueueItem {
  entry: QueueEntry;
  step: QueueStep;
}

function addTo(set: Set<number>, id: number | undefined) {
  if (id == null) return set;
  return new Set(set).add(id);
}

function without(set: Set<number>, id: number | undefined) {
  if (id == null) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function soonest(items: QueueItem[], now: number) {
  const waiting = items.filter(({ step }) => step === "waiting").map(({ entry }) => entry);
  const entry = firstCalled(waiting, now);
  return items.find((item) => item.entry === entry);
}

/** H29, H30, H31, H38: what to do now, then the queues. The page around it spaces its parts. */
function QueueBody({ queue }: { queue: MyQueue }) {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const { now } = useWaitClock();
  const { data, loading, error, staleSince, load } = queue;
  const [precalled, setPrecalled] = useState<Set<number>>(new Set());
  const [enterNotified, setEnterNotified] = useState<Set<number>>(new Set());

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => subscribeToCategory("queue", () => void load()), [load]);

  useEffect(() => {
    const entryIdOf = (event: SseEnvelope) => (event.data as { entryId?: number }).entryId;
    const cleanups = [
      subscribeToServerEvent(EVENTS.USER_QUEUE_PRECALL, (event) => {
        setPrecalled((current) => addTo(current, entryIdOf(event)));
        void load();
      }),
      subscribeToServerEvent(EVENTS.USER_QUEUE_CALLED, (event) => {
        setPrecalled((current) => without(current, entryIdOf(event)));
        void load();
      }),
      // H31: letting a team in changes no status, only this push says so.
      subscribeToServerEvent(EVENTS.USER_NOTIFICATION, (event) => {
        const data = event.data as { entryId?: number; type?: string };
        if (data.type === "notify_enter")
          setEnterNotified((current) => addTo(current, data.entryId));
      }),
      subscribeToServerEvent(EVENTS.USER_QUEUE_CHANGED, () => void load()),
      subscribeToServerEvent(EVENTS.REALTIME_RESYNC, () => void load()),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const id = setInterval(() => {
        if (!isServerEventConnected()) void load();
      }, POLL_MS);
      return () => clearInterval(id);
    }, [load]),
  );

  const items = useMemo<QueueItem[]>(
    () =>
      (data ?? [])
        .map((entry) => ({
          entry: {
            ...entry,
            room: entry.room && resolveRoom(entry.room, language),
            rooms: entry.rooms.map((room) => resolveRoom(room, language)),
          },
          step: queueStepOf(entry.status, {
            precalled: precalled.has(entry.entryId),
            enterNotified: enterNotified.has(entry.entryId),
          }),
        }))
        .sort(compareQueueEntries),
    [data, precalled, enterNotified, language],
  );
  const first = items[0];
  // At a room the words above say all there is to know of that queue, so it leaves the list.
  const atRoom = first !== undefined && QUEUE_CARD_STEPS.includes(first.step);
  const next = first?.step === "waiting" ? soonest(items, now) : first;
  const rows = atRoom ? items.slice(1) : items;
  const showProject = new Set(items.map(({ entry }) => entry.repoId)).size > 1;
  const about =
    next && items.length > 1 && !next.entry.hidden
      ? [next.entry.challengeTitle, showProject && next.entry.repoName].filter(Boolean).join(", ")
      : undefined;

  const waiting = items.some(({ step }) => step === "waiting" || step === "getReady");
  const empty = data !== null && data.length === 0;
  return (
    <>
      <StaleDataBanner updatedAt={staleSince} />
      {me && waiting ? <QueueNotificationsNotice userId={me.id} /> : null}
      {error && data && data.length > 0 ? (
        <RequestFeedback error={error} onRetry={() => void load()} />
      ) : null}
      {data === null && loading ? <QueueRowsSkeleton /> : null}
      {data === null && !loading && error ? (
        <RequestFeedback error={error} onRetry={() => void load()} />
      ) : null}
      {empty ? <EmptyState icon="list.number" art="queue" title={t("queueEmptyTitle")} /> : null}
      {next ? (
        <View>
          <QueueNow entry={next.entry} step={next.step} about={about} />
          {rows.length > 0 ? (
            <>
              <Separator inset={0} />
              <RowList inset={QUEUE_ROW_INSET}>
                {rows.map(({ entry, step }) => (
                  <QueueRow
                    key={entry.entryId}
                    item={entry}
                    step={step}
                    showProject={showProject}
                  />
                ))}
              </RowList>
            </>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

/** H38: over My projects. */
export default function QueueScreen({
  queue,
  contentTopInset,
  helpRequest = 0,
  onAtTop,
  onHelpConsumed,
}: {
  queue: MyQueue;
  contentTopInset: number;
  helpRequest?: number;
  onHelpConsumed?: () => void;
  /** At the top, a pull down closes the overlay instead of scrolling. */
  onAtTop?: (atTop: boolean) => void;
}) {
  const readable = useParticipantLayout("detail");
  const insets = useSafeAreaInsets();
  const [tutorialVisible, setTutorialVisible] = useState(false);

  useEffect(() => {
    if (helpRequest > 0) {
      setTutorialVisible(true);
      onHelpConsumed?.();
    }
  }, [helpRequest, onHelpConsumed]);

  const dismissTutorial = useCallback(() => setTutorialVisible(false), []);
  const listRef = useRef<ScrollView>(null);
  const trueTop = useTrueTopScroll(listRef);
  return (
    <>
      <ScrollView
        ref={listRef}
        testID="queue-list"
        {...trueTop.scrollProps}
        bounces={false}
        onScroll={(event) => {
          trueTop.scrollProps.onScroll?.(event);
          onAtTop?.(event.nativeEvent.contentOffset.y <= 0);
        }}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{
          flexGrow: 1,
          gap: space.xl,
          paddingBottom: insets.bottom + space.xl,
          paddingTop: contentTopInset + space.lg,
          ...readable.content,
        }}
      >
        <QueueBody queue={queue} />
      </ScrollView>
      <TopEdgeBlur strong painted height={contentTopInset + space.lg} />
      <QueueTutorial visible={tutorialVisible} onDismiss={dismissTutorial} />
    </>
  );
}

/** H38: the first page of its tab during the judging. */
export function MyQueuePage({ queue }: { queue: MyQueue }) {
  const { t } = useLocale();
  const router = useRouter();
  const [tutorialVisible, setTutorialVisible] = useState(false);
  return (
    <>
      <TitledPage
        title={t("projectQueue")}
        gap={space.xl}
        onRefresh={queue.load}
        actions={[
          {
            icon: "questionmark",
            label: t("queueHowItWorksTitle"),
            onPress: () => setTutorialVisible(true),
          },
          {
            icon: "hammer",
            label: t("projects"),
            onPress: () => router.push("/queue/projects"),
          },
        ]}
      >
        <QueueBody queue={queue} />
      </TitledPage>
      <QueueTutorial visible={tutorialVisible} onDismiss={() => setTutorialVisible(false)} />
    </>
  );
}

/** H38 */
export function QueueReveal({
  queue,
  reveal,
  toolbar,
}: {
  queue: MyQueue;
  reveal: RevealController;
  toolbar?: { edge: "left" | "right"; trailing?: number };
}) {
  const { t } = useLocale();
  const [helpRequest, setHelpRequest] = useState(0);
  const [atTop, setAtTop] = useState(true);
  return (
    <RevealOverlay
      reveal={reveal}
      testID="queue"
      closeLabel={t("close")}
      toolbar={toolbar}
      pullToClose={atTop}
      trailingClose
      title={t("projectQueue")}
      accessory={
        <GlassIconButton
          testID="queue-help"
          icon="questionmark"
          accessibilityLabel={t("queueHowItWorksTitle")}
          onPress={() => setHelpRequest((count) => count + 1)}
        />
      }
    >
      {(contentTopInset) => (
        <QueueScreen
          queue={queue}
          contentTopInset={contentTopInset}
          helpRequest={helpRequest}
          onHelpConsumed={() => setHelpRequest(0)}
          onAtTop={setAtTop}
        />
      )}
    </RevealOverlay>
  );
}
