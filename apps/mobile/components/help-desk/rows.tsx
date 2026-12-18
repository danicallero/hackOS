import { type Href, Link } from "expo-router";
import {
  Children,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Section } from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { type MetaSegment, ProjectRow } from "@/components/project-ui";
import { SymbolView } from "@/components/symbol";
import type { HelperCard, HelpRequest } from "@/lib/help-desk";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { StateTone } from "@/lib/projects";
import { colors, motion, radius, space, type } from "@/theme";

/**
 * How a request's state reads wherever it appears: one symbol and one label, coloured by `tone`
 * (none for a canceled request, which stays quiet). Open and claimed are the live states;
 * resolved and canceled are closed.
 */
export const HELP_STATUS: Record<
  HelpRequest["status"],
  {
    label: MessageKey;
    icon: "hourglass" | "figure.walk" | "checkmark.circle" | "xmark.circle";
    tone?: StateTone;
    closed: boolean;
  }
> = {
  open: {
    label: "helpNotClaimed",
    icon: "hourglass",
    tone: "warning",
    closed: false,
  },
  claimed: {
    label: "helpClaimed",
    icon: "figure.walk",
    tone: "success",
    closed: false,
  },
  resolved: {
    label: "helpResolved",
    icon: "checkmark.circle",
    tone: "success",
    closed: true,
  },
  cancelled: {
    label: "helpCancelled",
    icon: "xmark.circle",
    closed: true,
  },
};

const chevron = (
  <SymbolView
    name="chevron.right"
    tintColor={colors.tertiaryLabel}
    size={12}
    weight="semibold"
    accessible={false}
  />
);

/** Who asked: always the one requester. */
export function requestOwner(request: HelpRequest, fallback: string): string {
  return request.requester?.displayName ?? fallback;
}

/** A small symbol and its text, the unit of a row's meta line. */
function Meta({ icon, text }: { icon: ComponentProps<typeof SymbolView>["name"]; text: string }) {
  return (
    <View style={{ alignItems: "center", flexDirection: "row", flexShrink: 1, gap: space.xxs }}>
      <SymbolView name={icon} tintColor={colors.secondaryLabel} size={12} accessible={false} />
      <Text
        numberOfLines={1}
        style={{ ...type.footnote, color: colors.secondaryLabel, flexShrink: 1 }}
      >
        {text}
      </Text>
    </View>
  );
}

/**
 * One help request in the My Projects row language: what was asked (two lines at most), then one
 * meta line that opens with the state (and the queue position while waiting) and the place or
 * challenge. Others' requests lead with the requester's photo; one's own have no leading mark.
 */
export function RequestRow({
  request,
  onPress,
  own = false,
}: {
  request: HelpRequest;
  onPress: () => void;
  own?: boolean;
}) {
  const { t } = useLocale();
  const status = HELP_STATUS[request.status];
  const owner = requestOwner(request, t("helpRequester"));
  const context = own
    ? (request.challenge?.name ?? request.topics.map((topic) => topic.name).join(", "))
    : request.location;
  const state = request.queuePosition
    ? `${t(status.label)}, #${request.queuePosition}`
    : t(status.label);
  const meta: MetaSegment[] = [
    { icon: status.icon, text: state, tone: status.tone, shrinks: true },
    ...(context
      ? [{ icon: own ? "flag" : "mappin.and.ellipse", text: context, shrinks: true } as const]
      : []),
  ];
  return (
    <ProjectRow
      name={request.description.trim() || context}
      titleLines={2}
      meta={meta}
      leading={
        own || !request.requester ? undefined : (
          <PersonAvatar
            userId={request.requester.userId}
            size={40}
            name={owner}
            uri={`/api/users/${request.requester.userId}/photo`}
          />
        )
      }
      onPress={onPress}
    />
  );
}

/** Whether a helper can be found right now: their schedule and the venue door (H24) apart. */
export function helperNowLabel(helper: HelperCard, t: (key: MessageKey) => string): string {
  const presence = t(helper.present ? "helpInside" : "helpOutside");
  return helper.scheduledNow ? `${t("helpScheduledNow")}, ${presence}` : presence;
}

/** H63: a neutral, readable label for the person's actual public role. */
export function RoleBadge({ role }: { role: string | null }) {
  if (!role) return null;
  return (
    <View
      style={{
        alignSelf: "center",
        backgroundColor: colors.accentSurface,
        borderRadius: radius.full,
        paddingHorizontal: space.sm,
        paddingVertical: space.xxs,
        flexShrink: 1,
      }}
    >
      <Text style={{ ...type.footnote, fontWeight: "600", color: colors.interactiveText }}>
        {role}
      </Text>
    </View>
  );
}

