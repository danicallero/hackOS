import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import MaskedView from "@react-native-masked-view/masked-view";
import * as Device from "expo-device";
import { Image } from "expo-image";
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type LayoutChangeEvent,
  Platform,
  type ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { loadingImageStyle, useApiImage } from "@/components/person-avatar";
import { useOcclusionRegion } from "@/lib/fold-region";
import { haptic } from "@/lib/haptics";
import { mascotAvatar } from "@/lib/mascot-avatar";
import {
  PROFILE_AVATAR_COLLAPSE_DISTANCE,
  PROFILE_AVATAR_MERGE_PROGRESS,
  PROFILE_AVATAR_SIMPLE_MIN_SCALE,
  PROFILE_AVATAR_SNAP_REST_VELOCITY,
  PROFILE_GOOEY_MARGIN,
  type ProfileCameraCutoutFrame,
  profileAvatarCarry,
  profileAvatarCarryDistance,
  profileAvatarCollapseBounds,
  profileAvatarContentFrame,
  profileAvatarContentRadii,
  profileAvatarCoverOpacity,
  profileAvatarMinContentHeight,
  profileAvatarMorphPath,
  profileAvatarRestingOffsetBound,
  profileAvatarSimpleTransform,
  profileAvatarSnapDirection,
  profileAvatarSnapOffset,
  profileGooeyFrame,
  profileGooeyProgress,
  resolveProfileCameraTarget,
} from "@/lib/profile-avatar-collapse";
import {
  PROFILE_PHOTO_REST,
  profilePhotoExpandedFrame,
  profilePhotoHeldOffset,
  profilePhotoPageShift,
  profilePhotoPullScale,
  profilePhotoShape,
  profilePhotoShouldExpand,
} from "@/lib/profile-photo-expansion";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import CameraCapabilities from "@/modules/camera-capabilities";
import type { DivisionRegion } from "@/modules/fold-region";
import { ProfileGooeyView } from "@/modules/profile-gooey";
import { colors } from "@/theme/colors";
import { motion } from "@/theme/tokens";

type ProfileAvatarFrame = ProfileCameraCutoutFrame;

/** Opening and closing the photo: critically damped, so it can be reversed at any point. */
const EXPANSION_SPRING = { duration: 400, dampingRatio: 1 } as const;

export type ProfileAvatarCollapseController = ReturnType<typeof useProfileAvatarCollapse>;

/**
 * Scroll-driven profile-avatar morph based on Telegram's PeerInfoHeaderNode:
 * the scroll offset drives one mask/cover progress value, with an always-clipped
 * avatar, a cutout-sized black backing and a dark radial gradient on top.
 *
 * An avatar far below the camera first rides up with the content, unchanged,
 * until it reaches the pose where the morph starts (`carryDistance`), so it
 * never outruns the text (#935). A released drag never leaves the morph
 * half-way: it settles at fully expanded or fully collapsed. Pass the
 * screen's own scroll ref when it has one; otherwise spread the returned
 * `scrollRef` onto the scroll view.
 * A screen under a shown native header passes its `headerHeight`, which the
 * automatic inset adds to the true top. Spread `contentMinHeight` onto the
 * content container so a short page still reaches the collapsed rest.
 *
 * Without a camera cutout to morph into, or under Reduce Motion, the avatar
 * instead stays in the content (`simple`): no overlay, snap or haptics. Pass
 * `onNameLayout` to the view right below the anchor, in the same parent, so
 * the avatar leaves with the content before that view reaches it.
 *
 * With a real photo on screen (`ProfilePhotoExpansion`), pulling down past the
 * top opens it whole and `onExpand` runs: the page's refresh, since that pull is
 * no longer the refresh control's.
 */
