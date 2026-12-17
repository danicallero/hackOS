import { Text, View } from "react-native";
import { PagedTutorial, type TutorialStep } from "@/components/paged-tutorial";
import { ActionTile, ActionTiles } from "@/components/project-ui";
import { QueueMark, type QueueMarks, QueueRow } from "@/components/queue-row";
import type { SymbolViewProps } from "@/components/symbol";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { QueueEntry, QueueRoom, QueueStep } from "@/lib/queue-ladder";
import { colors, space, type } from "@/theme";

const ROOM: QueueRoom = { id: 1, name: "Room 2.4", location: "Floor 2" };
const OTHER_ROOM: QueueRoom = { id: 2, name: "Room 2.0", location: "Floor 2" };

/** Sample data for the mockups: the same row the queue screen draws. */
export function sampleQueueEntry(step: QueueStep): QueueEntry {
  const base = {
    entryId: 1,
    repoId: 1,
    challengeTitle: "Open source",
    repoName: "Rover",
  };
  switch (step) {
    case "waiting":
      return {
        ...base,
        status: "waiting",
        position: 3,
        etaMinutes: 20,
        room: null,
        rooms: [ROOM, OTHER_ROOM],
      };
    case "getReady":
      return {
        ...base,
        status: "waiting",
        position: 1,
        etaMinutes: 3,
        room: null,
        rooms: [ROOM, OTHER_ROOM],
      };
    case "goToDoor":
    case "enterNow":
      return { ...base, status: "called", position: null, etaMinutes: null, room: ROOM, rooms: [] };
    case "presenting":
      return {
        ...base,
        status: "presenting",
        position: null,
        etaMinutes: null,
        room: ROOM,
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

/** The journey in the order a team lives it: joining, then each rung of the ladder it will see. */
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
  getReady: { title: "queueTourGetReadyTitle", body: "queueTourGetReadyBody" },
  goToDoor: {
    title: "queueTourGoToDoorTitle",
    body: "queueTourGoToDoorBody",
    note: "queueTourGoToDoorNote",
  },
  enterNow: { title: "queueTourEnterNowTitle", body: "queueTourEnterNowBody" },
};

/** The numbers the waiting step draws in the row, in the order its notes list them. */
const WAITING_MARKS: QueueMarks = { position: 1, eta: 2, rooms: 3 };

/** The project screen's own tiles, so the first step shows the button the team actually presses. */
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

/** The door's waiting advice, or what each number drawn in the waiting row means. */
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

/** H38: the queue's ladder, each step with the real row in that state. */
export function QueueTutorial({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const { t } = useLocale();
  const steps = QUEUE_TUTORIAL_STEPS.map(
    (step): TutorialStep => ({
      key: step,
      symbol: STEP_SYMBOL[step],
      title: t(COPY[step].title),
      body: t(COPY[step].body),
      grounded: step === "waiting" || step === "getReady",
      example:
        step === "present" ? (
          <PresentMockup />
        ) : (
          <QueueRow
            item={sampleQueueEntry(step)}
            step={step}
            hideHint={step === "getReady"}
            marks={step === "waiting" ? WAITING_MARKS : undefined}
          />
        ),
      after: <StepGuidance step={step} />,
    }),
  );
  return <PagedTutorial steps={steps} visible={visible} onDismiss={onDismiss} />;
}
