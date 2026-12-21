import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import MaskedView from "@react-native-masked-view/masked-view";
import * as Device from "expo-device";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  scrollTo,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { ProfilePhotoViewer } from "@/components/profile-photo-viewer";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { apiImageSource } from "@/lib/directory";
import { useOcclusionRegion } from "@/lib/fold-region";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { mascotAvatar } from "@/lib/mascot-avatar";
import {
  PROFILE_SUCTION_SOFT_BLUR,
  PROFILE_SUCTION_SOFT_DIM,
  type ProfileCameraCutoutFrame,
  profileSuctionBlackPath,
  resolveProfileCameraTarget,
} from "@/lib/profile-avatar-collapse";
import {
  PROFILE_DOCKED_STATUS_SIZE,
  PROFILE_NAME_LINE,
  PROFILE_NAME_SIZE,
  PROFILE_PHOTO_FOOT_BLUR,
  PROFILE_PULL_COLLAPSE,
  PROFILE_PULL_EXPAND,
  PROFILE_PULL_GALLERY,
  PROFILE_STATUS_SIZE,
  PROFILE_TITLE_NAME_SIZE,
  type ProfileRect,
  type ProfileTitleRoom,
  profileBand,
  profileOpenPhotoRect,
  profilePageContentHeight,
  profilePageLayout,
  profilePhotoPose,
  profilePullResistance,
  profileSuctionDistance,
  profileSuctionPose,
  profileTitlePose,
  profileTitleRoom,
} from "@/lib/profile-page";
import {
  PROFILE_PHOTO_CLOSE_SPRING,
  PROFILE_PHOTO_OPEN_SPRING,
  PROFILE_PHOTO_RELEASE_SPRING,
  profileScreenCornerRadius,
} from "@/lib/profile-photo-expansion";
import { isPadIdiom } from "@/lib/tabs";
import { useBarTop, useSideInsets } from "@/lib/vertical-bar-edge";
import CameraCapabilities from "@/modules/camera-capabilities";
import type { DivisionRegion } from "@/modules/fold-region";
import { colors } from "@/theme/colors";
import { motion, space, zIndex } from "@/theme/tokens";

/** A second drawing of a text already read once (on the photo, docked in the bar): screen readers skip it. */
const DRAWN_COPY = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Dark behind the status bar's light text over the open photo. */
const TOP_SCRIM = "linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 100%)";
/** The open photo's foot under the name: blurred and slightly darkened. */
const FOOT_SHADE = "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.28) 100%)";
/** UIScrollView's normal deceleration: a release at v pt/ms comes to rest about 500·v further. */
const GLIDE_PROJECTION = 500;
/**
 * A release's velocity as the page's offset moves, in pt/ms: iOS reports it so, Android reports
 * the finger's in px/ms, the other way round.
 */
const RELEASE_VELOCITY_SCALE = Platform.OS === "android" ? -1 / PixelRatio.get() : 1;
/**
 * The bar's band is opaque down to the collapsed header's foot (26 pt below its row's centre, where
 * the content docks), then soft over 24 pt; it fades in over the first 8 pt the content passes
 * under the title.
 */
const BAR_BLUR_BELOW_ROW = 26 + space.xxl;
const BAR_BLUR_FADE = 8;
/** Black reaching down to the island's foot, then falling off over 36 pt. */
const SHADE_REACH = 1000;
const SHADE_FALLOFF = 36;
const SHADE = `linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) ${(
  (SHADE_REACH / (SHADE_REACH + SHADE_FALLOFF)) * 100
).toFixed(2)}%, rgba(0,0,0,0) 100%)`;
/** The pinch zooms up to this and dims the page with 50% black at twice the size. */
const PINCH_MAX = 10;
const PINCH_DIM = 0.5;
/** The status line's colour on the open photo. */
const ON_PHOTO_STATUS = "rgba(255,255,255,0.85)";

const NO_ROOM: ProfileTitleRoom = { left: 0, right: 0 };
/** Where the avatar drains without a camera above it: a notch-sized gap just past the top edge. */
const TOP_EDGE_SLIT = { width: 150, height: 30 };

/* Camera target ------------------------------------------------------------------------------- */

function islandFrameForRegion(region: DivisionRegion | null): ProfileCameraCutoutFrame | null {
  // H7: a top-connected occlusion is a notch, not a floating island.
  if (!region || region.y <= 0 || region.width < 24 || region.height < 24) return null;
  const inset = 4;
  return {
    left: region.x + inset,
    top: region.y + inset,
    width: region.width - 2 * inset,
    height: region.height - 2 * inset,
  };
}

/** The camera cutout the avatar is drawn into, in window coordinates (#935). */
function useCameraTarget(safeTop: number) {
  const { width, height } = useWindowDimensions();
  const region = useOcclusionRegion();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the window's size moves the cutout.
  const cutouts = useMemo(() => {
    if (Platform.OS !== "android") return null;
    try {
      return CameraCapabilities?.getDisplayCutoutRects?.() ?? null;
    } catch {
      return null;
    }
  }, [width, height]);
  const island = useMemo(() => islandFrameForRegion(region), [region]);
  const lateral = island !== null && Math.abs(island.left + island.width / 2 - width / 2) > 40;
  const target = useMemo(
    () =>
      resolveProfileCameraTarget({
        cameraCutoutFrame: island,
        displayCutoutRects: cutouts,
        height,
        deviceName: Device.deviceName,
        modelId: Device.modelId,
        platform: Platform.OS,
        safeAreaTop: safeTop,
        screenWidth: width,
      }),
    [island, cutouts, height, safeTop, width],
  );
  return { target, lateral };
}