export function useProfileAvatarCollapse(
  screenScrollRef?: RefObject<ScrollView | null>,
  {
    headerHeight = 0,
    cameraCutoutFrame,
    insetAdjusted = true,
    onExpand,
  }: {
    headerHeight?: number;
    /** Window coordinates of an OEM camera cutout, overriding detection. */
    cameraCutoutFrame?: ProfileCameraCutoutFrame | null;
    /**
     * False when the screen pads its own content instead of letting iOS add an
     * automatic inset: the true top is then offset 0 and never moves, so a
     * canceled swipe-to-dismiss (which briefly changes an automatic inset)
     * cannot shift the page and half-collapse the avatar.
     */
    insetAdjusted?: boolean;
    /** Runs each time the photo opens, however it was opened. */
    onExpand?: () => void;
  } = {},
) {
  const scrollOffset = useSharedValue(0);
  const overscroll = useSharedValue(0);
  const contentOffset = useSharedValue(0);
  const restingOffset = useSharedValue(0);
  const hasDragged = useSharedValue(false);
  // Only a user drag arms the snap, so programmatic scrolls are left alone.
  const snapArmed = useSharedValue(false);
  // Last non-zero scroll delta: the direction of the drag or momentum (#935).
  const lastDelta = useSharedValue(0);
  // Set at the collapsed rest; the next pull out of it taps once (#935).
  const stretchArmed = useSharedValue(false);
  // Content height minus the viewport: an offset the page surely reaches.
  const maxOffset = useSharedValue(Number.POSITIVE_INFINITY);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const [viewport, setViewport] = useState(0);
  const ownScrollRef = useRef<ScrollView>(null);
  const scrollRef = screenScrollRef ?? ownScrollRef;
  const reduceMotion = useReducedMotion();
  const safeAreaTop = useSafeAreaInsets().top;
  const target = useProfileCameraTarget(cameraCutoutFrame, safeAreaTop);
  const lateralIsland = useLateralIsland();
  const simple = reduceMotion || lateralIsland || !target.hasCutout;
  // No shrink on a foldable's side-column island either (#935).
  const staticAvatar = reduceMotion || lateralIsland;
  // Layout gap between the anchor's bottom and the view below it (`simple`).
  const anchorBottom = useRef<number | null>(null);
  const anchorLayoutTop = useRef<number | null>(null);
  const nameTop = useRef<number | null>(null);
  // The name's top edge in the overlay's coordinates at rest; negative until
  // both it and the anchor are measured. The overlay never paints below it.
  const nameBoundary = useSharedValue(-1);
  const [simpleGap, setSimpleGap] = useState(0);
  const updateSimpleGap = useCallback(() => {
    if (anchorBottom.current === null || nameTop.current === null) return;
    setSimpleGap(Math.max(0, nameTop.current - anchorBottom.current));
  }, []);
  const hostRef = useRef<View>(null);
  const anchorRef = useRef<View>(null);
  const [hostOrigin, setHostOrigin] = useState({ x: 0, y: 0 });
  const [anchorFrame, setAnchorFrame] = useState<ProfileAvatarFrame | null>(null);
  // The anchor and the name are siblings, so their layout offsets place the
  // name relative to the anchor's measured overlay frame.
  const updateNameBoundary = useCallback(
    (anchorTop: number) => {
      if (anchorLayoutTop.current === null || nameTop.current === null) return;
      nameBoundary.value = anchorTop + nameTop.current - anchorLayoutTop.current;
    },
    [nameBoundary],
  );
  // Plain scroll before the morph starts (#935). The Android gooey view keeps
  // its own rise with the content, so only the island mask carries.
  const carryDistance =
    anchorFrame && !simple && !usesProfileGooey()
      ? profileAvatarCarryDistance(anchorFrame.width, anchorFrame, {
          left: target.left - hostOrigin.x,
          top: target.top - hostOrigin.y,
          width: target.width,
          height: target.height,
        })
      : 0;
  const carry = useSharedValue(0);
  useEffect(() => {
    carry.value = carryDistance;
  }, [carry, carryDistance]);

  const side = useSideInsets();
  const [paneWidth, setPaneWidth] = useState(0);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const expandedFrame = useMemo(
    () =>
      anchorFrame && photoLoaded
        ? profilePhotoExpandedFrame({
            paneWidth,
            paneHeight: viewport,
            side: { left: side.left, right: side.right },
            topInset: Math.max(0, Math.max(safeAreaTop, headerHeight) - hostOrigin.y),
            avatarSize: anchorFrame.width,
          })
        : null,
    [
      anchorFrame,
      headerHeight,
      hostOrigin.y,
      paneWidth,
      photoLoaded,
      safeAreaTop,
      side.left,
      side.right,
      viewport,
    ],
  );
  const expandable = expandedFrame !== null;
  const pageShift =
    anchorFrame && expandedFrame
      ? profilePhotoPageShift(expandedFrame, anchorFrame.top + anchorFrame.height)
      : 0;
  const expansion = useSharedValue(PROFILE_PHOTO_REST);
  const open = useSharedValue(false);
  const canExpand = useSharedValue(false);
  const touching = useSharedValue(false);
  /** Visible elastic pull past the true top (≥0), on both platforms. */
  const pull = useSharedValue(0);
  const [expanded, setExpanded] = useState(false);
  const onExpandRef = useRef(onExpand);
  onExpandRef.current = onExpand;
  // Layout that changed while the photo was open is measured once it has closed.
  const remeasure = useRef(() => {});
  const expansionCommitted = useCallback((next: boolean) => {
    setExpanded(next);
    if (!next) {
      remeasure.current();
      return;
    }
    void haptic("medium");
    onExpandRef.current?.();
  }, []);
  const moveExpansion = (next: boolean) => {
    "worklet";
    if (open.value === next) return;
    open.value = next;
    const target = next ? 1 : PROFILE_PHOTO_REST;
    if (reduceMotion) {
      expansion.value = withTiming(target, {
        duration: motion.duration.base,
        reduceMotion: ReduceMotion.Never,
      });
    } else {
      // Nothing is held back at the top, so opening starts from the circle without a dead stretch.
      if (next && expansion.value < 0) expansion.value = 0;
      expansion.value = withSpring(target, EXPANSION_SPRING);
    }
    runOnJS(expansionCommitted)(next);
  };
  /** Commit the photo open or closed from the live scroll and pull. */
  const trackExpansion = (offset: number) => {
    "worklet";
    moveExpansion(
      profilePhotoShouldExpand(open.value, canExpand.value, touching.value, offset, pull.value),
    );
  };
  const collapseExpansion = useRef(() => {});
  collapseExpansion.current = () => moveExpansion(false);
  useEffect(() => {
    canExpand.value = expandable;
    // The photo was removed, or a rotation left it no room.
    if (!expandable) collapseExpansion.current();
  }, [canExpand, expandable]);

  const scrollToOffset = useCallback(
    (y: number) => scrollRef.current?.scrollTo({ animated: !reduceMotion, y }),
    [reduceMotion, scrollRef],
  );

  // One tap as the photo starts merging into the camera cutout, and one as
  // a collapsed avatar starts stretching back out of it (#935).
  const mergeHaptic = useCallback(() => void haptic("medium"), []);

  // Plain locals so the scroll worklets capture them explicitly.
  const collapseDistance = PROFILE_AVATAR_COLLAPSE_DISTANCE;
  const restVelocity = PROFILE_AVATAR_SNAP_REST_VELOCITY;
  const mergeProgressOffset = PROFILE_AVATAR_COLLAPSE_DISTANCE * PROFILE_AVATAR_MERGE_PROGRESS;
  // Tolerance around the collapsed rest before a pull counts (points).
  const stretchSlop = 2;
  const platform = Platform.OS;

  const settle = (offset: number, velocity: number) => {
    "worklet";
    snapArmed.value = false;
    // The plain collapse has no half-morphed state to leave.
    if (simple) return;
    const direction = profileAvatarSnapDirection(lastDelta.value, velocity, platform);
    const target = profileAvatarSnapOffset(
      offset,
      restingOffset.value,
      direction,
      collapseDistance,
      maxOffset.value,
      carry.value,
    );
    if (target === null) return;
    runOnJS(scrollToOffset)(target);
  };

  const onScroll = useAnimatedScrollHandler(
    {
      onBeginDrag: (event) => {
        // The first drag usually starts at the top, even when the inset's
        // own scroll event arrived before this handler was attached.
        if (!hasDragged.value)
          restingOffset.value = Math.min(restingOffset.value, event.contentOffset.y);
        hasDragged.value = true;
        snapArmed.value = true;
        lastDelta.value = 0;
        if (platform === "ios") touching.value = true;
      },
      onScroll: (event) => {
        // Capture automatic inset adjustments before the first gesture.
        // A later pull-to-refresh bounce must not redefine the resting offset.
        if (!hasDragged.value)
          restingOffset.value = Math.min(restingOffset.value, event.contentOffset.y);
        const delta = event.contentOffset.y - contentOffset.value;
        if (delta !== 0) lastDelta.value = delta;
        contentOffset.value = event.contentOffset.y;
        const previous = scrollOffset.value;
        const relative = event.contentOffset.y - restingOffset.value;
        scrollOffset.value = Math.max(0, relative);
        // The pull-down bounce, for the ambient hero to keep itself pinned.
        overscroll.value = Math.min(0, relative);
        if (platform === "ios") pull.value = Math.max(0, -relative);
        trackExpansion(scrollOffset.value);
        // The plain collapse never meets a camera cutout.
        if (simple) return;
        // Tap once each time the photo reaches the island on the way up, and
        // as soon as a collapsed avatar starts stretching out on the way down.
        const current = scrollOffset.value;
        const mergeOffset = carry.value + mergeProgressOffset;
        // A photo still closing holds the avatar back: the reaction below taps when it arrives.
        if (
          expansion.value <= PROFILE_PHOTO_REST &&
          previous < mergeOffset &&
          current >= mergeOffset
        )
          runOnJS(mergeHaptic)();
        // A snap can settle a fraction of a point short of the collapsed rest,
        // so arm near it and fire once the pull clearly leaves it.
        const collapsed = carry.value + collapseDistance;
        if (current >= collapsed - stretchSlop) stretchArmed.value = true;
        else if (stretchArmed.value && current < collapsed - 2 * stretchSlop) {
          stretchArmed.value = false;
          runOnJS(mergeHaptic)();
        }
      },
      onEndDrag: (event) => {
        if (platform === "ios") touching.value = false;
        const velocity = event.velocity?.y ?? 0;
        // A moving release decelerates first; its momentum end decides.
        if (Math.abs(velocity) >= restVelocity) return;
        settle(event.contentOffset.y, velocity);
      },
      onMomentumEnd: (event) => {
        // Momentum follows its own direction, which the last delta tracks.
        if (snapArmed.value) settle(event.contentOffset.y, 0);
      },
    },
    [scrollToOffset, mergeHaptic, simple, reduceMotion, expansionCommitted],
  );
  useAnimatedReaction(
    () =>
      simple || expansion.value <= PROFILE_PHOTO_REST
        ? null
        : profilePhotoHeldOffset(scrollOffset.value, carry.value, expansion.value),
    (current, previous) => {
      if (current === null || previous === null) return;
      const mergeOffset = carry.value + mergeProgressOffset;
      if (previous < mergeOffset && current >= mergeOffset) runOnJS(mergeHaptic)();
    },
    [mergeHaptic, mergeProgressOffset, simple],
  );

  const measureFrame = useRef<number | null>(null);
  // Fabric measures the committed shadow tree, whose scroll state trails the
  // live offset. Mixing a measurement taken during a scroll (the gear's jump
  // to the top and scroll to preferences, a fling) with the offset read when
  // it lands bakes the scrolled distance into the anchor, drawing the mask
  // away from the hidden avatar (#935). Measure only once the offset has held
  // still for a frame, and retry if it moved before the result arrived.
  // A pull-down bounce moves the content (and stretches the photo) while the
  // clamped scroll offset stays 0, so a measurement taken then saves the anchor
  // too low and too big: the avatar stayed below its slot and its photo shrank
  // inside the mask. Wait until the content is back at or above its rest: the
  // measurement is left pending and taken once it gets there (`bounceSettled`).
  const measureAfterBounce = useSharedValue(false);
  const measureAnchor = useCallback(
    function measure() {
      if (measureFrame.current !== null) cancelAnimationFrame(measureFrame.current);
      const offset = scrollOffset.value;
      const raw = contentOffset.value;
      measureFrame.current = requestAnimationFrame(() => {
        measureFrame.current = null;
        const host = hostRef.current;
        const anchor = anchorRef.current;
        if (!host || !anchor || !host.measureInWindow || !anchor.measureInWindow) return;
        const bounced = () => contentOffset.value < restingOffset.value - 0.5 || pull.value > 0.5;
        const moved = () => contentOffset.value !== raw || bounced();
        // An open photo has moved the page away from the avatar's resting place.
        const displaced = () => open.value || expansion.value > PROFILE_PHOTO_REST;
        if (displaced()) return;
        if (bounced()) {
          measureAfterBounce.value = true;
          return;
        }
        if (moved()) {
          measure();
          return;
        }
        host.measureInWindow((hostX, hostY) => {
          anchor.measureInWindow((x, y, width, height) => {
            if (displaced()) return;
            if (moved()) {
              measure();
              return;
            }
            setHostOrigin((previous) =>
              previous.x === hostX && previous.y === hostY ? previous : { x: hostX, y: hostY },
            );
            const next = { left: x - hostX, top: y - hostY + offset, width, height };
            updateNameBoundary(next.top);
            setAnchorFrame((previous) =>
              previous &&
              previous.left === next.left &&
              previous.top === next.top &&
              previous.width === next.width &&
              previous.height === next.height
                ? previous
                : next,
            );
          });
        });
      });
    },
    [
      contentOffset,
      expansion,
      measureAfterBounce,
      open,
      pull,
      restingOffset,
      scrollOffset,
      updateNameBoundary,
    ],
  );
  useAnimatedReaction(
    () =>
      measureAfterBounce.value &&
      contentOffset.value >= restingOffset.value - 0.5 &&
      pull.value <= 0.5,
    (bounceSettled) => {
      if (!bounceSettled) return;
      measureAfterBounce.value = false;
      runOnJS(measureAnchor)();
    },
    [measureAnchor],
  );

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer);
      if (measureFrame.current !== null) cancelAnimationFrame(measureFrame.current);
    },
    [],
  );
  // A screen pushed in a stack or presented as a modal is still sliding when
  // it first lays out, so a single measurement leaves the host origin (and the
  // island target derived from it) offset. Re-measure once the transition ends.
  const measureAfterLayout = useCallback(() => {
    requestAnimationFrame(measureAnchor);
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [450, 900].map((delay) => setTimeout(measureAnchor, delay));
  }, [measureAnchor]);
  remeasure.current = measureAfterLayout;

  // iOS: seed the true top from the status-bar (or native header) overlap
  // once the host is measured, so it holds even when no scroll event preceded
  // a programmatic scroll or a remount restored the offset at y 0 (#935).
  useEffect(() => {
    if (Platform.OS !== "ios" || !insetAdjusted || !anchorFrame) return;
    const bound = profileAvatarRestingOffsetBound(safeAreaTop, hostOrigin.y, headerHeight);
    if (bound >= restingOffset.value) return;
    restingOffset.value = bound;
    const relative = contentOffset.value - bound;
    scrollOffset.value = Math.max(0, relative);
    overscroll.value = Math.min(0, relative);
  }, [
    anchorFrame,
    contentOffset,
    headerHeight,
    hostOrigin.y,
    insetAdjusted,
    overscroll,
    restingOffset,
    safeAreaTop,
    scrollOffset,
  ]);

  // The snap compares the collapsed rest with `contentHeight - viewport`, so
  // the floor uses the status-bar bound alone: a header only lowers the rest.
  const contentMinHeight =
    viewport > 0 && !simple
      ? profileAvatarMinContentHeight(
          viewport,
          Platform.OS === "ios" && insetAdjusted
            ? profileAvatarRestingOffsetBound(safeAreaTop, hostOrigin.y)
            : 0,
          carryDistance + PROFILE_AVATAR_COLLAPSE_DISTANCE,
        )
      : undefined;

  /** Scroll to the true top, for tab re-press (`useScrollToTop`). */
  const scrollToTopRef = useMemo(
    () => ({ current: { scrollToTop: () => scrollToOffset(restingOffset.value) } }),
    [restingOffset, scrollToOffset],
  );

  const updateMaxOffset = () => {
    if (contentHeight.current > 0 && viewportHeight.current > 0)
      maxOffset.value = contentHeight.current - viewportHeight.current;
  };

  /** Move a scroll left inside the morph by a non-drag (remount, focus) to the nearer rest. */
  const settleAtRest = useCallback(() => {
    if (simple) return;
    requestAnimationFrame(() => {
      const target = profileAvatarSnapOffset(
        contentOffset.value,
        restingOffset.value,
        0,
        PROFILE_AVATAR_COLLAPSE_DISTANCE,
        maxOffset.value,
        carry.value,
      );
      if (target !== null) scrollRef.current?.scrollTo({ animated: false, y: target });
    });
  }, [carry, contentOffset, maxOffset, restingOffset, scrollRef, simple]);

  /** Open or close the photo without the gesture. */
  const setPhotoExpanded = (next: boolean) => {
    if (next && !expandable) return;
    if (next && scrollOffset.value > 0)
      scrollRef.current?.scrollTo({ animated: false, y: restingOffset.value });
    moveExpansion(next);
  };

  return {
    anchorFrame,
    anchorRef,
    /** The photo is open, or opening. */
    expanded,
    expandedFrame,
    /** The photo has loaded and its pane has room for it. */
    expandable,
    expansion,
    open,
    pageShift,
    paneWidth,
    pull,
    reduceMotion,
    setPhotoLoaded,
    setPhotoExpanded,
    touching,
    trackExpansion,
    carryDistance,
    hostOrigin,
    contentMinHeight,
    hostRef,
    nameBoundary,
    onAnchorLayout: (event?: LayoutChangeEvent) => {
      const layout = event?.nativeEvent?.layout;
      if (layout) {
        anchorLayoutTop.current = layout.y;
        anchorBottom.current = layout.y + layout.height;
        updateSimpleGap();
      }
      measureAfterLayout();
    },
    onNameLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      nameTop.current = nativeEvent.layout.y;
      if (anchorFrame) updateNameBoundary(anchorFrame.top);
      updateSimpleGap();
    },
    onHostLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      viewportHeight.current = nativeEvent.layout.height;
      setViewport(nativeEvent.layout.height);
      const width = nativeEvent.layout.width ?? 0;
      // The open frame was made for the old pane, and the avatar has moved under it.
      if (width !== paneWidth) moveExpansion(false);
      setPaneWidth(width);
      updateMaxOffset();
      measureAfterLayout();
    },
    onScrollBeginDrag: measureAnchor,
    onContentSizeChange: (_width: number, height: number) => {
      contentHeight.current = height;
      updateMaxOffset();
      measureAfterLayout();
    },
    onScroll,
    /** Pull-down elastic offset (≤0), for a header that stays pinned through the bounce. */
    overscroll,
    /** Content offset of the true top (negative under an automatic inset). */
    restingOffset,
    scrollOffset,
    scrollRef,
    scrollToTopRef,
    settleAtRest,
    simple,
    simpleGap,
    staticAvatar,
    target,
  };
}

