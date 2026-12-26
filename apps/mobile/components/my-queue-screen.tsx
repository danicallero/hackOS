import { EVENTS, type SseEnvelope } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import { QUEUE_ART } from "@hackos/shared/mascot-art";
import {
  compareQueueEntries,
  QUEUE_CARD_STEPS,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  withReadAt,
} from "@hackos/shared/queue-ladder";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyArt } from "@/components/empty-art";
import { GlassIconButton } from "@/components/glass-icon-button";
import { EmptyState } from "@/components/native-ui";
import { RowList } from "@/components/page-section";
import { QueueNotificationsNotice } from "@/components/queue-notifications-notice";
import { HiddenPlacesNote } from "@/components/queue-place";
import { QueueRow, QueueRowsSkeleton } from "@/components/queue-row";
import { QueueTutorial } from "@/components/queue-tutorial";
import { RequestFeedback } from "@/components/RequestFeedback";
import { type RevealController, RevealOverlay } from "@/components/reveal-overlay";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { subscribeToCategory } from "@/lib/notification-events";
import { isServerEventConnected, subscribeToServerEvent } from "@/lib/server-events";
import { useCachedApi } from "@/lib/use-cached-api";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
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

/** H29, H30, H31, H38 */
export default function QueueScreen({
  contentTopInset,
  helpRequest = 0,
  onAtTop,
  onHelpConsumed,
}: {
  contentTopInset: number;
  helpRequest?: number;
  onHelpConsumed?: () => void;
  /** At the top, a pull down closes the overlay instead of scrolling. */
  onAtTop?: (atTop: boolean) => void;
}) {
  const readable = useParticipantLayout("detail");
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const insets = useSafeAreaInsets();
  const [precalled, setPrecalled] = useState<Set<number>>(new Set());
  const [enterNotified, setEnterNotified] = useState<Set<number>>(new Set());
  const [tutorialVisible, setTutorialVisible] = useState(false);

  useEffect(() => {
    if (helpRequest > 0) {
      setTutorialVisible(true);
      onHelpConsumed?.();
    }
  }, [helpRequest, onHelpConsumed]);

  const dismissTutorial = useCallback(() => setTutorialVisible(false), []);

  const fetchQueue = useCallback(
    async () => withReadAt(await apiFetch<QueueEntry[]>("/api/queue/me")),
    [],
  );
  const { data, loading, error, staleSince, load } = useCachedApi(
    `user:${me?.id ?? "unknown"}:queue`,
    fetchQueue,
    { enabled: me !== null, backgroundRevalidationMs: 0, cacheFirst: true },
  );

  const listRef = useRef<ScrollView>(null);
  const trueTop = useTrueTopScroll(listRef);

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
  const cards = items.filter(({ step }) => QUEUE_CARD_STEPS.includes(step));
  const rows = items.filter(({ step }) => !QUEUE_CARD_STEPS.includes(step));

  const hidden = rows.find(({ entry }) => entry.hidden)?.entry.hidden;
  const waiting = items.some(({ step }) => step === "waiting" || step === "getReady");
  const empty = data !== null && data.length === 0;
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
          paddingTop: contentTopInset + space.sm,
          ...readable.content,
        }}
      >
        <StaleDataBanner updatedAt={staleSince} />
        {me && waiting ? <QueueNotificationsNotice userId={me.id} /> : null}
        {error && data && data.length > 0 ? (
          <RequestFeedback error={error} onRetry={() => void load()} />
        ) : null}
        {data === null && loading ? <QueueRowsSkeleton /> : null}
        {data === null && !loading && error ? (
          <RequestFeedback error={error} onRetry={() => void load()} />
        ) : null}
        {empty ? (
          <EmptyState
            icon="list.number"
            art="queue"
            title={t("queueEmptyTitle")}
            description={t("queueEmpty")}
          />
        ) : null}
        {items[0] ? (
          <View style={{ alignItems: "center" }}>
            <EmptyArt kind={QUEUE_ART[items[0].step]} />
          </View>
        ) : null}
        {hidden ? <HiddenPlacesNote hidden={hidden} centered /> : null}
        {cards.length > 0 ? (
          <View style={{ gap: space.md }}>
            {cards.map(({ entry, step }) => (
              <QueueRow key={entry.entryId} item={entry} step={step} />
            ))}
          </View>
        ) : null}
        {rows.length > 0 ? (
          <RowList>
            {rows.map(({ entry, step }) => (
              <QueueRow key={entry.entryId} item={entry} step={step} />
            ))}
          </RowList>
        ) : null}
      </ScrollView>
      <TopEdgeBlur height={contentTopInset + space.sm} />
      <QueueTutorial visible={tutorialVisible} onDismiss={dismissTutorial} />
    </>
  );
}

/** H38 */
export function QueueReveal({
  reveal,
  toolbar,
}: {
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
          icon="questionmark.circle"
          iconSize={28}
          accessibilityLabel={t("queueHowItWorksTitle")}
          onPress={() => setHelpRequest((count) => count + 1)}
        />
      }
    >
      {(contentTopInset) => (
        <QueueScreen
          contentTopInset={contentTopInset}
          helpRequest={helpRequest}
          onHelpConsumed={() => setHelpRequest(0)}
          onAtTop={setAtTop}
        />
      )}
    </RevealOverlay>
  );
}
