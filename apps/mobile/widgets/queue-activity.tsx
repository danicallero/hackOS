import { Image, Text, ZStack } from "@expo/ui/swift-ui";
import {
  activityBackgroundTint,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  multilineTextAlignment,
} from "@expo/ui/swift-ui/modifiers";
import type { QueueLiveProps } from "@hackos/shared/live-activities";
import { LIVE_ACTIVITY_WIDGET_NAMES } from "@hackos/shared/live-activities";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import { type LiveActivityKit, withLiveActivityKit } from "./live-activity-kit";

/**
 * H38, #966: the participant's nearest judging queue.
 *
 * `'widget'` functions are serialized into the widget extension's own JS runtime: they may
 * only use `@expo/ui/swift-ui` components/modifiers and cannot read anything declared outside
 * the function, so every helper and color lives inside it. Colors mirror `theme/colors.ts`
 * (systemBlue / systemGreen light/dark); the extension cannot import the app's tokens. Fields
 * and labels added after v1 are optional: an absent one hides its element, never falls back to
 * hardcoded copy.
 */
export const QueueActivityLayout = withLiveActivityKit(
  (props: QueueLiveProps, environment: LiveActivityEnvironment, kit: LiveActivityKit) => {
    "widget";

    // APNs delivers props straight to this layout, so a newer, incompatible
    // shape (`v` bumped, see LIVE_ACTIVITY_PROPS_VERSION) degrades to the title
    // instead of rendering half-understood fields.
    if (props.v !== 1 || !props.labels) {
      return kit.capped(kit.fallback(props.challengeTitle, "person.3.sequence.fill"));
    }
    const labels = props.labels;
    const waiting = props.phase === "waiting";
    const called = props.phase === "called";
    const reduced = environment.isLuminanceReduced === true;
    const room = props.roomName ?? "";

    const whole = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
    const position = whole(props.position);
    const total = whole(props.queueTotal);
    const minutes = whole(props.etaMinutes);
    const place = labels.place ?? (position === null ? null : `#${position}`);

    // The same words as `queueWaitText`, which this runtime cannot import.
    const duration = (left: number, unit: string) =>
      left < 60
        ? `${left} min`
        : left % 60
          ? `${Math.floor(left / 60)} h ${left % 60}${unit}`
          : `${left / 60} h`;
    const long = minutes !== null && minutes > 180;
    const wait =
      minutes === null
        ? labels.estimating
        : minutes === 0 && labels.soon
          ? labels.soon
          : long && labels.longWait
            ? labels.longWait
            : ((minutes < 60 ? labels.about : (labels.aboutHours ?? labels.about)) ?? "~{time}")
                .split("{time}")
                .join(duration(Math.max(1, minutes), " min"));
    const compactWait = !minutes ? null : long ? ">3 h" : duration(minutes, "");

    const share =
      waiting && total !== null && position !== null && position >= 1 && position <= total
        ? (total - position + 1) / (total + 1)
        : null;

    const headline = waiting
      ? (labels.ahead ?? (place ? `${labels.position} ${place}` : (wait ?? "")))
      : called
        ? room
          ? `${labels.goTo} ${room}`
          : (labels.called ?? labels.goTo)
        : (labels.presenting ?? labels.inRoom);
    // H31: a state iOS marks stale has missed its updates, and the team may be in by now.
    const door = environment.isStale ? null : labels.door;
    const where =
      props.roomLocation && door ? `${props.roomLocation}. ${door}.` : props.roomLocation || door;

    // Count-up since the call (H34 shows operators the same elapsed time).
    const calledMs = typeof props.calledAt === "string" ? Date.parse(props.calledAt) : Number.NaN;
    const calledAgo = (color: string | null) => {
      const template = labels.calledAgo ?? (labels.called ? `${labels.called} {time}` : null);
      if (!called || !template || !Number.isFinite(calledMs)) return null;
      const align = template.startsWith("{time}") ? "trailing" : "leading";
      const soft = color ? foregroundStyle(color) : kit.secondary;
      // The timer takes all the width it is given, so after "hace" it gets no more than its digits.
      const elapsed = Date.now() - calledMs;
      const width = align === "trailing" || elapsed >= 3_600_000 ? 54 : elapsed < 600_000 ? 30 : 38;
      return kit.around(
        template,
        <Text
          timerInterval={{ lower: new Date(calledMs), upper: new Date(calledMs + 86_400_000) }}
          countsDown={false}
          modifiers={[
            font({ size: 13, weight: "medium" }),
            monospacedDigit(),
            lineLimit(1),
            minimumScaleFactor(0.6),
            multilineTextAlignment(align),
            frame({ maxWidth: width, alignment: align }),
            soft,
          ]}
        />,
        { size: 13, weight: "medium", color: [soft] },
      );
    };
    const sideNote = (color: string | null) =>
      waiting ? kit.small(labels.moreQueues, color) : calledAgo(color);

    // #1885: the room is the one thing a called team needs, so it is never cut: a long name takes a
    // second line at a smaller size, which keeps both surfaces under their 160 pt height.
    const longHeadline = headline.length > 24;
    const card = (
      tones: { accent: string | null; text: string | null; soft: string | null },
      modifiers: Parameters<typeof kit.sentenceCard>[1],
      watch = false,
    ) =>
      kit.sentenceCard(
        {
          top: kit.small(props.challengeTitle, tones.soft),
          side: watch ? null : sideNote(tones.soft),
          big: kit.big(
            headline,
            tones.text,
            longHeadline ? 21 : watch ? 22 : 26,
            longHeadline ? 2 : 1,
          ),
          // On the watch a long room takes this line's place instead of being cut.
          detail:
            watch && longHeadline
              ? null
              : kit.line(
                  waiting ? wait : called ? where : room,
                  tones.soft,
                  called && !watch ? 2 : 1,
                  watch ? 13 : 15,
                ),
          bar: watch ? null : kit.bar(share, tones.accent),
        },
        modifiers,
      );

    // Called: the whole card is green. White on it keeps 5.4:1 in both schemes.
    const go = called && !reduced;
    const onGreen = { accent: null, text: "#FFFFFF", soft: "#D9F5E0" };
    const tint = activityBackgroundTint(go ? "#157A34" : null);
    const plain = (accent: string) => ({
      accent: reduced ? null : accent,
      text: null,
      soft: null,
    });

    const symbol = waiting
      ? "person.3.sequence.fill"
      : called
        ? "door.left.hand.open"
        : "person.2.fill";
    const tone = waiting ? kit.island.blue : called ? kit.island.green : kit.neutral;
    const glyph = (size: number) => <Image systemName={symbol} color={tone} size={size} />;
    const compactText = (text: string, color: string | null) => (
      <Text
        modifiers={[
          font({ size: 12, weight: "semibold" }),
          monospacedDigit(),
          lineLimit(1),
          minimumScaleFactor(0.6),
          ...(color ? [foregroundStyle(color)] : []),
        ]}
      >
        {text}
      </Text>
    );

    // A name past the slot becomes a code a person can match to the door: "Aula Magna 3.0" -> "AM3.0",
    // "Auditorium Ramón Piñeiro" -> "ARP". No regex literal: the function is serialized to a string
    // and the backslash of `\s` is lost.
    const words = room.split(" ").filter(Boolean);
    const last = words[words.length - 1] ?? "";
    const initials = (list: string[]) => list.map((word) => word.charAt(0).toUpperCase()).join("");
    const roomCompact =
      room.length <= 9
        ? room
        : words.length === 1
          ? room
          : last.length <= 4
            ? `${initials(words.slice(0, -1))}${last}`
            : initials(words);

    return kit.capped({
      banner: card(go ? onGreen : plain(kit.lock.blue), [...kit.bannerMods, tint]),
      bannerSmall: card(go ? onGreen : plain(kit.island.blue), [...kit.watchMods, tint], true),
      compactLeading:
        waiting && place && compactWait ? compactText(place, kit.island.blue) : glyph(15),
      compactTrailing: waiting
        ? compactText(compactWait ?? place ?? " ", null)
        : compactText(roomCompact || " ", called ? kit.island.green : null),
      minimal:
        share === null ? (
          glyph(18)
        ) : (
          <ZStack>
            {kit.gauge(share, 28, kit.island.blue)}
            {position !== null && position < 100 ? kit.digits(String(position), 11) : null}
          </ZStack>
        ),
      expandedLeading: kit.islandSide(glyph(18), "leading"),
      expandedTrailing: <Text> </Text>,
      expandedBottom: card(
        called
          ? { accent: null, text: kit.island.green, soft: null }
          : { accent: kit.island.blue, text: null, soft: null },
        kit.bottomMods,
      ),
    });
  },
);

export const QueueActivity = createLiveActivity<QueueLiveProps>(
  LIVE_ACTIVITY_WIDGET_NAMES.queue,
  QueueActivityLayout,
);