/* The page ------------------------------------------------------------------------------------ */

export type ProfilePageController = ReturnType<typeof useProfilePage>;

/**
 * A profile page as one surface (H7, H55, #935): a native scroll view, so the glide and the
 * edges' bounce are the platform's; the header (avatar or photo,
 * name, status) is drawn over it from the scroll offset alone (`lib/profile-page.ts`).
 */
export function useProfilePage({
  avatarSize,
  drop = 0,
  barCentreY,
  hasStatus = true,
  expandable: allowExpand = true,
  onExpand,
}: {
  avatarSize: number;
  /** Extra room above the avatar for a control in the bar's row that it would touch. */
  drop?: number;
  /** The bar's button row centre (window coordinates), where the docked title lines up. */
  barCentreY?: number;
  /** Whether the header has a status line under the name. */
  hasStatus?: boolean;
  expandable?: boolean;
  /** Runs each time the photo opens: the pull that opens it is the page's refresh too. */
  onExpand?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const { target, lateral } = useCameraTarget(insets.top);
  const [viewport, setViewport] = useState({ width: window.width, height: window.height });
  // #935: the island and the bar are in the window's coordinates; the page draws in its own.
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const rootRef = useRef<View>(null);
  const [contentBottom, setContentBottom] = useState(0);
  // A narrow band (a folded Duo beside its column) wraps the name: the header grows for it (H55).
  const [nameLines, setNameLines] = useState(1);
  const { bandLeft, bandWidth } = profileBand({
    originX: origin.x,
    pageWidth: viewport.width,
    side,
    windowWidth: window.width,
  });
  const barTop = useBarTop();
  const rowCentreY = (barCentreY ?? barTop + 22) - origin.y;
  const layout = useMemo(
    () =>
      profilePageLayout({
        bandLeft,
        bandWidth,
        pageWidth: viewport.width,
        avatarSize,
        rowCentreY,
        nameLines,
        drop,
        hasStatus,
      }),
    [bandLeft, bandWidth, viewport.width, avatarSize, rowCentreY, nameLines, drop, hasStatus],
  );
  // H55: a foldable's camera stands in its side column, off the page's axis, or nowhere above the
  // page at all, folded or open: the avatar drains straight up into the display's top edge instead.
  const topEdge = lateral || (!target.hasCutout && Platform.OS === "ios" && !isPadIdiom());
  const suction = (target.hasCutout || topEdge) && !reduceMotion;
  const island: ProfileRect = useMemo(
    () =>
      topEdge
        ? {
            left: bandLeft + bandWidth / 2 - TOP_EDGE_SLIT.width / 2,
            top: -TOP_EDGE_SLIT.height,
            ...TOP_EDGE_SLIT,
          }
        : {
            left: target.left - origin.x,
            top: target.top - origin.y,
            width: target.width,
            height: target.height,
          },
    [target, origin, topEdge, bandLeft, bandWidth],
  );
  const suctionDistance = profileSuctionDistance(layout.avatar, island);
  const maxOffset = Math.max(
    0,
    profilePageContentHeight(contentBottom, viewport.height, layout) - viewport.height,
  );
  // The photo opens only where it is larger than the avatar and leaves room below it (portrait).
  const expandable =
    allowExpand && viewport.height > viewport.width && bandWidth >= avatarSize * 1.5;
  const screenCornerRadius = profileScreenCornerRadius(Platform.OS, insets.top);

  const offset = useSharedValue(0);
  const expand = useSharedValue(0);
  const expanded = useSharedValue(false);
  /** The viewer covers the header's photo: hidden from the viewer's first frame to its last. */
  const galleryShown = useSharedValue(false);
  const [open, setOpen] = useState(false);
  const [gallery, setGallery] = useState<ProfileRect | null>(null);
  const [pinching, setPinching] = useState(false);
  const onExpandRef = useRef(onExpand);
  onExpandRef.current = onExpand;

  const committed = useCallback((next: boolean) => {
    setOpen(next);
    void haptic(next ? "rigid" : "soft");
    if (next) onExpandRef.current?.();
  }, []);
  const openGallery = useCallback((from: ProfileRect) => {
    void haptic("medium");
    setGallery(from);
  }, []);

  const moveExpansion = (next: boolean) => {
    "worklet";
    if (expanded.value === next) return;
    expanded.value = next;
    expand.value = reduceMotion
      ? withTiming(next ? 1 : 0, { duration: motion.duration.base })
      : withSpring(next ? 1 : 0, next ? PROFILE_PHOTO_OPEN_SPRING : PROFILE_PHOTO_CLOSE_SPRING);
    runOnJS(committed)(next);
  };
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const collapsedScroll = layout.collapsedScroll;
  /** The drag began on the open photo: only that drag may carry on into the viewer. */
  const dragOnPhoto = useSharedValue(false);
  const dragging = useSharedValue(false);
  const expandAt = -profilePullResistance(PROFILE_PULL_EXPAND);
  const galleryAt = -profilePullResistance(PROFILE_PULL_GALLERY);
  // The page is a native scroll view, so its glide, edges and bounce are the platform's own; the
  // header reads its offset, and a drag's stretch at the top opens and closes the photo (H55).
  /** The page's own offset; below zero only where the platform scroll stretches past the top. */
  const scrollY = useSharedValue(0);
  /**
   * Android's scroll view never goes above its top, so a drag down there is drawn as a pull of
   * our own (H55): the page reads it as the stretch iOS gives natively.
   */
  const pull = useSharedValue(0);
  const followDrag = (y: number) => {
    "worklet";
    if (!expanded.value && expandable && y < expandAt) moveExpansion(true);
    else if (expanded.value && y > -PROFILE_PULL_COLLAPSE) {
      dragOnPhoto.value = false;
      moveExpansion(false);
    } else if (expanded.value && dragOnPhoto.value && y < galleryAt) {
      dragOnPhoto.value = false;
      const pose = profilePhotoPose(expand.value, y, layout, layout.avatar, screenCornerRadius);
      runOnJS(openGallery)(pose.rect);
    }
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      dragging.value = true;
      dragOnPhoto.value = expanded.value && !galleryShown.value;
    },
    onScroll: (event) => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      offset.value = y - pull.value;
      if (dragging.value) followDrag(y);
      // A glide carries the open photo shut as a push would: it never scrolls away still open.
      else if (expanded.value && y > -PROFILE_PULL_COLLAPSE) moveExpansion(false);
    },
    // The page's only stops, and only at a release: a glide that would come to rest inside the
    // header goes on to whichever end of it is nearer that rest; any other glide, and any glide
    // a touch interrupts, stays where it is. From the content, a short glide back stops on the
    // collapsed header: only a release on the header, or a fling across all of it, opens it.
    onEndDrag: (event) => {
      dragging.value = false;
      const y = event.contentOffset.y;
      const rest = y + (event.velocity?.y ?? 0) * RELEASE_VELOCITY_SCALE * GLIDE_PROJECTION;
      if (rest >= collapsedScroll) return;
      const fromContent = y >= collapsedScroll - 0.5;
      if (fromContent && rest < -collapsedScroll) return;
      const stop = fromContent || rest >= collapsedScroll / 2 ? collapsedScroll : 0;
      // At or above the top the platform's bounce already lands on the rest.
      if (stop === 0 && y <= 0.5) return;
      if (Math.abs(y - stop) > 0.5) scrollTo(scrollRef, 0, stop, true);
    },
  });

  useAnimatedReaction(
    () => pull.value,
    (stretch) => {
      offset.value = scrollY.value - stretch;
    },
  );
  /** Where the finger was when the page reached its top: the pull is measured from there. */
  const pullFrom = useSharedValue<number | null>(null);
  const pullGesture = Gesture.Pan()
    .enabled(Platform.OS === "android")
    .activeOffsetY([-8, 8])
    .onStart(() => {
      pullFrom.value = null;
      dragOnPhoto.value = expanded.value && !galleryShown.value;
    })
    .onUpdate((event) => {
      if (scrollY.value > 0.5) {
        pullFrom.value = null;
        if (pull.value !== 0) pull.value = 0;
        followDrag(scrollY.value);
        return;
      }
      if (pullFrom.value === null) pullFrom.value = event.translationY;
      const stretch = profilePullResistance(Math.max(0, event.translationY - pullFrom.value));
      pull.value = stretch;
      if (stretch > 0) followDrag(-stretch);
    })
    .onFinalize(() => {
      pullFrom.value = null;
      if (pull.value > 0) pull.value = reduceMotion ? 0 : withSpring(0, PROFILE_PHOTO_CLOSE_SPRING);
    });
  const scrollPageTo = useCallback(
    (y: number, animated = true) => {
      scrollRef.current?.scrollTo({
        y: Math.min(Math.max(0, y), maxOffset),
        animated: animated && !reduceMotion,
      });
    },
    [maxOffset, reduceMotion, scrollRef],
  );
  /** For `useScrollToTop`: the tab's re-press returns to the top. */
  const scrollToTopRef = useMemo(
    () => ({ current: { scrollToTop: () => scrollPageTo(0) } }),
    [scrollPageTo],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: moveExpansion only touches shared values.
  const setExpanded = useCallback(
    (next: boolean) => {
      if (next && !expandable) return;
      scrollPageTo(0);
      moveExpansion(next);
    },
    [expandable, scrollPageTo],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a rotation that leaves no room closes it.
  useEffect(() => {
    if (!expandable && expanded.value) moveExpansion(false);
  }, [expandable]);

  return {
    layout,
    island,
    suction,
    suctionDistance,
    screenCornerRadius,
    offset,
    expand,
    open,
    expandable,
    setExpanded,
    gallery,
    galleryShown,
    closeGallery: () => setGallery(null),
    pinching,
    setPinching,
    scrollRef,
    onScroll,
    pull,
    pullGesture,
    scrollTo: scrollPageTo,
    scrollToTopRef,
    rootRef,
    onViewport: ({ nativeEvent }: LayoutChangeEvent) => {
      const { width, height } = nativeEvent.layout;
      if (width !== viewport.width || height !== viewport.height) {
        if (width !== viewport.width && expanded.value) moveExpansion(false);
        setViewport({ width, height });
      }
      rootRef.current?.measureInWindow((x, y) => {
        if (x !== origin.x || y !== origin.y) setOrigin({ x, y });
      });
    },
    setNameLines,
    onContentLayout: ({ nativeEvent }: LayoutChangeEvent) =>
      setContentBottom(nativeEvent.layout.height),
    viewportHeight: viewport.height,
  };
}

/** The round avatar where the page draws it: riding a stretch, drawn into the island, or riding the page. */
function avatarCircle(
  offset: number,
  rest: ProfileRect,
  island: ProfileRect,
  suction: boolean,
  distance: number,
  carry: number,
): ProfileRect {
  "worklet";
  if (offset <= 0 || !suction) return { ...rest, top: rest.top - offset };
  const pose = profileSuctionPose(offset, rest, island, distance, carry);
  return {
    left: pose.centreX - pose.radius,
    top: pose.centreY - pose.radius,
    width: pose.radius * 2,
    height: pose.radius * 2,
  };
}

/**
 * The page: its content scrolls under the header. Children are the page's own content,
 * starting under the status line.
 */
export function ProfilePage({
  controller,
  image,
  name,
  status,
  userId,
  persist = false,
  nameColor,
  titleRoom = NO_ROOM,
  barBackdrop,
  nativeBar = false,
  avatarControl,
  photoEditControl,
  children,
  testID,
}: {
  controller: ProfilePageController;
  image: string | null | undefined;
  name: string;
  status?: string | null;
  userId?: string | number;
  /** The signed-in person's own photo: kept on disk to show offline. */
  persist?: boolean;
  nameColor?: string;
  /** How far the bar's keys reach in from the band's edges (pt): the docked title keeps clear. */
  titleRoom?: ProfileTitleRoom;
  /** The page's wash: the bar's band is drawn from it where the system draws no edge. */
  barBackdrop?: ReactNode;
  /**
   * The screen has a native (transparent) bar: on iOS 26 the system's soft scroll edge sits
   * under the title, as on the company and activity pages, instead of a band of our own.
   */
  nativeBar?: boolean;
  /** Drawn over the avatar at rest (a change-photo menu); it leaves as the avatar moves. */
  avatarControl?: ReactNode;
  /** In the photo viewer's trailing corner: the photo's edit menu. */
  photoEditControl?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const {
    layout,
    island,
    suction,
    suctionDistance,
    screenCornerRadius,
    offset,
    expand,
    gallery,
    galleryShown,
    pinching,
    scrollRef,
    onScroll,
    pull,
    pullGesture,
    rootRef,
    onViewport,
    onContentLayout,
    viewportHeight,
  } = controller;
  const pose = useDerivedValue(() =>
    profilePhotoPose(
      expand.value,
      offset.value,
      layout,
      avatarCircle(
        offset.value,
        layout.avatar,
        island,
        suction,
        suctionDistance,
        layout.suctionCarry,
      ),
      screenCornerRadius,
    ),
  );
  const content = useAnimatedStyle(() => ({
    transform: [{ translateY: pose.value.contentShift + pull.value }],
  }));
  // The header holds still over the scrolling content: it moves from the offset alone.
  const fixed = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value + pull.value }],
  }));
  const scrollGesture = Gesture.Simultaneous(pullGesture, Gesture.Native());
  // The bar's edge, once the content passes under the docked title.
  const barBlur = useDerivedValue(() => {
    const scroll = Math.max(0, offset.value) - pose.value.contentShift;
    return Math.min(1, Math.max(0, (scroll - layout.collapsedScroll) / BAR_BLUR_FADE));
  });
  const systemEdge = nativeBar && hasNativeScrollEdge();
  const [underBar, setUnderBar] = useState(false);
  useAnimatedReaction(
    () => barBlur.value > 0,
    (next, previous) => {
      if (systemEdge && next !== previous) runOnJS(setUnderBar)(next);
    },
  );
  // The titles ride Android's pull with the header and leave with it under the viewer.
  const overScroll = useAnimatedStyle(() => ({
    opacity: galleryShown.value ? 0 : 1,
    transform: [{ translateY: pull.value }],
  }));
  // Android's status bar would sit over the header's photo and title: the page goes without it.
  // Rendered, not set once: any other status bar style on the screen would otherwise bring it back.
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return (
    <View
      ref={rootRef}
      collapsable={false}
      style={{ flex: 1, overflow: "hidden" }}
      onLayout={onViewport}
      testID={testID}
    >
      {Platform.OS === "android" && focused ? <StatusBar hidden animated /> : null}
      {/* The titles are drawn over the scroll view, so the system's edge never blurs them. */}
      <ScrollEdge enabled={systemEdge} active={underBar}>
        <GestureDetector gesture={scrollGesture}>
          <Animated.ScrollView
            ref={scrollRef}
            testID={testID ? `${testID}-scroll` : undefined}
            onScroll={onScroll}
            scrollEventThrottle={1}
            scrollEnabled={gallery === null && !pinching}
            contentInsetAdjustmentBehavior="never"
            // Android's edge stretch would fight the page's own pull at the top.
            overScrollMode="never"
            automaticallyAdjustContentInsets={false}
            showsVerticalScrollIndicator={false}
            decelerationRate="normal"
            contentContainerStyle={{ minHeight: viewportHeight + layout.collapsedScroll }}
          >
            <Animated.View
              testID={testID ? `${testID}-content` : undefined}
              onLayout={onContentLayout}
              style={[{ paddingTop: layout.contentTop }, content]}
            >
              {children}
            </Animated.View>
            <Animated.View
              pointerEvents="box-none"
              style={[
                { height: viewportHeight, left: 0, position: "absolute", right: 0, top: 0 },
                fixed,
              ]}
            >
              <ProfileHeader
                controller={controller}
                pose={pose}
                image={image}
                name={name}
                userId={userId}
                persist={persist}
                avatarControl={avatarControl}
                photoEditControl={photoEditControl}
              />
            </Animated.View>
          </Animated.ScrollView>
        </GestureDetector>
      </ScrollEdge>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, overScroll]}>
        {systemEdge ? null : (
          <View style={StyleSheet.absoluteFill}>
            <TopEdgeBlur
              height={layout.rowCentreY + BAR_BLUR_BELOW_ROW}
              strong
              painted
              backdrop={barBackdrop}
              progress={barBlur}
            />
          </View>
        )}
        {/* Above the band, whose own zIndex reaches past its wrapper on Android. */}
        <View style={[StyleSheet.absoluteFill, { zIndex: zIndex.bandContent }]}>
          <ProfileTitles
            controller={controller}
            pose={pose}
            name={name}
            status={status}
            nameColor={nameColor}
            room={titleRoom}
          />
        </View>
      </Animated.View>
    </View>
  );
}

