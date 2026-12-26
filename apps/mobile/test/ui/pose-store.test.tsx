import { act, render } from "@testing-library/react-native";
import { Dimensions, Platform, Text, View } from "react-native";

let mockPose = {
  region: null as null | { x: number; y: number; width: number; height: number },
  barEdge: "right" as "left" | "right" | null,
  occlusion: null as null | { x: number; y: number; width: number; height: number },
};
let mockOnChange: ((pose: typeof mockPose) => void) | null = null;
const mockGetPose = jest.fn(() => Promise.resolve(mockPose));
const mockRemoveListener = jest.fn();
const mockAddListener = jest.fn((_name: string, listener: typeof mockOnChange) => {
  mockOnChange = listener;
  return { remove: mockRemoveListener };
});

jest.mock("@/modules/fold-region", () => ({
  __esModule: true,
  default: {
    addListener: (name: string, listener: typeof mockOnChange) => mockAddListener(name, listener),
    getPose: () => mockGetPose(),
  },
}));

import { usePose } from "@/theme/fold-region";

function Consumer() {
  const pose = usePose();
  return (
    <Text>{`${pose.barEdge}:${pose.region?.x ?? "none"}:${pose.occlusion?.x ?? "none"}`}</Text>
  );
}

function setWindow(width: number, height: number) {
  const metrics = { width, height, scale: 3, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

describe("shared pose", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPose = { region: null, barEdge: "right", occlusion: null };
    mockOnChange = null;
    mockGetPose.mockClear();
    mockAddListener.mockClear();
    mockRemoveListener.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("uses one asynchronous native subscription and read for every mounted consumer", async () => {
    const screen = await render(
      <View>
        <Consumer />
        <Consumer />
      </View>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockAddListener).toHaveBeenCalledTimes(1);
    expect(mockGetPose).toHaveBeenCalledTimes(1);
    await screen.unmount();
    expect(mockRemoveListener).toHaveBeenCalledTimes(1);
  });

  it("refreshes the pose asynchronously when the window resizes", async () => {
    const screen = await render(<Consumer />);
    await act(async () => {
      await Promise.resolve();
    });
    mockPose = {
      region: { x: 470, y: 0, width: 12, height: 669 },
      barEdge: "left",
      occlusion: null,
    };
    await act(async () => {
      setWindow(952, 669);
      await Promise.resolve();
    });
    expect(mockGetPose).toHaveBeenCalledTimes(2);
    expect(screen.getByText("left:470:none")).toBeTruthy();
    await screen.unmount();
    expect(mockRemoveListener).toHaveBeenCalledTimes(1);
  });

  it("publishes native pose changes to every consumer", async () => {
    const screen = await render(<Consumer />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockAddListener).toHaveBeenCalledTimes(1);
    expect(mockOnChange).not.toBeNull();
    await act(async () => {
      mockOnChange?.({
        region: { x: 470, y: 0, width: 12, height: 669 },
        barEdge: "left",
        occlusion: { x: 890, y: 20, width: 30, height: 30 },
      });
      await Promise.resolve();
    });
    expect(screen.getByText("left:470:890")).toBeTruthy();
    await screen.unmount();
  });

  it("has no side column on an iPad, whatever edge a resized window reports (H55)", async () => {
    const pad = jest.spyOn(Platform as { isPad: boolean }, "isPad", "get").mockReturnValue(true);
    const screen = await render(<Consumer />);
    await act(async () => {
      mockOnChange?.({ region: null, barEdge: "left", occlusion: null });
    });
    expect(screen.getByText("null:none:none")).toBeTruthy();
    await screen.unmount();
    pad.mockRestore();
  });

  it("removes the native listener when the last consumer unmounts", async () => {
    const screen = await render(<Consumer />);
    await act(async () => {
      await Promise.resolve();
    });
    await screen.unmount();
    expect(mockRemoveListener).toHaveBeenCalledTimes(1);
  });
});