/** The system-reported camera island in window coordinates, inset to stay inside it. */
function islandFrameForRegion(region: DivisionRegion | null): ProfileCameraCutoutFrame | null {
  // H7: a top-connected occlusion is a notch, not a floating island. Its reserved area can
  // include padding below the hardware; use the notch target.
  if (!region || region.y <= 0 || region.width < 24 || region.height < 24) return null;
  const inset = 4;
  return {
    left: region.x + inset,
    top: region.y + inset,
    width: region.width - 2 * inset,
    height: region.height - 2 * inset,
  };
}

/**
 * A foldable iPhone's island sits in the side column, off the page's scroll
 * axis: there the photo stays a plain, unanimated part of the page (#935).
 */
function useLateralIsland(): boolean {
  const { width, height } = useWindowDimensions();
  const region = useOcclusionRegion();
  // biome-ignore lint/correctness/useExhaustiveDependencies: window size changes when the island moves.
  return useMemo(() => {
    const island = islandFrameForRegion(region);
    return island !== null && Math.abs(island.left + island.width / 2 - width / 2) > 40;
  }, [width, height, region]);
}

/**
 * The camera-area morph target in window coordinates. Android reads the real
 * cutout rects, re-read when the window size changes (rotation, resize).
 */
function useProfileCameraTarget(
  cameraCutoutFrame: ProfileCameraCutoutFrame | null | undefined,
  safeAreaTop: number,
) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const occlusionRegion = useOcclusionRegion();
  // biome-ignore lint/correctness/useExhaustiveDependencies: window size changes when the cutout moves.
  const displayCutoutRects = useMemo(() => {
    if (Platform.OS !== "android") return null;
    try {
      return CameraCapabilities?.getDisplayCutoutRects?.() ?? null;
    } catch {
      return null;
    }
  }, [screenHeight, screenWidth]);
  // iOS 27.1 reports the island where it really is (the side column on a foldable iPhone).
  const islandFrame = useMemo(() => islandFrameForRegion(occlusionRegion), [occlusionRegion]);
  return useMemo(
    () =>
      resolveProfileCameraTarget({
        cameraCutoutFrame: cameraCutoutFrame ?? islandFrame,
        displayCutoutRects,
        height: screenHeight,
        deviceName: Device.deviceName,
        modelId: Device.modelId,
        platform: Platform.OS,
        safeAreaTop,
        screenWidth,
      }),
    [cameraCutoutFrame, islandFrame, displayCutoutRects, safeAreaTop, screenHeight, screenWidth],
  );
}