/** H63: the affiliated company is its own profile section before categories. */
export function HelperCompany({ helper }: { helper: HelperCard }) {
  const { t } = useLocale();
  if (!helper.affiliation) return null;
  return (
    <Section title={t("helpCompany")}>
      <View
        style={{ alignItems: "center", flexDirection: "row", gap: space.md, padding: space.lg }}
      >
        <PersonAvatar
          size={40}
          name={helper.affiliation}
          uri={helper.affiliationLogoUrl}
          kind="sponsor"
        />
        <Text selectable style={{ ...type.body, color: colors.label, flex: 1 }}>
          {helper.affiliation}
        </Text>
      </View>
    </Section>
  );
}

/** Presence is an actual state, never a plan: an explicit label and symbol. */
export function HelperPresence({
  helper,
  compact = false,
  quiet = false,
}: {
  helper: HelperCard;
  compact?: boolean;
  /**
   * On a person's page: a quiet line whose words carry the meaning in the label colour, which
   * keeps its contrast on any wash; the green is only a small dot (#935).
   */
  quiet?: boolean;
}) {
  const { t } = useLocale();
  if (quiet)
    return (
      <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
        <View
          style={{
            backgroundColor: helper.present ? colors.success : colors.tertiaryLabel,
            borderRadius: radius.full,
            height: 7,
            width: 7,
          }}
        />
        <Text style={{ ...type.footnote, color: colors.secondaryLabel }}>
          {t(helper.present ? "helpInsideShort" : "helpOutsideShort")}
        </Text>
      </View>
    );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
      <SymbolView
        name={helper.present ? "checkmark.circle.fill" : "circle"}
        tintColor={helper.present ? colors.success : colors.secondaryLabel}
        size={compact ? 13 : 15}
        accessible={false}
      />
      <Text
        style={{
          ...(compact ? type.footnote : type.subhead),
          color: helper.present ? colors.label : colors.secondaryLabel,
          fontWeight: "600",
          flexShrink: 1,
        }}
      >
        {t(
          compact
            ? helper.present
              ? "helpInsideShort"
              : "helpOutsideShort"
            : helper.present
              ? "helpInside"
              : "helpOutside",
        )}
      </Text>
    </View>
  );
}

const COLLAPSE_EASING = Easing.bezier(0.25, 0.1, 0.25, 1);

function GroupChevron({ expanded }: { expanded: boolean }) {
  const reducedMotion = useReducedMotion();
  const rotation = useSharedValue(expanded ? 90 : 0);
  useEffect(() => {
    const target = expanded ? 90 : 0;
    rotation.value = reducedMotion
      ? target
      : withTiming(target, { duration: motion.duration.fast });
  }, [expanded, reducedMotion, rotation]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));
  return (
    <Animated.View style={style}>
      <SymbolView
        name="chevron.right"
        tintColor={colors.secondaryLabel}
        size={13}
        weight="semibold"
        accessible={false}
      />
    </Animated.View>
  );
}

