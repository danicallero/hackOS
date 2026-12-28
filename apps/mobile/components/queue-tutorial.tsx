import { QUEUE_ART } from "@hackos/shared/mascot-art";
import type { QueueEntry, QueueRoom, QueueStep } from "@hackos/shared/queue-ladder";
import { Text, View } from "react-native";
import { ActionTile, ActionTiles } from "@/components/action-tile";
import { PagedTutorial, type TutorialStep } from "@/components/paged-tutorial";
import { QueueNow } from "@/components/queue-now";
import { QueueMark, type QueueMarks, QueueRow } from "@/components/queue-row";
import type { SymbolViewProps } from "@/components/symbol";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

export function sampleQueueEntry(step: QueueStep, floor: string): QueueEntry {
  const room: QueueRoom = { id: 1, name: "A2.1", location: floor };
  const otherRoom: QueueRoom = { id: 2, name: "A2.2", location: floor };
  const base = {
    entryId: 1,
    repoId: 1,
    challengeTitle: "Open source",
    repoName: "Rover",
    readAt: Date.now(),
  };
  switch (step) {
    case "waiting":
      return {
        ...base,
        status: "waiting",
        position: 6,
        etaMinutes: 20,
        room: null,
        rooms: [room, otherRoom],
      };
    case "getReady":
      return {
        ...base,
        status: "waiting",
        position: 3,
        etaMinutes: 3,
        room: null,
        rooms: [room, otherRoom],
      };
    case "goToDoor":
    case "enterNow":
      return { ...base, status: "called", position: null, etaMinutes: null, room, rooms: [] };
    case "presenting":
      return {
        ...base,
        status: "presenting",
        position: null,
        etaMinutes: null,
        room,
        rooms: [],
      };
    case "done":
      return {
        ...base,
        status: "completed",
        position: null,
        etaMinutes: null,
        room: null,
        rooms: [],
      };
  }
}

type TourStep = "present" | "waiting" | "getReady" | "goToDoor" | "enterNow";

export const QUEUE_TUTORIAL_STEPS: readonly TourStep[] = [
  "present",
  "waiting",
  "getReady",
  "goToDoor",
  "enterNow",
];

const STEP_SYMBOL: Record<TourStep, SymbolViewProps["name"]> = {
  present: "paperplane.fill",
  waiting: "hourglass",
  getReady: "bell.fill",
  goToDoor: "door.left.hand.closed",
  enterNow: "door.left.hand.open",
};

const COPY: Record<
  TourStep,
  { title: MessageKey; body: MessageKey; note?: MessageKey; marks?: [string, MessageKey][] }
> = {
  present: { title: "queueTourPresentTitle", body: "queueTourPresentBody" },
  waiting: {
    title: "queueTourWaitingTitle",
    body: "queueTourWaitingBody",
    marks: [
      ["position", "queueTourMarkPosition"],
      ["eta", "queueTourMarkEta"],
      ["rooms", "queueTourMarkRooms"],
    ],
  },
  getReady: { title: "queueStepNameGetReady", body: "queueTourGetReadyBody" },
  goToDoor: {
    title: "queueTourGoToDoorTitle",
    body: "queueTourGoToDoorBody",
    note: "queueTourGoToDoorNote",
  },
  enterNow: { title: "queueTourEnterNowTitle", body: "queueTourEnterNowBody" },
};

const WAITING_MARKS: QueueMarks = { position: 1, eta: 2, rooms: 3 };

/** The project screen's own tiles, so the button matches. */
function PresentMockup() {
  const { t } = useLocale();
  return (
    <ActionTiles>
      <ActionTile primary icon="paperplane.fill" label={t("projectSubmit")} onPress={noop} />
      <ActionTile icon="trophy" label={t("projectChallenges")} onPress={noop} />
    </ActionTiles>
  );
}

function noop() {}

function StepGuidance({ step }: { step: TourStep }) {
  const { t } = useLocale();
  const { note, marks } = COPY[step];
  if (note)
    return <Text style={[type.footnote, { color: colors.onBackdropSecondary }]}>{t(note)}</Text>;
  if (!marks) return null;
  return (
    <View
      style={{
        alignSelf: "center",
        gap: space.sm,
        maxWidth: 480,
        paddingHorizontal: space.xs,
        width: "100%",
      }}
    >
      {marks.map(([key, text], position) => (
        <View key={key} style={{ alignItems: "flex-start", flexDirection: "row", gap: space.sm }}>
          <QueueMark n={position + 1} />
          <Text style={[type.footnote, { color: colors.onBackdrop, flex: 1 }]}>{t(text)}</Text>
        </View>
      ))}
    </View>
  );
}

/** What the screen shows in that step, without the drawing that already heads the page. */
function StepExample({ step }: { step: TourStep }) {
  const { t } = useLocale();
  if (step === "present") return <PresentMockup />;
  const entry = sampleQueueEntry(step, t("queueTutorialFloor"));
  if (step === "waiting" || step === "getReady")
    return (
      <QueueRow item={entry} step={step} marks={step === "waiting" ? WAITING_MARKS : undefined} />
    );
  return (
    <View style={{ paddingVertical: space.lg }}>
      <QueueNow entry={entry} step={step} drawing={false} />
    </View>
  );
}

/** H38 */
export function QueueTutorial({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const { t } = useLocale();
  const steps = QUEUE_TUTORIAL_STEPS.map(
    (step): TutorialStep => ({
      key: step,
      symbol: STEP_SYMBOL[step],
      art: step === "present" ? "ship" : QUEUE_ART[step],
      title: t(COPY[step].title),
      body: t(COPY[step].body),
      grounded: step !== "present",
      example: <StepExample step={step} />,
      after: <StepGuidance step={step} />,
    }),
  );
  return <PagedTutorial steps={steps} visible={visible} onDismiss={onDismiss} />;
}