/**
 * The original circle remains visible, riding with the content through the
 * carry, until the morph transfers it to the mask. In the plain collapse it
 * stays the only avatar: it holds still and shrinks until the view below
 * reaches it, then scrolls away with the page.
 */
export function ProfileAvatarCollapseAnchor({
  controller,
  children,
  size,
}: {
  controller: ProfileAvatarCollapseController;
  children?: ReactNode;
  size: number;
}) {
  const {
    scrollOffset,
    anchorFrame,
    carryDistance,
    expandable,
    expanded,
    expansion,
    open,
    pull,
    reduceMotion,
    simple,
    simpleGap,
    staticAvatar,
  } = controller;
  const minScale = PROFILE_AVATAR_SIMPLE_MIN_SCALE;
  const style = useAnimatedStyle(() => {
    const offset = profilePhotoHeldOffset(scrollOffset.value, carryDistance, expansion.value);
    // The photo layer covers the circle from its first frame; the camera badge on it fades out.
    const visible = reduceMotion
      ? open.value
        ? 0
        : 1
      : 1 - Math.min(1, profilePhotoShape(expansion.value) / ANCHOR_FADE);
    const growth = expandable && !reduceMotion ? profilePhotoPullScale(pull.value) : 1;
    // It scrolls with the content through the carry, so it keeps pace with
    // the text exactly, and hands over to the mask as the morph starts.
    if (!simple)
      return {
        opacity: anchorFrame && offset > carryDistance ? 0 : visible,
        transform: [{ translateY: 0 }, { scale: growth }],
      };
    const { translateY, scale } = profileAvatarSimpleTransform(
      offset,
      size,
      simpleGap,
      minScale,
      staticAvatar,
    );
    return { opacity: visible, transform: [{ translateY }, { scale: scale * growth }] };
  }, [
    anchorFrame,
    carryDistance,
    expandable,
    reduceMotion,
    scrollOffset,
    simple,
    simpleGap,
    size,
    staticAvatar,
  ]);
  return (
    <Animated.View
      ref={controller.anchorRef}
      collapsable={false}
      onLayout={controller.onAnchorLayout}
      // #934: the avatar inside is the photo menu, so its touches and its
      // accessibility label must reach it; the anchor itself stays inert.
      pointerEvents={expanded ? "none" : "box-none"}
      accessibilityElementsHidden={expanded}
      importantForAccessibility={expanded ? "no-hide-descendants" : "auto"}
      style={[{ height: size, width: size }, style]}
    >
      {children}
    </Animated.View>
  );
}