type PhotoPose = ReturnType<typeof profilePhotoPose>;

function ProfileHeader({
  controller,
  pose,
  image,
  name,
  userId,
  persist,
  avatarControl,
  photoEditControl,
}: {
  controller: ProfilePageController;
  pose: SharedValue<PhotoPose>;
  image: string | null | undefined;
  name: string;
  userId?: string | number;
  persist: boolean;
  avatarControl?: ReactNode;
  photoEditControl?: ReactNode;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const {
    layout,
    island,
    suction,
    suctionDistance,
    offset,
    open,
    setExpanded,
    gallery,
    galleryShown,
    closeGallery,
    setPinching,
    expandable,
  } = controller;
  const [failed, setFailed] = useState<string | null>(null);
  // The soft copy is blurred by 12 pt of the avatar at rest: a radius in the source's pixels.
  const [sourceWidth, setSourceWidth] = useState(0);
  const softBlur =
    PROFILE_SUCTION_SOFT_BLUR * Math.max(1, sourceWidth / Math.max(1, layout.avatar.width));
  const photo = image && failed !== image ? image : null;
  // The sharp photo keeps a key of its own and the blurred copies stay out of the cache: a blurred
  // copy stored under the photo's key was served as the photo, on disk across launches.
  const source = useMemo(() => {
    if (!photo) return null;
    const base = apiImageSource(photo);
    return { ...base, cacheKey: `${base.cacheKey ?? base.uri}:sharp` };
  }, [photo]);
  const softSource = useMemo(
    () => (source ? { ...source, cacheKey: `${source.cacheKey}:soft` } : null),
    [source],
  );
  const mascot = mascotAvatar(userId, name);
  const ground = mascotAvatarChoice(userId, name).background;
  const [overPhoto, setOverPhoto] = useState(false);
  useAnimatedReaction(
    () => pose.value.overPhoto >= 0.5,
    (next, previous) => {
      if (next !== previous) runOnJS(setOverPhoto)(next);
    },
  );

  const suctionPose = useDerivedValue(() =>
    suction
      ? profileSuctionPose(
          Math.max(0, offset.value),
          layout.avatar,
          island,
          suctionDistance,
          layout.suctionCarry,
        )
      : null,
  );
  const blackProps = useAnimatedProps(() => {
    const p = suctionPose.value;
    if (!p) return { d: "" };
    // A photo closing on a scrolled page is the circle the neck reaches for.
    const closing = pose.value.shown && offset.value > 0;
    const r = pose.value.rect;
    return {
      d: profileSuctionBlackPath(
        island,
        closing ? r.left + r.width / 2 : p.centreX,
        closing ? r.top + r.height / 2 : p.centreY,
        Math.max(0.01, closing ? r.width / 2 : p.radius),
        p.suction,
      ),
    };
  });
  const blackStyle = useAnimatedStyle(() => ({
    opacity: (suctionPose.value?.alpha ?? 0) * pose.value.suctionVisibility,
  }));
  // The neck is the blurred photo drawn on up to the island, black only where it meets it (H55).
  const neckPhoto = useAnimatedStyle(() => {
    const p = suctionPose.value;
    if (!p) return { height: 0, width: 0 };
    const width = Math.max(p.radius * 2, island.width);
    return {
      height: Math.max(0, p.centreY + p.radius - island.top),
      transform: [{ translateX: p.centreX - width / 2 }, { translateY: island.top }],
      width,
    };
  });
  const neckDarkening = useAnimatedStyle(() => ({
    opacity: Math.max(
      PROFILE_SUCTION_SOFT_DIM,
      (suctionPose.value?.darkening ?? 0) * pose.value.suctionVisibility,
    ),
  }));

  // The avatar and the photo are one view: the circle grows into the open photo.
  const frame = useAnimatedStyle(() => {
    const p = pose.value;
    let alpha = 1;
    if (!suction && !p.shown) {
      // Without an island the avatar rides the page and fades as it reaches the bar.
      const foot = p.rect.top + p.rect.height;
      alpha = Math.min(1, Math.max(0, (foot - (layout.rowCentreY + 22)) / 40));
    }
    return {
      borderBottomLeftRadius: p.bottomRadius,
      borderBottomRightRadius: p.bottomRadius,
      borderTopLeftRadius: p.topRadius,
      borderTopRightRadius: p.topRadius,
      height: p.rect.height,
      opacity: galleryShown.value ? 0 : alpha,
      transform: [{ translateX: p.rect.left }, { translateY: p.rect.top }],
      width: p.rect.width,
    };
  });
  // The open photo is never darkened or blurred: the suck-in reaches it only once it is nearly the circle.
  const softCopy = useAnimatedStyle(() => ({
    opacity: (suctionPose.value?.softCopy ?? 0) * pose.value.suctionVisibility,
  }));
  const darkening = useAnimatedStyle(() => ({
    opacity: (suctionPose.value?.darkening ?? 0) * pose.value.suctionVisibility,
  }));
  const shade = useAnimatedStyle(() => ({
    opacity: (suctionPose.value?.islandShade ?? 0) * pose.value.suctionVisibility,
    transform: [{ translateY: island.top + island.height - SHADE_REACH - pose.value.rect.top }],
  }));
  const scrim = useAnimatedStyle(() => ({ opacity: pose.value.overPhoto }));
  const foot = useAnimatedStyle(() => ({ opacity: pose.value.foot }));
  // Blurs take their strength as a value: a blur under a fading parent stops drawing on iOS.
  const footBlur = useDerivedValue(() => pose.value.foot);
  // iOS keeps a blur drawn once its strength is animated back to 0, a dark band over the circle
  // after the photo closes: it exists only while the photo shows.
  const [footShown, setFootShown] = useState(false);
  useAnimatedReaction(
    () => pose.value.foot > 0,
    (next, previous) => {
      if (next !== previous) runOnJS(setFootShown)(next);
    },
  );

  // The pinch zooms the open photo about the fingers; let go, it springs back.
  const pinchScale = useSharedValue(1);
  const pinchX = useSharedValue(0);
  const pinchY = useSharedValue(0);
  const pinchOrigin = useSharedValue({ x: 0, y: 0 });
  const pinch = Gesture.Pinch()
    .enabled(open)
    .onStart((event) => {
      pinchOrigin.value = { x: event.focalX, y: event.focalY };
      runOnJS(setPinching)(true);
    })
    .onUpdate((event) => {
      const scale = Math.max(1, Math.min(PINCH_MAX, event.scale));
      const origin = pinchOrigin.value;
      const r = pose.value.rect;
      pinchScale.value = scale;
      pinchX.value = event.focalX - origin.x - (origin.x - r.width / 2) * (scale - 1);
      pinchY.value = event.focalY - origin.y - (origin.y - r.height / 2) * (scale - 1);
    })
    .onFinalize(() => {
      pinchScale.value = withSpring(1, PROFILE_PHOTO_RELEASE_SPRING);
      pinchX.value = withTiming(0, { duration: 300 });
      pinchY.value = withTiming(0, { duration: 300 });
      runOnJS(setPinching)(false);
    });
  const pinched = useAnimatedStyle(() => ({
    transform: [
      { translateX: pinchX.value },
      { translateY: pinchY.value },
      { scale: pinchScale.value },
    ],
  }));
  const dim = useAnimatedStyle(() => ({
    opacity: PINCH_DIM * Math.min(1, Math.max(0, pinchScale.value - 1)),
  }));

  // The avatar's control (the photo menu) only where the avatar rests.
  const controlShown = useSharedValue(1);
  useAnimatedReaction(
    () => !pose.value.shown && Math.abs(offset.value) < 2,
    (atRest, previous) => {
      if (atRest !== previous) {
        controlShown.value = withTiming(atRest ? 1 : 0, { duration: motion.duration.fast });
      }
    },
  );
  const control = useAnimatedStyle(() => ({
    opacity: controlShown.value,
    transform: [{ translateX: pose.value.rect.left }, { translateY: pose.value.rect.top }],
  }));

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: zIndex.overlay }]}>
      {open && overPhoto ? (
        <StatusBar style="light" hidden={Platform.OS === "android"} animated />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            backgroundColor: colors.cutout,
            bottom: -2000,
            left: -2000,
            position: "absolute",
            right: -2000,
            top: -2000,
          },
          dim,
        ]}
      />
      {suction ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { height: window.height, left: 0, position: "absolute", top: 0, width: window.width },
            blackStyle,
          ]}
        >
          {Platform.OS === "android" ? (
            // Android's mask view does not redraw an animated mask: the neck is the shape itself.
            <Svg
              width={window.width}
              height={window.height}
              viewBox={`0 0 ${window.width} ${window.height}`}
            >
              <AnimatedPath animatedProps={blackProps} fill={colors.cutout} />
            </Svg>
          ) : (
            <MaskedView
              style={StyleSheet.absoluteFill}
              maskElement={
                <Svg
                  testID="profile-avatar-suction"
                  width={window.width}
                  height={window.height}
                  viewBox={`0 0 ${window.width} ${window.height}`}
                >
                  <AnimatedPath animatedProps={blackProps} fill={colors.cutout} />
                </Svg>
              }
            >
              <Animated.View
                style={[{ left: 0, overflow: "hidden", position: "absolute", top: 0 }, neckPhoto]}
              >
                <Image
                  accessible={false}
                  source={softSource ?? mascot}
                  cachePolicy="none"
                  blurRadius={softBlur}
                  contentFit="cover"
                  style={StyleSheet.absoluteFill}
                />
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: colors.cutout },
                    neckDarkening,
                  ]}
                />
              </Animated.View>
              <View
                style={{
                  experimental_backgroundImage: SHADE,
                  height: SHADE_REACH + SHADE_FALLOFF,
                  left: 0,
                  position: "absolute",
                  right: 0,
                  top: island.top + island.height - SHADE_REACH,
                }}
              />
            </MaskedView>
          )}
        </Animated.View>
      ) : null}
      <GestureDetector gesture={pinch}>
        <Animated.View
          testID="profile-photo"
          accessible={open}
          accessibilityRole={open ? "imagebutton" : undefined}
          accessibilityLabel={open ? t("profilePhotoShrink") : undefined}
          onAccessibilityEscape={() => setExpanded(false)}
          style={[
            {
              backgroundColor: ground,
              left: 0,
              overflow: "hidden",
              position: "absolute",
              top: 0,
            },
            frame,
          ]}
        >
          <Animated.View style={[StyleSheet.absoluteFill, pinched]}>
            {source ? (
              // Decoded once at full size: the circle shrinking into the island or growing into
              // the open photo never sends it back to be redrawn at another size.
              <Image
                testID="profile-photo-image"
                accessible={false}
                source={source}
                cachePolicy={persist ? "memory-disk" : "memory"}
                allowDownscaling={false}
                contentFit="cover"
                transition={0}
                onError={() => setFailed(image ?? null)}
                onLoad={({ source: loaded }) => setSourceWidth(loaded.width)}
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <Image
                accessible={false}
                source={mascot}
                contentFit="cover"
                style={StyleSheet.absoluteFill}
              />
            )}
          </Animated.View>
          {suction ? (
            <>
              {/* Android leaves a blurred image drawn once its parent fades out: there the darkening alone carries the suck-in. */}
              {Platform.OS === "android" ? null : (
                <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, softCopy]}>
                  <Image
                    accessible={false}
                    source={softSource ?? mascot}
                    cachePolicy="none"
                    blurRadius={softBlur}
                    contentFit="cover"
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: `rgba(0,0,0,${PROFILE_SUCTION_SOFT_DIM})` },
                    ]}
                  />
                </Animated.View>
              )}
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: colors.cutout }, darkening]}
              />
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    experimental_backgroundImage: SHADE,
                    height: SHADE_REACH + SHADE_FALLOFF,
                    left: 0,
                    position: "absolute",
                    right: 0,
                    top: 0,
                  },
                  shade,
                ]}
              />
            </>
          ) : null}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                bottom: 0,
                height: PROFILE_PHOTO_FOOT_BLUR,
                left: 0,
                position: "absolute",
                right: 0,
              },
              foot,
            ]}
          >
            <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: FOOT_SHADE }]} />
          </Animated.View>
          {footShown ? (
            <TopEdgeBlur
              edge="bottom"
              dark
              firm
              height={PROFILE_PHOTO_FOOT_BLUR}
              progress={footBlur}
            />
          ) : null}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                experimental_backgroundImage: TOP_SCRIM,
                height: insets.top + 64,
                left: 0,
                position: "absolute",
                right: 0,
                top: 0,
              },
              scrim,
            ]}
          />
          <Pressable
            testID="profile-photo-press"
            accessible={false}
            onPress={() => {
              if (open) setExpanded(false);
              else if (!avatarControl && expandable) setExpanded(true);
            }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </GestureDetector>
      {avatarControl ? (
        <Animated.View
          pointerEvents={open ? "none" : "box-none"}
          style={[
            {
              height: layout.avatar.height,
              left: 0,
              position: "absolute",
              top: 0,
              width: layout.avatar.width,
            },
            control,
          ]}
        >
          {avatarControl}
        </Animated.View>
      ) : null}
      {gallery ? (
        <ProfilePhotoViewer
          from={gallery}
          to={profileOpenPhotoRect(layout, 0)}
          covering={galleryShown}
          source={source ?? mascot}
          cachePolicy={persist ? "memory-disk" : "memory"}
          name={name}
          editControl={photoEditControl}
          onClose={closeGallery}
        />
      ) : null}
    </View>
  );
}

