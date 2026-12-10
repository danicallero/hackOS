import { useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { LiquidDockRow } from "@/components/liquid-dock-row";
import { ActionTile, ActionTiles } from "@/components/project-ui";
import { QueueMark, type QueueMarks, QueueRow } from "@/components/queue-row";
import type { SymbolViewProps } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { QueueEntry, QueueRoom, QueueStep } from "@/lib/queue-ladder";
import { colors, motion, radius, space, type } from "@/theme";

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

/**
 * H38: the queue's ladder as paged steps in the onboarding's format, each with a non-interactive
 * mockup of the real row in that state, so the two cannot drift.
 */
export function QueueTutorial({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const { t } = useLocale();
  const { bottom: bottomInset, top: topInset } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const direction = useSharedValue(1);
  const split = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);
  const step = QUEUE_TUTORIAL_STEPS[index] ?? "present";
  const copy = COPY[step];
  const last = index === QUEUE_TUTORIAL_STEPS.length - 1;
  return (
    <Modal
      animationType={reduced ? "fade" : "slide"}
      accessibilityViewIsModal
      onRequestClose={onDismiss}
      visible={visible}
    >
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <ActivityBackdrop dark type="activity" vivid />
        <Animated.View
          key={step}
          pointerEvents="none"
          entering={
            reduced
              ? FadeIn.duration(motion.duration.fast)
              : () => {
                  "worklet";
                  return {
                    initialValues: {
                      transform: [{ translateX: direction.value * width }, { translateY: 0 }],
                    },
                    animations: {
                      transform: [
                        { translateX: withTiming(0, { duration: 500 }) },
                        {
                          translateY:
                            direction.value < 0
                              ? withSequence(
                                  withTiming(36, { duration: 250 }),
                                  withTiming(0, { duration: 250 }),
                                )
                              : withTiming(0, { duration: 500 }),
                        },
                      ],
                    },
                  };
                }
          }
          exiting={
            reduced
              ? FadeOut.duration(motion.duration.fast)
              : () => {
                  "worklet";
                  return {
                    initialValues: { transform: [{ translateX: 0 }, { translateY: 0 }] },
                    animations: {
                      transform: [
                        { translateX: withTiming(-direction.value * width, { duration: 500 }) },
                        {
                          translateY:
                            direction.value > 0
                              ? withSequence(
                                  withTiming(36, { duration: 250 }),
                                  withTiming(0, { duration: 250 }),
                                )
                              : withTiming(0, { duration: 500 }),
                        },
                      ],
                    },
                  };
                }
          }
          style={StyleSheet.absoluteFill}
        >
          <DriftingSymbol name={STEP_SYMBOL[step]} top={topInset + space.md} />
        </Animated.View>
        <View
          style={{
            flex: 1,
            paddingHorizontal: space.xl,
            paddingTop: Math.max(space.xxl, topInset + space.md),
          }}
        >
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.xs,
              justifyContent: "center",
            }}
          >
            {QUEUE_TUTORIAL_STEPS.map((item, position) => (
              <View
                key={item}
                style={{
                  backgroundColor:
                    position <= index ? colors.onBackdrop : colors.onBackdropSeparator,
                  borderRadius: radius.full,
                  height: 6,
                  width: position === index ? 24 : 6,
                }}
              />
            ))}
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              paddingVertical: space.xl,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              key={step}
              entering={
                reduced
                  ? FadeIn.duration(motion.duration.fast)
                  : (forward ? FadeInRight : FadeInLeft)
                      .duration(motion.duration.base)
                      .withInitialValues({
                        transform: [{ translateX: forward ? space.md : -space.md }],
                      })
              }
              style={{ alignSelf: "center", gap: space.lg, maxWidth: 480, width: "100%" }}
            >
              <View style={{ alignSelf: "center", gap: space.sm, maxWidth: 480, width: "100%" }}>
                <Text
                  accessibilityRole="header"
                  style={[type.title2, { color: colors.onBackdrop }]}
                >
                  {t(copy.title)}
                </Text>
                <Text style={[type.callout, { color: colors.onBackdropSecondary }]}>
                  {t(copy.body)}
                </Text>
              </View>
              <View
                style={{
                  alignSelf: "center",
                  maxWidth: 480,
                  pointerEvents: "none",
                  width: "100%",
                  // Cards and tiles are their own surfaces; a list row needs the page ground under it.
                  ...(step === "waiting" || step === "getReady"
                    ? {
                        backgroundColor: colors.background,
                        borderCurve: "continuous",
                        borderRadius: radius.container,
                        overflow: "hidden",
                        paddingHorizontal: space.lg,
                      }
                    : null),
                }}
              >
                {step === "present" ? (
                  <PresentMockup />
                ) : (
                  <QueueRow
                    item={sampleQueueEntry(step)}
                    step={step}
                    hideHint={step === "getReady"}
                    marks={step === "waiting" ? WAITING_MARKS : undefined}
                  />
                )}
              </View>
              {copy.note ? (
                <Text style={[type.footnote, { color: colors.onBackdropSecondary }]}>
                  {t(copy.note)}
                </Text>
              ) : null}
              {copy.marks ? (
                <View
                  style={{
                    alignSelf: "center",
                    gap: space.sm,
                    maxWidth: 480,
                    paddingHorizontal: space.xs,
                    width: "100%",
                  }}
                >
                  {copy.marks.map(([key, text], position) => (
                    <View
                      key={key}
                      style={{ alignItems: "flex-start", flexDirection: "row", gap: space.sm }}
                    >
                      <QueueMark n={position + 1} />
                      <Text style={[type.footnote, { color: colors.onBackdrop, flex: 1 }]}>
                        {t(text)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Animated.View>
          </ScrollView>
        </View>
        <View
          style={{
            alignSelf: "center",
            maxWidth: 560,
            paddingBottom: Math.max(space.xl, bottomInset),
            gap: space.xs,
            paddingHorizontal: space.xl,
            width: "100%",
          }}
        >
          {last ? null : (
            <InkContext.Provider value={BACKDROP_INK}>
              <AuthLink role="button" label={t("queueHowItWorksSkip")} onPress={onDismiss} />
            </InkContext.Provider>
          )}
          <LiquidDockRow
            split={split}
            back={
              index > 0
                ? {
                    label: t("queueHowItWorksBack"),
                    onPress: () => {
                      void haptic("selection");
                      direction.value = -1;
                      setForward(false);
                      setIndex(index - 1);
                    },
                  }
                : undefined
            }
            primary={{
              label: last ? t("queueHowItWorksDone") : t("queueHowItWorksNext"),
              onPress: () => {
                if (last) {
                  void haptic("success");
                  onDismiss();
                } else {
                  void haptic("selection");
                  direction.value = 1;
                  setForward(true);
                  setIndex(index + 1);
                }
              },
            }}
          />
        </View>
      </View>
    </Modal>
  );
}