/** Android hole punch with the native module: the gooey view replaces the island mask. */
function usesProfileGooey() {
  return ProfileGooeyView !== null && Platform.OS === "android";
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
// Android hole-punch morph, driven from the UI thread through animated props.
const AnimatedProfileGooeyView = ProfileGooeyView
  ? Animated.createAnimatedComponent(ProfileGooeyView)
  : null;

/** Share of the opening over which the circle under the photo fades out. */
const ANCHOR_FADE = 0.15;

/** Gap kept between the overlay's clip and the name's first line. */
const NAME_BOUNDARY_GAP = 2;

/**
 * The morphing avatar floats above the scroll content, so it is clipped at the
 * name's top edge: text scrolling up never passes underneath the photo.
 */
export function ProfileAvatarCollapse(props: ComponentProps<typeof ProfileAvatarMorph>) {
  const { anchorFrame, carryDistance, expansion, nameBoundary, scrollOffset, simple } =
    props.controller;
  const clipStyle = useAnimatedStyle(() => {
    if (nameBoundary.value < 0) return { height: 0 };
    const offset = profilePhotoHeldOffset(scrollOffset.value, carryDistance, expansion.value);
    return { height: Math.max(0, nameBoundary.value - offset - NAME_BOUNDARY_GAP) };
  }, [carryDistance, nameBoundary, scrollOffset]);
  if (!anchorFrame || simple) return null;
  return (
    <Animated.View
      testID="profile-avatar-name-clip"
      pointerEvents="none"
      style={[
        { left: 0, overflow: "hidden", position: "absolute", right: 0, top: 0, zIndex: 21 },
        clipStyle,
      ]}
    >
      <ProfileAvatarMorph {...props} />
    </Animated.View>
  );
}

function ProfileAvatarMorph({
  controller,
  image,
  name,
  userId,
  size,
  collapseDistance = PROFILE_AVATAR_COLLAPSE_DISTANCE,
  persist = false,
  children,
}: {
  controller: ProfileAvatarCollapseController;
  image: string | null | undefined;
  /** The signed-in person's own photo: kept on disk to show offline. */
  persist?: boolean;
  name: string;
  userId?: string | number;
  size: number;
  collapseDistance?: number;
  /** Optional live avatar content (video, rings or overlays), inside the same mask. */
  children?: ReactNode;
}) {
  const photo = useApiImage(image, persist);
  // The photo layers render once it has loaded (then from the memory cache);
  // until then a hidden loader fetches it and the mascot stays (#934).
  const source = photo.loaded
    ? (photo.props?.source ?? mascotAvatar(userId, name))
    : mascotAvatar(userId, name);
  const mascotGround = mascotAvatarChoice(userId, name).background;
  const loader =
    photo.props && !photo.loaded ? (
      <Image {...photo.props} style={[{ height: size, width: size }, loadingImageStyle]} />
    ) : null;
  const gradientId = `profile-avatar-cover-${useId().replaceAll(":", "-")}`;
  // Only a camera cutout gets the overlay; the plain collapse (`simple`)
  // keeps the anchor in the scroll content (#935).
  const {
    anchorFrame,
    carryDistance: carry,
    expansion,
    hostOrigin,
    scrollOffset,
    simple,
    target,
  } = controller;
  const start = anchorFrame ?? { left: 0, top: 0, width: size, height: size };
  const destination = {
    left: target.left - hostOrigin.x,
    top: target.top - hostOrigin.y,
    width: target.width,
    height: target.height,
  };
  const bounds = profileAvatarCollapseBounds(start, destination);
  const localStart = { ...start, left: start.left - bounds.left, top: start.top - bounds.top };
  const localTarget = {
    ...destination,
    left: destination.left - bounds.left,
    top: destination.top - bounds.top,
  };
  const distance = Math.max(1, collapseDistance);
  // Android with a hole punch: the native gooey view replaces the Dynamic
  // Island mask, whose keyframes stretch a small round lens target into a
  // needle. iOS and Android without the native module keep the mask below.
  const gooey = AnimatedProfileGooeyView !== null && Platform.OS === "android" && !simple;
  const gooeyBox = {
    left: bounds.left - PROFILE_GOOEY_MARGIN,
    top: bounds.top - PROFILE_GOOEY_MARGIN,
    width: bounds.width + 2 * PROFILE_GOOEY_MARGIN,
    height: bounds.height + 2 * PROFILE_GOOEY_MARGIN,
  };
  const gooeyStart = { ...start, left: start.left - gooeyBox.left, top: start.top - gooeyBox.top };
  const gooeyHole = {
    ...destination,
    left: destination.left - gooeyBox.left,
    top: destination.top - gooeyBox.top,
  };
  const carryAt = (offset: number, photo: number) => {
    "worklet";
    return profileAvatarCarry(profilePhotoHeldOffset(offset, carry, photo), carry, distance);
  };
  const gooeyProps = useAnimatedProps(
    () =>
      profileGooeyFrame(
        gooeyStart,
        gooeyHole,
        profileGooeyProgress(
          profilePhotoHeldOffset(scrollOffset.value, carry, expansion.value),
          distance,
        ),
        distance,
      ),
    [gooeyStart, gooeyHole, distance],
  );
  // Until the carry is done the expanded avatar rides up with the content
  // (`shift`); the morph then starts from there (#935).
  const maskProps = useAnimatedProps(() => {
    const { shift, progress } = carryAt(scrollOffset.value, expansion.value);
    const from = { ...localStart, top: localStart.top - shift };
    return {
      d: profileAvatarMorphPath(size, from, localTarget, progress),
    };
  }, [size, localStart, localTarget, carry, distance]);
  const overlayStyle = useAnimatedStyle(
    () => ({
      opacity:
        anchorFrame && profilePhotoHeldOffset(scrollOffset.value, carry, expansion.value) > carry
          ? 1
          : 0,
    }),
    [anchorFrame, carry, scrollOffset],
  );
  // The image carries its own clip, matching the mask's circle, so no frame
  // shows it square while the native mask catches up (#935).
  const contentStyle = useAnimatedStyle(() => {
    const { shift, progress } = carryAt(scrollOffset.value, expansion.value);
    const from = { ...localStart, top: localStart.top - shift };
    const frame = profileAvatarContentFrame(size, from, localTarget, progress);
    return { ...frame, ...profileAvatarContentRadii(frame, progress) };
  }, [size, localStart, localTarget, carry, distance]);

  const coverStyle = useAnimatedStyle(() => {
    const p = carryAt(scrollOffset.value, expansion.value).progress;
    return { opacity: profileAvatarCoverOpacity(p) };
  }, [carry, distance]);
  const gradientStyle = useAnimatedStyle(() => {
    const p = carryAt(scrollOffset.value, expansion.value).progress;
    return { opacity: p > 0.03 ? 1 : 0 };
  }, [carry, distance]);
  const blackStyle = useAnimatedStyle(() => {
    const p = carryAt(scrollOffset.value, expansion.value).progress;
    return { opacity: p };
  }, [carry, distance]);
  // Telegram-style progressive blur: blurred copies of the photo fade in as
  // the avatar heads into the camera cutout (#935). Two radii keep the ramp
  // smooth without animating a native blur on every frame.
  const softBlurStyle = useAnimatedStyle(() => {
    const p = carryAt(scrollOffset.value, expansion.value).progress;
    return { opacity: Math.min(1, Math.max(0, (p - 0.05) / 0.4)) };
  }, [carry, distance]);
  const strongBlurStyle = useAnimatedStyle(() => {
    const p = carryAt(scrollOffset.value, expansion.value).progress;
    return { opacity: Math.min(1, Math.max(0, (p - 0.35) / 0.45)) };
  }, [carry, distance]);
  if (!anchorFrame || simple) return null;
  if (gooey && AnimatedProfileGooeyView) {
    return (
      <Animated.View
        testID="profile-avatar-collapse-mask"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[{ position: "absolute", ...gooeyBox, zIndex: 21 }, overlayStyle]}
      >
        <AnimatedProfileGooeyView
          testID="profile-avatar-gooey"
          animatedProps={gooeyProps}
          holeX={gooeyHole.left + gooeyHole.width / 2}
          holeY={gooeyHole.top + gooeyHole.height / 2}
          holeDiameter={Math.min(gooeyHole.width, gooeyHole.height)}
          style={absoluteFill}
        >
          {loader}
          {/* Laid out once at the expanded frame; the native view scales it. */}
          <View
            collapsable={false}
            style={{
              position: "absolute",
              left: gooeyStart.left,
              top: gooeyStart.top,
              width: size,
              height: size,
              borderRadius: size / 2,
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: photo.loaded || children ? colors.elevatedSurface : mascotGround,
            }}
          >
            {children ?? (
              <Image
                testID="profile-avatar-content-image"
                accessible={false}
                source={source}
                cachePolicy={persist ? "disk" : "memory"}
                contentFit="cover"
                style={{ height: size, width: size, borderRadius: size / 2 }}
              />
            )}
          </View>
        </AnimatedProfileGooeyView>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      testID="profile-avatar-collapse-mask"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[{ position: "absolute", ...bounds, zIndex: 21 }, overlayStyle]}
    >
      <MaskedView
        style={{ flex: 1 }}
        androidRenderingMode="software"
        maskElement={
          <Svg
            width={bounds.width}
            height={bounds.height}
            viewBox={`0 0 ${bounds.width} ${bounds.height}`}
          >
            <AnimatedPath fill="#fff" animatedProps={maskProps} />
          </Svg>
        }
      >
        {loader}
        <View
          style={[
            absoluteFill,
            { backgroundColor: photo.loaded || children ? colors.elevatedSurface : mascotGround },
          ]}
        />
        <Animated.View style={[{ position: "absolute", overflow: "hidden" }, contentStyle]}>
          {children ?? (
            <>
              <Image
                accessible={false}
                testID="profile-avatar-content-image"
                source={source}
                cachePolicy={persist ? "disk" : "memory"}
                contentFit="cover"
                style={{ height: "100%", width: "100%" }}
              />
              <Animated.View style={[absoluteFill, softBlurStyle]}>
                <Image
                  accessible={false}
                  blurRadius={6}
                  source={source}
                  cachePolicy={persist ? "disk" : "memory"}
                  contentFit="cover"
                  style={absoluteFill}
                />
              </Animated.View>
              <Animated.View style={[absoluteFill, strongBlurStyle]}>
                <Image
                  accessible={false}
                  blurRadius={18}
                  source={source}
                  cachePolicy={persist ? "disk" : "memory"}
                  contentFit="cover"
                  style={absoluteFill}
                />
              </Animated.View>
            </>
          )}
        </Animated.View>
        <Animated.View style={[absoluteFill, { backgroundColor: "#000" }, blackStyle]} />
        <Animated.View style={[absoluteFill, { backgroundColor: "#000" }, coverStyle]} />
        <Animated.View
          style={[
            {
              position: "absolute",
              left: localTarget.left + localTarget.width / 2 - 50,
              top: localTarget.top + localTarget.height - 2,
              width: 100,
              height: 100,
            },
            gradientStyle,
          ]}
        >
          <Svg height="100" width="100" viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id={gradientId} cx="50" cy="88" r="90" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#000" stopOpacity="0" />
                <Stop offset="0.87" stopColor="#000" stopOpacity="0" />
                <Stop offset="1" stopColor="#000" stopOpacity="1" />
              </RadialGradient>
            </Defs>
            <Rect fill={`url(#${gradientId})`} height="100" width="100" />
          </Svg>
        </Animated.View>
      </MaskedView>
    </Animated.View>
  );
}

const absoluteFill = { bottom: 0, left: 0, position: "absolute" as const, right: 0, top: 0 };
