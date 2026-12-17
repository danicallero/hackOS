import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import {
  type ProfileAvatarCollapseController,
  useProfileAvatarCollapse,
} from "@/components/profile-avatar-collapse";
import {
  ProfilePhotoExpansion,
  ProfilePhotoPage,
  profileRefreshControl,
} from "@/components/profile-photo-expansion";
import {
  PROFILE_PHOTO_COLLAPSE_OFFSET,
  PROFILE_PHOTO_PULL_THRESHOLD,
  PROFILE_PHOTO_REST,
  profilePhotoExpandedFrame,
  profilePhotoFrameAt,
  profilePhotoHeldOffset,
  profilePhotoPageShift,
  profilePhotoPullScale,
  profilePhotoRubberBand,
  profilePhotoShape,
  profilePhotoShouldExpand,
} from "@/lib/profile-photo-expansion";
import { radius } from "@/theme/tokens";
import { renderMobile } from "./render";

let mockReducedMotion = false;
// Expose the scroll worklets as plain callbacks so a pull can be replayed, and keep shared values
// across renders, which the stock mock recreates.
jest.mock("react-native-reanimated", () => ({
  ...require("react-native-reanimated/mock"),
  useSharedValue: (initial: unknown) => require("react").useRef({ value: initial }).current,
  useReducedMotion: () => mockReducedMotion,
  useAnimatedScrollHandler: (handlers: unknown) => handlers,
}));
jest.mock("@/lib/directory", () => ({ apiImageSource: (uri: string) => ({ uri }) }));
jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
const mockHaptic = jest.fn();
jest.mock("@/lib/haptics", () => ({ haptic: (intent: string) => mockHaptic(intent) }));

const phone = {
  paneWidth: 402,
  paneHeight: 874,
  side: { left: 0, right: 0 },
  topInset: 62,
  avatarSize: 112,
};
const circle = { centerX: 201, centerY: 180, size: 112 };

describe("profile photo expansion geometry (H7, H55)", () => {
  it("opens a square photo whole, edge to edge from the top of a phone", () => {
    expect(profilePhotoExpandedFrame(phone)).toEqual({
      left: 0,
      top: 0,
      width: 402,
      height: 402,
      bleeds: true,
    });
  });

  it("spans its pane between the system side columns", () => {
    const frame = profilePhotoExpandedFrame({
      ...phone,
      paneWidth: 480,
      side: { left: 0, right: 80 },
    });
    expect(frame).toMatchObject({ left: 0, width: 400, bleeds: true });
  });

  it("fits a wide pane under the status bar, whole and centred, with page left below", () => {
    const frame = profilePhotoExpandedFrame({ ...phone, paneWidth: 1024, paneHeight: 768 });
    expect(frame).toMatchObject({ top: 62, width: 486, height: 486, bleeds: false });
    if (!frame) throw new Error("expected a frame");
    expect(profilePhotoFrameAt(circle, frame, 1, 0).borderRadius).toBe(radius.container);
    expect(frame.left + 243).toBe(512);
    expect(frame.top + frame.height).toBe(768 - 220);
  });

  it("does not open where it would not enlarge the photo", () => {
    expect(profilePhotoExpandedFrame({ ...phone, paneWidth: 874, paneHeight: 402 })).toBeNull();
    expect(profilePhotoExpandedFrame({ ...phone, paneWidth: 0 })).toBeNull();
  });

  it("is exactly the circle at 0 and the open frame at 1", () => {
    const expanded = profilePhotoExpandedFrame(phone);
    if (!expanded) throw new Error("expected a frame");
    const closed = profilePhotoFrameAt(circle, expanded, 0, 0);
    expect(closed).toMatchObject({ left: 145, top: 124, width: 112, height: 112 });
    expect(closed.borderRadius).toBe(56);
    expect(profilePhotoFrameAt(circle, expanded, 1, 0)).toEqual({
      left: 0,
      top: 0,
      width: 402,
      height: 402,
      borderRadius: 0,
      imageScale: 1,
    });
  });

  it("always covers its clip with the picture", () => {
    const expanded = profilePhotoExpandedFrame(phone);
    if (!expanded) throw new Error("expected a frame");
    for (let shape = 0; shape <= 1; shape += 0.05) {
      const at = profilePhotoFrameAt(circle, expanded, shape, 0);
      expect(expanded.width * at.imageScale).toBeGreaterThanOrEqual(at.width - 0.001);
      expect(expanded.height * at.imageScale).toBeGreaterThanOrEqual(at.height - 0.001);
    }
  });

  it("stretches the open photo with a further pull, its top fixed to the pane", () => {
    const expanded = profilePhotoExpandedFrame(phone);
    if (!expanded) throw new Error("expected a frame");
    const at = profilePhotoFrameAt(circle, expanded, 1, 40);
    expect(at.top).toBeCloseTo(0);
    expect(at.height).toBeCloseTo(442);
    expect(at.left).toBeCloseTo(-20);
  });

  it("starts the drop only from a closed circle, and never jumps on the way", () => {
    const carry = 20;
    // Held at the start of the drop for as long as the photo is open at all.
    expect(profilePhotoHeldOffset(90, carry, 1)).toBe(carry);
    expect(profilePhotoHeldOffset(90, carry, 0)).toBe(carry);
    expect(profilePhotoHeldOffset(90, carry, PROFILE_PHOTO_REST)).toBeCloseTo(90);
    // Before the drop starts the page follows the finger.
    expect(profilePhotoHeldOffset(12, carry, 1)).toBe(12);
    let previous = profilePhotoHeldOffset(90, carry, 1);
    for (let e = 1; e >= PROFILE_PHOTO_REST; e -= 0.01) {
      const held = profilePhotoHeldOffset(90, carry, e);
      expect(held).toBeGreaterThanOrEqual(previous);
      expect(held - previous).toBeLessThan(3);
      if (profilePhotoShape(e) > 0) expect(held).toBe(carry);
      previous = held;
    }
  });

  it("moves the page so the name keeps its gap below the photo", () => {
    expect(profilePhotoPageShift({ left: 0, top: 0, width: 402, height: 402 }, 236)).toBe(166);
    expect(profilePhotoPageShift({ left: 0, top: 0, width: 100, height: 100 }, 236)).toBe(0);
  });

  it("opens only under a finger that pulls past the threshold", () => {
    const past = PROFILE_PHOTO_PULL_THRESHOLD;
    expect(profilePhotoShouldExpand(false, true, true, 0, past)).toBe(true);
    expect(profilePhotoShouldExpand(false, true, true, 0, past - 1)).toBe(false);
    // A fling bouncing at the top has no finger on it.
    expect(profilePhotoShouldExpand(false, true, false, 0, past * 2)).toBe(false);
    expect(profilePhotoShouldExpand(false, false, true, 0, past)).toBe(false);
  });

  it("stays open at the top and closes on any scroll past it", () => {
    expect(profilePhotoShouldExpand(true, true, false, 0, 0)).toBe(true);
    expect(profilePhotoShouldExpand(true, true, true, PROFILE_PHOTO_COLLAPSE_OFFSET, 0)).toBe(
      false,
    );
  });

  it("resists the pull, more the further it goes", () => {
    expect(profilePhotoPullScale(0)).toBe(1);
    expect(profilePhotoPullScale(500)).toBe(profilePhotoPullScale(PROFILE_PHOTO_PULL_THRESHOLD));
    expect(profilePhotoRubberBand(-10, 800)).toBe(0);
    const first = profilePhotoRubberBand(100, 800);
    const second = profilePhotoRubberBand(200, 800) - first;
    expect(first).toBeLessThan(100);
    expect(second).toBeLessThan(first);
  });
});

