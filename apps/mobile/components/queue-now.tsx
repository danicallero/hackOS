import { QUEUE_ART } from "@hackos/shared/mascot-art";
import {
  callClock,
  hiddenPlacesText,
  isCallClose,
  type QueueEntry,
  type QueueStep,
  type WaitClock,
} from "@hackos/shared/queue-ladder";
import { Text, useWindowDimensions, View } from "react-native";
import { EmptyArt } from "@/components/empty-art";
import { FILL } from "@/components/title-line";
import { eventMoment } from "@/lib/event-time";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useWaitClock } from "@/lib/use-wait-clock";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/** She stands beside the instructions, which keep more than half of a phone's width. */
const ART_SCALE = 0.9;

type Translate = (key: MessageKey, vars?: Record<string, string>) => string;

function nowText(entry: QueueEntry, step: QueueStep, at: WaitClock, t: Translate) {
  const room = entry.room?.name;
  const time = callClock(entry, at);
  const call = isCallClose(entry, at.now)
    ? t("queueNowSoon")
    : time
      ? t("queueNowAt", { time })
      : t("queueNowUnknown");
  switch (step) {
    case "waiting":
      return { title: call, action: t("queueNowWaitAnywhere") };
    case "getReady":
      return { title: t("queueNowSoon"), action: t("queueNowGetReady") };
    case "goToDoor":
      return {
        title: room ? t("queueNowGoTo", { room }) : t("queueStepNameGoToDoor"),
        place: entry.room?.location,
        action: t("queueActionGoToDoor"),
      };
    case "enterNow":
      return {
        title: room ? t("queueNowEnter", { room }) : t("queueActionEnter"),
        place: entry.room?.location,
      };
    case "presenting":
      return {
        title: t("queueNowPresenting"),
        place: [room, entry.room?.location].filter(Boolean).join(", "),
      };
    case "done":
      return { title: t("queueNowDone") };
  }
}

/** H38: what the team should do now, said beside Emilia. The tutorial draws it without her. */
export function QueueNow({
  entry,
  step,
  about,
  drawing = true,
}: {
  entry: QueueEntry;
  step: QueueStep;
  /** The queue it speaks of, where there are several. */
  about?: string;
  drawing?: boolean;
}) {
  const { t, language } = useLocale();
  const at = useWaitClock();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const said: { title: string; place?: string | null; action?: string } = entry.hidden
    ? { title: hiddenPlacesText(entry.hidden, t, eventMoment(language)) }
    : nowText(entry, step, at, t);
  const details = [
    said.place ? { text: said.place, color: colors.secondaryLabel } : null,
    said.action ? { text: said.action, color: colors.label } : null,
  ].filter((line) => line !== null);
  return (
    <View
      accessible
      accessibilityLabel={[said.title, said.place, said.action, about].filter(Boolean).join(", ")}
      testID="queue-now"
      style={{ gap: space.xs }}
    >
      {about ? (
        <Text numberOfLines={2} style={[type.subhead, { color: colors.secondaryLabel }]}>
          {about}
        </Text>
      ) : null}
      <Text dynamicTypeRamp="title1" style={[type.title, { color: colors.label }]}>
        {said.title}
      </Text>
      <View style={stacked ? { gap: space.lg } : { flexDirection: "row", gap: space.md }}>
        <View style={[stacked ? null : FILL, { gap: space.xs }]}>
          {details.map(({ text, color }) => (
            <Text key={text} style={[type.body, { color }]}>
              {text}
            </Text>
          ))}
        </View>
        {drawing ? <EmptyArt kind={QUEUE_ART[step]} scale={ART_SCALE} /> : null}
      </View>
    </View>
  );
}
