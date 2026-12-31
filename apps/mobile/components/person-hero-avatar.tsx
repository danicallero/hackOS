import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  SuctionNeck,
  SuctionVeil,
  softCopySource,
  suctionBlur,
  useAvatarIsland,
} from "@/components/avatar-suction";
import { PersonAvatar } from "@/components/person-avatar";
import { apiImageSource } from "@/lib/directory";
import { mascotAvatar } from "@/lib/mascot-avatar";
import { type ProfileRect, profileSuctionDistance, profileSuctionPose } from "@/lib/profile-page";
import { radius } from "@/theme";

/** The avatar starts into the island this far from it, in its own sizes. */
const REACH = 1.1;
const WINDOW_ORIGIN = { x: 0, y: 0 };
const NOWHERE: ProfileRect = { left: 0, top: 0, width: 0, height: 0 };

/** H22, H55: the photo of `PersonHeroPage`, drawn into the camera or the top edge as on a profile. */
export function PersonHeroAvatar({
  userId,
  name,
  uri,
  size,
  page,
  scroll,
  startsAtTop,
  inSheet,
  placement,
  onDrained,
}: {
  userId: number;
  name: string;
  uri: string | null;
  size: number;
  page: RefObject<View | null>;
  /** The page's native scroll offset; NaN until it is known. */
  scroll: SharedValue<number>;
  /** The page's content starts at offset 0, so a short way to the island is known. */
  startsAtTop: boolean;
  /** A sheet's own window hides that it starts under the display's edge, so its page tells. */
  inSheet: boolean;
  /** Changes when something above moves the avatar, whose own layout then stays the same. */
  placement: string;
  onDrained: (drained: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const holder = useRef<View>(null);
  const [rest, setRest] = useState<ProfileRect | null>(null);
  const [origin, setOrigin] = useState(WINDOW_ORIGIN);
  const [sourceWidth, setSourceWidth] = useState(0);
  const measure = useCallback(() => {
    if (!page.current) return;
    holder.current?.measureLayout(page.current, (left, top, width, height) =>
      setRest((current) =>
        current?.left === left && current.top === top && current.width === width
          ? current
          : { left, top, width, height },
      ),
    );
    page.current.measureInWindow((x, y) =>
      setOrigin((current) => (current.x === x && current.y === y ? current : { x, y })),
    );
  }, [page]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new placement is a new measure.
  useEffect(measure, [measure, placement]);
  const centreX = rest ? rest.left + rest.width / 2 : 0;
  const island = useAvatarIsland({ origin, centreX, safeTop: insets.top });
  const picture = useMemo(
    () => ({
      source: uri ? softCopySource(apiImageSource(uri)) : mascotAvatar(userId, name),
      blur: suctionBlur(sourceWidth, size),
    }),
    [uri, userId, name, sourceWidth, size],
  );
  const active = rest !== null && island !== null && !inSheet && !reduceMotion;
  const frame = island ?? NOWHERE;
  const own = rest ?? NOWHERE;
  const reach = Math.max(
    1,
    Math.min(
      size * REACH,
      startsAtTop ? profileSuctionDistance(own, frame) : Number.POSITIVE_INFINITY,
    ),
  );
  /** Where the way in starts: straight below the island, at `reach` of it. */
  const start = useMemo(
    () => ({ ...own, top: frame.top + frame.height / 2 + reach - own.height / 2 }),
    [own, frame, reach],
  );
  const pose = useDerivedValue(() =>
    active && !Number.isNaN(scroll.value)
      ? profileSuctionPose(Math.max(0, start.top - (own.top - scroll.value)), start, frame, reach)
      : null,
  );
  const scale = useDerivedValue(() => {
    const p = pose.value;
    return p && p.suction > 0 ? (p.radius * 2) / size : 1;
  });
  const top = useDerivedValue(() => {
    const p = pose.value;
    return p && p.suction > 0 ? p.centreY - p.radius : own.top - scroll.value;
  });
  // The page scrolls the avatar: this gives back what the way in does not follow.
  const placed = useAnimatedStyle(() => {
    const p = pose.value;
    if (!p || p.suction <= 0) return { opacity: 1, transform: [] };
    return {
      opacity: p.suction < 1 ? 1 : 0,
      transform: [
        { translateX: p.centreX - (own.left + own.width / 2) },
        { translateY: p.centreY - (own.top - scroll.value + own.height / 2) },
        { scale: Math.max(0.001, scale.value) },
      ],
    };
  });
  /** The page's own coordinates, inside a scroll view that moves. */
  const pageSpace = useAnimatedStyle(() => ({
    transform: [{ translateY: Number.isNaN(scroll.value) ? 0 : scroll.value }],
  }));
  useAnimatedReaction(
    () => !active || (pose.value?.suction ?? 0) >= 1,
    (next, previous) => {
      if (next !== previous) runOnJS(onDrained)(next);
    },
  );
  return (
    <View ref={holder} collapsable={false} onLayout={measure} style={{ height: size, width: size }}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[{ left: -own.left, position: "absolute", top: -own.top }, pageSpace]}
        >
          <SuctionNeck pose={pose} island={frame} picture={picture} />
        </Animated.View>
      ) : null}
      <Animated.View
        style={[
          { borderRadius: radius.full, height: size, overflow: "hidden", width: size },
          placed,
        ]}
      >
        <PersonAvatar
          testID="person-avatar"
          userId={userId}
          name={name}
          uri={uri}
          size={size}
          onPhotoWidth={setSourceWidth}
        />
        {active ? (
          <SuctionVeil pose={pose} island={frame} top={top} scale={scale} picture={picture} />
        ) : null}
      </Animated.View>
    </View>
  );
}
