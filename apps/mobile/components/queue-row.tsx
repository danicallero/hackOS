import { QUEUE_STEP_NAME, type QueueEntry, type QueueStep } from "@hackos/shared/queue-ladder";
import { memo } from "react";
import { Text, useColorScheme, View } from "react-native";
import { QueuePlaceEnd, QueuePlaceFigure } from "@/components/queue-place";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { TitleLine } from "@/components/title-line";
import { useLocale } from "@/lib/i18n";
import { queuePlaceOf } from "@/lib/projects";
import { useWaitClock } from "@/lib/use-wait-clock";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

/** Where the words of a row start, for the hairlines between rows. */
export const QUEUE_ROW_INSET = MIN_TARGET + space.md;

export function QueueMark({ n }: { n: number }) {
  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        backgroundColor: colors.primaryAction,
        borderRadius: radius.full,
        height: 20,
        justifyContent: "center",
        width: 20,
      }}
    >
      <Text
        maxFontSizeMultiplier={1}
        style={[type.caption, { color: colors.primaryActionText, fontWeight: "700" }]}
      >
        {n}
      </Text>
    </View>
  );
}

export type QueueMarks = Partial<Record<"position" | "eta" | "rooms", number>>;

/** H38: one queue of the team. The tutorial draws this same component. */
export const QueueRow = memo(function QueueRow({
  item,
  step,
  marks,
  showProject = false,
}: {
  item: QueueEntry;
  step: QueueStep;
  marks?: QueueMarks;
  /** Only for a person with queues of several projects. */
  showProject?: boolean;
}) {
  useColorScheme();
  const { t } = useLocale();
  const at = useWaitClock();
  const place = queuePlaceOf(item, at, t);
  const rooms = item.rooms.map((room) => room.name).join(", ");
  const roomsLine =
    place.position != null && rooms
      ? t(item.rooms.length === 1 ? "queuePresentInOne" : "queuePresentInMany", { rooms })
      : null;
  const label = [
    item.challengeTitle,
    showProject ? item.repoName : null,
    t(QUEUE_STEP_NAME[step]),
    place.position != null ? t("queuePositionA11y", { n: String(place.position) }) : null,
    place.etaAtTime,
    place.room,
    roomsLine,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        // The number stands on the line of the title; a symbol has no line to stand on.
        alignItems: place.position != null ? "baseline" : "flex-start",
        flexDirection: "row",
        gap: space.md,
        paddingVertical: space.md,
      }}
    >
      <View>
        <QueuePlaceFigure place={place} />
        {marks?.position ? (
          <View style={{ position: "absolute", right: -space.sm, top: -space.md }}>
            <QueueMark n={marks.position} />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: space.hair }}>
        <TitleLine
          align="flex-start"
          gap={space.md}
          trailing={
            <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
              <QueuePlaceEnd place={place} />
              {marks?.eta ? <QueueMark n={marks.eta} /> : null}
            </View>
          }
        >
          <Text
            numberOfLines={2}
            style={[
              type.headline,
              { color: step === "done" ? colors.secondaryLabel : colors.label },
            ]}
          >
            {item.challengeTitle}
          </Text>
        </TitleLine>
        {showProject ? (
          <Text numberOfLines={1} style={[type.subhead, { color: colors.secondaryLabel }]}>
            {item.repoName}
          </Text>
        ) : null}
        {roomsLine ? (
          <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
            <Text
              numberOfLines={2}
              style={[type.subhead, { color: colors.secondaryLabel, flexShrink: 1 }]}
            >
              {roomsLine}
            </Text>
            {marks?.rooms ? <QueueMark n={marks.rooms} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
});

/** Same geometry as the real row, so loading never shifts the list. */
export function QueueRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <SkeletonGroup testID="queue-skeleton">
      <View>
        {Array.from({ length: rows }, (_, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={index}
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.md,
              paddingVertical: space.md,
            }}
          >
            <SkeletonBar width={MIN_TARGET} height={MIN_TARGET} />
            <View style={{ flex: 1, gap: space.xs }}>
              <SkeletonBar width="60%" height={type.headline.fontSize} />
              <SkeletonBar width="40%" />
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}