/** The name and status over the page: they ride it, dock in the bar, or sit on the open photo. */
function ProfileTitles({
  controller,
  pose,
  name,
  status,
  nameColor,
  room,
}: {
  controller: ProfilePageController;
  pose: SharedValue<PhotoPose>;
  name: string;
  status?: string | null;
  nameColor?: string;
  room: ProfileTitleRoom;
}) {
  const { layout, offset, expand } = controller;
  const [nameSize, setNameSize] = useState({ width: 0, height: PROFILE_NAME_LINE });
  const [statusWidth, setStatusWidth] = useState(0);
  const lines = nameSize.height > PROFILE_NAME_LINE * 1.5 ? 2 : 1;
  const { setNameLines } = controller;
  useEffect(() => setNameLines(lines), [setNameLines, lines]);
  const titles = useDerivedValue(() =>
    profileTitlePose(
      offset.value,
      expand.value,
      pose.value.contentShift,
      layout,
      nameSize.width,
      lines,
      statusWidth,
      room,
    ),
  );
  const nameStyle = useAnimatedStyle(() => ({
    opacity: titles.value.nameAlpha,
    transform: [
      { translateX: titles.value.nameX },
      { translateY: titles.value.nameY - nameSize.height / 2 },
      { scale: titles.value.nameScale },
    ],
  }));
  const statusStyle = useAnimatedStyle(() => ({
    opacity: titles.value.statusAlpha,
    transform: [
      { translateX: titles.value.statusX },
      { translateY: titles.value.statusY - PROFILE_STATUS_SIZE * 0.65 },
      { scale: titles.value.statusScale },
    ],
  }));
  const lineStyle = useAnimatedStyle(() => ({
    opacity: titles.value.lineAlpha,
    transform: [{ translateY: titles.value.nameY - 11 }],
  }));
  const statusLineStyle = useAnimatedStyle(() => ({
    opacity: titles.value.statusLineAlpha,
    transform: [{ translateY: titles.value.statusY - 8 }],
  }));
  const rest = useAnimatedStyle(() => ({ opacity: 1 - titles.value.onPhoto }));
  const white = useAnimatedStyle(() => ({ opacity: titles.value.onPhoto }));
  const ink = nameColor ?? colors.label;
  const band = {
    left: layout.bandLeft,
    position: "absolute" as const,
    top: 0,
    width: layout.bandWidth,
  };
  const line = profileTitleRoom(layout, room);
  return (
    <>
      <Animated.View pointerEvents="none" style={[band, { alignItems: "center" }, nameStyle]}>
        <View style={{ maxWidth: layout.bandWidth - 48 }}>
          <Animated.Text
            accessibilityRole="header"
            numberOfLines={2}
            onLayout={({ nativeEvent }) => {
              const { width, height } = nativeEvent.layout;
              if (width !== nameSize.width || height !== nameSize.height)
                setNameSize({ width, height });
            }}
            style={[
              {
                color: ink,
                fontSize: PROFILE_NAME_SIZE,
                fontWeight: "700",
                lineHeight: PROFILE_NAME_LINE,
                textAlign: "center",
              },
              rest,
            ]}
          >
            {name}
          </Animated.Text>
          <Animated.Text
            {...DRAWN_COPY}
            numberOfLines={2}
            style={[
              {
                color: colors.onStage,
                fontSize: PROFILE_NAME_SIZE,
                fontWeight: "700",
                left: 0,
                lineHeight: PROFILE_NAME_LINE,
                position: "absolute",
                right: 0,
                textAlign: "left",
              },
              white,
            ]}
          >
            {name}
          </Animated.Text>
        </View>
      </Animated.View>
      {status ? (
        <Animated.View pointerEvents="none" style={[band, { alignItems: "center" }, statusStyle]}>
          <View style={{ maxWidth: layout.bandWidth - 48 }}>
            <Animated.Text
              numberOfLines={1}
              onLayout={({ nativeEvent }) => setStatusWidth(nativeEvent.layout.width)}
              style={[{ color: colors.secondaryLabel, fontSize: PROFILE_STATUS_SIZE }, rest]}
            >
              {status}
            </Animated.Text>
            <Animated.Text
              {...DRAWN_COPY}
              numberOfLines={1}
              style={[
                {
                  color: ON_PHOTO_STATUS,
                  fontSize: PROFILE_STATUS_SIZE,
                  left: 0,
                  position: "absolute",
                },
                white,
              ]}
            >
              {status}
            </Animated.Text>
          </View>
        </Animated.View>
      ) : null}
      {status ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { left: layout.bandLeft + line.left, position: "absolute", top: 0, width: line.width },
            statusLineStyle,
          ]}
        >
          <Text
            {...DRAWN_COPY}
            numberOfLines={1}
            style={{
              color: colors.secondaryLabel,
              fontSize: PROFILE_DOCKED_STATUS_SIZE,
              lineHeight: 16,
              textAlign: "left",
            }}
          >
            {status}
          </Text>
        </Animated.View>
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            left: layout.bandLeft + line.left,
            position: "absolute",
            top: 0,
            width: line.width,
          },
          lineStyle,
        ]}
      >
        <Text
          {...DRAWN_COPY}
          numberOfLines={1}
          style={{
            color: ink,
            fontSize: PROFILE_TITLE_NAME_SIZE,
            fontWeight: "600",
            lineHeight: 22,
            textAlign: "left",
          }}
        >
          {name}
        </Text>
      </Animated.View>
    </>
  );
}