/** Smoothly opens and closes a section's rows while unmounting them once collapsed. */
function CollapsibleBody({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(expanded);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const measuredHeight = useSharedValue(0);
  const isAnimating = useSharedValue(false);
  const progress = useSharedValue(expanded ? 1 : 0);
  const animToken = useRef(0);
  const firstMount = useRef(true);

  if (expanded && !mounted) {
    setMounted(true);
  }

  const finishAnimation = useCallback((token: number, open: boolean) => {
    if (token !== animToken.current) return;
    if (!open && !expandedRef.current) setMounted(false);
  }, []);

  useEffect(() => {
    if (firstMount.current) {
      firstMount.current = false;
      return;
    }
    const token = ++animToken.current;
    const height = measuredHeight.value;
    if (reducedMotion || height <= 0) {
      cancelAnimation(progress);
      isAnimating.value = false;
      progress.value = expanded ? 1 : 0;
      if (!expanded) setMounted(false);
      return;
    }
    isAnimating.value = true;
    progress.value = withTiming(
      expanded ? 1 : 0,
      { duration: motion.duration.base, easing: COLLAPSE_EASING },
      (finished) => {
        if (finished) {
          isAnimating.value = false;
          runOnJS(finishAnimation)(token, expanded);
        }
      },
    );
  }, [expanded, finishAnimation, isAnimating, measuredHeight, progress, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => {
    if (!isAnimating.value || measuredHeight.value <= 0) {
      return { opacity: 1 };
    }
    return {
      height: progress.value * measuredHeight.value,
      opacity: progress.value,
      overflow: "hidden",
    };
  });

  if (!mounted) return null;

  return (
    <Animated.View
      entering={
        !reducedMotion && !firstMount.current && measuredHeight.value <= 0
          ? FadeIn.duration(motion.duration.base)
          : undefined
      }
      style={containerStyle}
    >
      <View
        onLayout={(event) => {
          const next = event.nativeEvent.layout.height;
          if (next > 0) measuredHeight.value = next;
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** A group's heading as "Primary / count": the name in the label colour, the count in grey. */
export function GroupHeader({
  title,
  count,
  trailing,
  expanded,
  onToggle,
}: {
  title: string;
  count?: number;
  trailing?: ReactNode;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const content = (
    <>
      <Text
        accessibilityRole="header"
        style={{ ...type.title3, color: colors.label, flexShrink: 1 }}
      >
        {title}
        {count === undefined ? null : (
          <Text style={{ color: colors.secondaryLabel }}>{` / ${count}`}</Text>
        )}
      </Text>
      {trailing || onToggle ? (
        <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
          {trailing}
          {onToggle ? <GroupChevron expanded={!!expanded} /> : null}
        </View>
      ) : null}
    </>
  );
  const rowStyle = {
    alignItems: "center",
    flexDirection: "row",
    gap: space.sm,
    justifyContent: "space-between",
    paddingBottom: space.sm,
  } as const;
  if (onToggle) {
    return (
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={count === undefined ? title : `${title}, ${count}`}
        accessibilityState={{ expanded: !!expanded }}
        hitSlop={space.sm}
        onPress={onToggle}
        style={rowStyle}
      >
        {content}
      </PressableFeedback>
    );
  }
  return <View style={rowStyle}>{content}</View>;
}

/**
 * An open group: its heading, then rows parted by hairlines, no card. `flush` is for rows that
 * bring their own side padding (the value rows), so the group's text edge stays the page's.
 */
export function HelpGroup({
  title,
  count,
  flush = false,
  trailing,
  expanded = true,
  onToggle,
  children,
}: {
  title?: string;
  count?: number;
  flush?: boolean;
  trailing?: ReactNode;
  expanded?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const rows = Children.toArray(children);
  const body = (
    <View style={flush ? { marginHorizontal: -space.lg } : undefined}>
      {rows.map((row, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the rows inside
          key={index}
          style={{
            borderTopColor: colors.separator,
            borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
          }}
        >
          {row}
        </View>
      ))}
    </View>
  );
  return (
    <View>
      {title ? (
        <GroupHeader
          title={title}
          count={count}
          trailing={trailing}
          expanded={onToggle ? expanded : undefined}
          onToggle={onToggle}
        />
      ) : null}
      {onToggle ? <CollapsibleBody expanded={expanded}>{body}</CollapsibleBody> : body}
    </View>
  );
}

/** Where a hairline starts under helper rows: at the name, past the avatar. */
export const HELPER_ROW_INSET = 44 + space.md;

/** H63: an open row: avatar, name, then one meta line of role and company with where they are. */
export function HelperRow({ helper, href }: { helper: HelperCard; href: Href }) {
  const { t } = useLocale();
  const identity = [helper.visibleRoleName, helper.affiliation].filter(Boolean).join(", ");
  return (
    <Link href={href} asChild>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={[
          helper.displayName,
          helper.visibleRoleName,
          helper.affiliation,
          helperNowLabel(helper, t),
        ]
          .filter(Boolean)
          .join(", ")}
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.md,
          paddingVertical: space.md,
        }}
      >
        <Link.AppleZoom>
          <View>
            <PersonAvatar
              userId={helper.userId}
              size={44}
              name={helper.displayName}
              uri={helper.photoUrl}
            />
          </View>
        </Link.AppleZoom>
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text numberOfLines={2} style={{ ...type.body, fontWeight: "500", color: colors.label }}>
            {helper.displayName}
          </Text>
          <View
            style={{
              alignItems: "center",
              columnGap: space.md,
              flexDirection: "row",
              flexWrap: "wrap",
            }}
          >
            <HelperPresence helper={helper} compact />
            {identity ? <Meta icon="briefcase" text={identity} /> : null}
          </View>
        </View>
        {chevron}
      </PressableFeedback>
    </Link>
  );
}