type Handlers = Record<
  "onBeginDrag" | "onScroll" | "onEndDrag",
  (event: { contentOffset: { x: number; y: number }; velocity: { x: number; y: number } }) => void
>;

describe("pulling a profile photo open (H7, H55)", () => {
  const platform = Platform.OS;
  const onExpand = jest.fn();
  const onRefresh = jest.fn();
  let controller: ProfileAvatarCollapseController;

  let setImage: (image: string | null) => void;

  function Screen({ initial }: { initial: string | null }) {
    const [image, changeImage] = useState(initial);
    setImage = changeImage;
    controller = useProfileAvatarCollapse(undefined, { insetAdjusted: false, onExpand });
    return (
      <View testID="host" onLayout={controller.onHostLayout}>
        <View testID="refresh">
          {profileRefreshControl(controller, { refreshing: false, onRefresh })}
        </View>
        <ProfilePhotoPage controller={controller}>
          <Text>Ada Example</Text>
        </ProfilePhotoPage>
        <ProfilePhotoExpansion controller={controller} image={image} />
      </View>
    );
  }

  const event = (y: number) => ({ contentOffset: { x: 0, y }, velocity: { x: 0, y: 0 } });
  const handlers = () => controller.onScroll as unknown as Handlers;
  async function pull(...offsets: number[]) {
    await act(async () => {
      handlers().onBeginDrag(event(0));
      for (const y of offsets) handlers().onScroll(event(y));
    });
  }

  async function open(image: string | null = "https://example.test/photo.jpg") {
    jest.useFakeTimers();
    await renderMobile(<Screen initial={image} />);
    const frame = { x: 145, y: 124, width: 112, height: 112 };
    const at = (x: number, y: number, width: number, height: number) => ({
      current: {
        measureInWindow: (done: (...frame: number[]) => void) => done(x, y, width, height),
      },
    });
    Object.assign(controller.hostRef, at(0, 0, 402, 874));
    Object.assign(controller.anchorRef, at(frame.x, frame.y, frame.width, frame.height));
    await act(async () => {
      controller.onHostLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 402, height: 874 } },
      } as never);
      controller.onAnchorLayout({ nativeEvent: { layout: frame } } as never);
      jest.advanceTimersByTime(1500);
    });
  }
  async function load(width = 1024, height = 1024) {
    await fireEvent(
      screen.getByTestId("profile-photo-expansion-image", { includeHiddenElements: true }),
      "load",
      { nativeEvent: { source: { width, height } } },
    );
  }

  beforeEach(() => {
    mockHaptic.mockClear();
    onExpand.mockClear();
    mockReducedMotion = false;
  });
  // The open photo's status bar defers an update when it unmounts: unmount while the fake clock
  // can still run it, or the suite never finishes on Node 22.
  afterEach(async () => {
    await act(async () => screen.unmount());
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    Object.defineProperty(Platform, "OS", { configurable: true, value: platform });
  });

  it("opens at the threshold with one tap of feedback and one refresh", async () => {
    await open();
    await load();
    expect(controller.expandable).toBe(true);
    await pull(-10, -PROFILE_PHOTO_PULL_THRESHOLD + 1);
    expect(controller.expanded).toBe(false);
    expect(mockHaptic).not.toHaveBeenCalled();
    await act(async () => handlers().onScroll(event(-PROFILE_PHOTO_PULL_THRESHOLD)));
    await act(async () => handlers().onScroll(event(-60)));
    expect(controller.expanded).toBe(true);
    expect(controller.expansion.value).toBe(1);
    expect(mockHaptic.mock.calls).toEqual([["medium"]]);
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it("leaves the avatar's measurement for after a bounce instead of polling every frame", async () => {
    await open();
    await pull(-20);
    await act(async () => {
      controller.onAnchorLayout();
      jest.advanceTimersByTime(1500);
    });
    jest.advanceTimersByTime(1000);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("returns to the circle when let go before the threshold", async () => {
    await open();
    await load();
    await pull(-20);
    await act(async () => {
      handlers().onEndDrag(event(-20));
      handlers().onScroll(event(-50));
      handlers().onScroll(event(0));
    });
    expect(controller.expanded).toBe(false);
    expect(controller.expansion.value).toBe(PROFILE_PHOTO_REST);
    expect(onExpand).not.toHaveBeenCalled();
  });

  it("stays open on release and closes on the way up", async () => {
    await open();
    await load();
    await pull(-40);
    await act(async () => {
      handlers().onEndDrag(event(-40));
      handlers().onScroll(event(0));
    });
    expect(controller.expanded).toBe(true);
    await pull(1);
    expect(controller.expanded).toBe(true);
    await pull(PROFILE_PHOTO_COLLAPSE_OFFSET);
    expect(controller.expanded).toBe(false);
    expect(controller.expansion.value).toBe(PROFILE_PHOTO_REST);
  });

  it("leaves a mascot and a photo that has not loaded to the refresh control", async () => {
    await open(null);
    expect(screen.queryByTestId("profile-photo-expansion")).toBeNull();
    await pull(-80);
    expect(controller.expanded).toBe(false);
    expect(screen.getByTestId("refresh").children).toHaveLength(1);
  });

  it("gives the pull to the photo once it has loaded", async () => {
    await open();
    expect(screen.getByTestId("refresh").children).toHaveLength(1);
    await load();
    expect(screen.getByTestId("refresh").children).toHaveLength(0);
    // Without any control React Native renders another tree, which remounts the page.
    expect(profileRefreshControl(controller, { refreshing: false, onRefresh })).toBeTruthy();
  });

  it("keeps Android's refresh control mounted but off, so the list is not remounted", async () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
    await open();
    await load();
    const control = profileRefreshControl(controller, { refreshing: false, onRefresh });
    expect(control?.props.enabled).toBe(false);
  });

  it("closes when the photo is removed", async () => {
    await open();
    await load();
    await act(async () => controller.setPhotoExpanded(true));
    expect(controller.expanded).toBe(true);
    await act(async () => setImage(null));
    expect(controller.expanded).toBe(false);
  });

  it("opens without a gesture and closes from a labelled button", async () => {
    await open();
    await load();
    expect(screen.queryByRole("imagebutton", { name: "Shrink photo" })).toBeNull();
    await act(async () => controller.setPhotoExpanded(true));
    expect(onExpand).toHaveBeenCalledTimes(1);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.press(screen.getByRole("imagebutton", { name: "Shrink photo" }));
    expect(controller.expanded).toBe(false);
  });

  it("only fades under Reduce Motion", async () => {
    mockReducedMotion = true;
    await open();
    await load();
    const layer = () =>
      StyleSheet.flatten(
        screen.getByTestId("profile-photo-expansion", { includeHiddenElements: true }).props.style,
      );
    expect(layer()).toMatchObject({ width: 402, height: 402, opacity: 0 });
    await act(async () => controller.setPhotoExpanded(true));
    expect(controller.expansion.value).toBe(1);
  });
});
