import { Image } from "expo-image";
import { useCallback, useRef } from "react";
import { Text, View } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import { activityTile } from "@/components/activity-hero";
import { Logo, logoCorner } from "@/components/company-logo";
import { KindBadged } from "@/components/kind-badged";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { PERSON_PHOTO } from "@/components/profile-rows";
import {
  runSwipeAction,
  type SwipeAction,
  SwipeActionRow,
  swipeActions,
} from "@/components/swipe-action-row";
import { SymbolView } from "@/components/symbol";
import { activityKindSymbol } from "@/lib/activity-kind-symbol";
import { eventDayKey, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { mascotPose } from "@/lib/mascot-avatar";
import {
  type InboxItem,
  notificationKind,
  notificationText,
  subjectParts,
} from "@/lib/notification-item";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { colors, radius, space, type } from "@/theme";

const DOT = 8;
const LINES = 3;

/** H50: an inbox message: who says it, the sentence with its date, and what it is about. */
export function NotificationRow({
  item,
  expanded,
  gutter,
  onPress,
  busy,
  onDelete,
  onToggleRead,
  scrollGesture,
}: {
  item: InboxItem;
  /** Undefined when a tap opens another page: the message is then never cut. */
  expanded: boolean | undefined;
  /** The page's side margin: the row reaches both edges so its actions do too. */
  gutter: number;
  onPress: () => void;
  busy: boolean;
  onDelete: () => void;
  onToggleRead: () => void;
  scrollGesture?: NativeGesture;
}) {
  const { t } = useLocale();
  const written = notificationText(item.payload);
  const subject = written.subject ?? categoryLabel(item.category, t);
  const when = useWhen(item.created_at);
  const unread = !item.read_at;
  // The swipe gesture and the row's own press both listen on the same touch: without this guard,
  // releasing a swipe that snaps back would also open the row.
  const swiping = useRef(false);
  const stopSwiping = useCallback(() => {
    setTimeout(() => {
      swiping.current = false;
    }, 50);
  }, []);

  const leading: SwipeAction = {
    icon: unread ? "envelope" : "envelope.badge.fill",
    label: unread ? t("alertsMarkRead") : t("alertsMarkUnread"),
    color: colors.accent,
    onPress: onToggleRead,
    closeOnPress: true,
  };
  const trailing: SwipeAction = {
    icon: "trash.fill",
    label: t("notificationsDelete"),
    color: colors.destructive,
    onPress: onDelete,
  };

  return (
    <SwipeActionRow
      interactive
      enabled={!busy}
      scrollGesture={scrollGesture}
      onDragStart={() => {
        swiping.current = true;
      }}
      onSettle={stopSwiping}
      leading={leading}
      trailing={trailing}
    >
      <PressableFeedback
        accessibilityRole="button"
        accessibilityLabel={[unread ? t("notificationsUnread") : null, subject, when, written.body]
          .filter(Boolean)
          .join(". ")}
        accessibilityState={{ busy, expanded }}
        accessibilityActions={swipeActions([leading, trailing])}
        onAccessibilityAction={runSwipeAction([leading, trailing])}
        feedback="row"
        onPress={() => {
          if (swiping.current || busy) return;
          void haptic("light");
          onPress();
        }}
        style={{
          alignItems: "flex-start",
          flexDirection: "row",
          gap: space.lg,
          paddingHorizontal: gutter,
          paddingVertical: space.md,
        }}
      >
        {unread ? (
          <View
            testID="notification-unread-dot"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              backgroundColor: colors.accent,
              borderRadius: radius.full,
              height: DOT,
              left: (gutter - DOT) / 2,
              position: "absolute",
              top: space.md + (PERSON_PHOTO - DOT) / 2,
              width: DOT,
            }}
          />
        ) : null}
        <Speaker item={item} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Text style={{ ...type.callout, color: colors.label }}>
            {subjectParts(item.payload, subject).map((part, index) => (
              <Text
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence never move
                key={index}
                style={{ fontWeight: part.strong ? "600" : "400" }}
              >
                {part.text}
              </Text>
            ))}
            <Text style={{ color: colors.secondaryLabel }}>{` ${when}`}</Text>
          </Text>
          {written.body ? (
            <Text
              selectable={expanded !== false || SELECTABLE_WHEN_CUT}
              numberOfLines={expanded === false ? LINES : undefined}
              style={{ ...type.callout, color: colors.secondaryLabel }}
            >
              {written.body}
            </Text>
          ) : null}
        </View>
        <Subject about={item.about} />
      </PressableFeedback>
    </SwipeActionRow>
  );
}

function Speaker({ item }: { item: InboxItem }) {
  const { actor } = item;
  const kind = notificationKind(item);
  return (
    <KindBadged size={PERSON_PHOTO} symbol={kind.symbol} fill={kind.fill}>
      {actor ? (
        <PersonAvatar
          size={PERSON_PHOTO}
          userId={actor.id}
          name={actor.name}
          uri={actor.photoUrl}
        />
      ) : (
        <Image
          accessible={false}
          contentFit="cover"
          source={mascotPose(kind.pose)}
          style={{
            backgroundColor: kind.ground,
            borderRadius: PERSON_PHOTO / 2,
            height: PERSON_PHOTO,
            width: PERSON_PHOTO,
          }}
        />
      )}
    </KindBadged>
  );
}

function Subject({ about }: { about: InboxItem["about"] }) {
  if (!about) return null;
  if (about.kind === "company" || about.logoUrl)
    return <Logo profile={{ logoUrl: about.logoUrl }} size={PERSON_PHOTO} />;
  const [from, to] = activityTile(about.type);
  return (
    <View
      testID="notification-activity"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        alignItems: "center",
        borderCurve: "continuous",
        borderRadius: logoCorner(PERSON_PHOTO),
        experimental_backgroundImage: `linear-gradient(to bottom right, ${from}, ${to})`,
        height: PERSON_PHOTO,
        justifyContent: "center",
        width: PERSON_PHOTO,
      }}
    >
      <SymbolView
        accessible={false}
        name={activityKindSymbol(about.type)}
        size={20}
        tintColor={colors.onBadge}
      />
    </View>
  );
}

/** The time for today's, which is most of an event; the day for the rest. */
function useWhen(instant: string) {
  const { language } = useLocale();
  const zone = useEventTimeZone();
  const today = eventDayKey(instant, zone) === eventDayKey(Date.now(), zone);
  const label = formatEventTime(
    instant,
    language,
    today ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric" },
    zone,
  );
  // One word, or "28" could end a line and "Oct" start the next.
  return label.replace(/ /g, "\u00a0");
}

function categoryLabel(category: string, t: ReturnType<typeof useLocale>["t"]) {
  if (category === "announcements") return t("notificationsAnnouncements");
  if (category.startsWith("schedule")) return t("notificationsActivityReminders");
  if (category === "helpdesk") return t("helpDesk");
  return t("notificationsApplications");
}
