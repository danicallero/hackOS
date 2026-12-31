import { act } from "@testing-library/react-native";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useAvatarIsland } from "@/components/avatar-suction";
import { PersonHeroAvatar } from "@/components/person-hero-avatar";
import type { ProfileRect } from "@/lib/profile-page";
import { renderMobile } from "./render";

let mockRegion: { x: number; y: number; width: number; height: number } | null = null;
let mockOnMac = false;
let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => {
  const { reanimatedMock } = require("./reanimated-mock");
  return {
    ...reanimatedMock(),
    useAnimatedProps: (factory: () => unknown) => factory(),
    useAnimatedReaction: (prepare: () => unknown, react: (next: unknown, previous: null) => void) =>
      require("react").useEffect(() => react(prepare(), null)),
    useDerivedValue: (factory: () => unknown) => ({ value: factory() }),
    useReducedMotion: () => mockReduceMotion,
  };
});
jest.mock("@/theme/fold-region", () => ({ useOcclusionRegion: () => mockRegion }));
jest.mock("@/theme/apple-platform", () => ({ isIPadAppOnMac: () => mockOnMac }));
jest.mock("expo-device", () => ({ deviceName: "Tablet", modelId: "iPad16,1" }));
jest.mock("@/lib/api", () => ({ getCurrentSessionCookie: () => null }));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("@/lib/image-tint", () => ({ prefetchImageTint: jest.fn() }));

const ISLAND = { x: 312, y: 12, width: 126, height: 37 };
const HIDDEN = { includeHiddenElements: true };

beforeEach(() => {
  mockRegion = null;
  mockOnMac = false;
  mockReduceMotion = false;
});

async function islandAt(origin: { x: number; y: number }, centreX: number) {
  let island: ProfileRect | null = null;
  function Probe() {
    island = useAvatarIsland({ origin, centreX, safeTop: 24 });
    return <Text>probe</Text>;
  }
  await renderMobile(<Probe />);
  return island as ProfileRect | null;
}

describe("what the photo of a page hides in (H7, H22, H55, #935)", () => {
  it("is the camera over it, in the page's coordinates", async () => {
    mockRegion = ISLAND;
    expect(await islandAt({ x: 0, y: 0 }, 375)).toEqual({
      left: 316,
      top: 16,
      width: 118,
      height: 29,
    });
  });

  it.each(["ios", "android"] as const)("is the top edge without a camera, on %s", async (os) => {
    const platform = jest.replaceProperty(Platform, "OS", os);
    expect(await islandAt({ x: 0, y: 0 }, 375)).toEqual({
      left: 300,
      top: -30,
      width: 150,
      height: 30,
    });
    platform.restore();
  });

  it("is the top edge in a pane that is not under the camera", async () => {
    mockRegion = ISLAND;
    expect(await islandAt({ x: 400, y: 0 }, 200)).toMatchObject({ left: 125, top: -30 });
  });

  it("is nothing with Reduce Motion", async () => {
    mockReduceMotion = true;
    expect(await islandAt({ x: 0, y: 0 }, 375)).toBeNull();
  });

  it("is nothing in a sheet or in a window on a Mac, which have no black frame", async () => {
    expect(await islandAt({ x: 0, y: 32 }, 375)).toBeNull();
    mockOnMac = true;
    expect(await islandAt({ x: 0, y: 0 }, 375)).toBeNull();
  });
});

describe("the photo of a page of staff (H22)", () => {
  const SIZE = 100;
  const TOP = 60;
  async function photoAt(scroll: number, inSheet = false) {
    const page = {
      current: { measureInWindow: (done: (x: number, y: number) => void) => done(0, 0) },
    };
    const measure = jest
      .spyOn(View.prototype as never, "measureLayout" as never)
      .mockImplementation(((_page: unknown, done: (...rect: number[]) => void) =>
        done(325, TOP, SIZE, SIZE)) as never);
    const onDrained = jest.fn();
    const view = await renderMobile(
      <PersonHeroAvatar
        userId={2}
        name="Ada"
        uri={null}
        size={SIZE}
        page={page as never}
        scroll={{ value: scroll } as never}
        startsAtTop
        inSheet={inSheet}
        placement=""
        onDrained={onDrained}
      />,
    );
    await act(async () => {});
    measure.mockRestore();
    return { view, onDrained };
  }

  it("is whole at rest, and gone once the page has carried it past the top edge", async () => {
    const rest = await photoAt(0);
    expect(rest.view.getByTestId("profile-avatar-suction", HIDDEN)).toBeTruthy();
    expect(rest.onDrained).toHaveBeenLastCalledWith(false);
    expect((await photoAt(TOP + SIZE * 2)).onDrained).toHaveBeenLastCalledWith(true);
  });

  it("stays whole while the page does not know where it rests", async () => {
    const { view, onDrained } = await photoAt(Number.NaN);
    expect(onDrained).toHaveBeenLastCalledWith(false);
    const photo = view.getByTestId("person-avatar", HIDDEN).parent;
    expect(StyleSheet.flatten(photo?.props.style).opacity).toBe(1);
  });

  it("only scrolls away in a sheet and with Reduce Motion", async () => {
    const sheet = await photoAt(TOP, true);
    expect(sheet.view.queryByTestId("profile-avatar-suction", HIDDEN)).toBeNull();
    mockReduceMotion = true;
    const { view } = await photoAt(TOP);
    expect(view.queryByTestId("profile-avatar-suction", HIDDEN)).toBeNull();
  });
});
