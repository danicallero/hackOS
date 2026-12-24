import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { bezierLength, CoachMark, useCoachMark } from "@/components/coach-mark";
import FoldRegion from "@/modules/fold-region";
import { renderMobile } from "./render";

jest.mock("@/modules/fold-region", () => ({
  __esModule: true,
  default: { barItemFrame: jest.fn(async () => null) },
}));
const mockBarItemFrame = jest.mocked(FoldRegion?.barItemFrame as jest.Mock);

const frame = { x: 300, y: 60, width: 44, height: 44 };

it("shows the callout over the target and dismisses on the dimmed area (H29)", async () => {
  const onDismiss = jest.fn();
  const onTargetPress = jest.fn();
  await renderMobile(
    <CoachMark frame={frame} text="Tap here" onDismiss={onDismiss} onTargetPress={onTargetPress} />,
  );
  expect(screen.getAllByText("Tap here").length).toBeGreaterThan(0);
  fireEvent.press(screen.getByTestId("coach-mark-scrim"));
  await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1));
  expect(onTargetPress).not.toHaveBeenCalled();
});

it("dismisses through the target and does what it does", async () => {
  const onDismiss = jest.fn();
  const onTargetPress = jest.fn();
  await renderMobile(
    <CoachMark frame={frame} text="Tap here" onDismiss={onDismiss} onTargetPress={onTargetPress} />,
  );
  fireEvent.press(screen.getByTestId("coach-mark-target"));
  expect(onTargetPress).toHaveBeenCalledTimes(1);
});

it("moves the spotlight and the arrow with the target (#1893)", async () => {
  let moveTo = (_x: number) => {};
  function Moving() {
    const [x, setX] = useState(300);
    moveTo = setX;
    return (
      <CoachMark
        frame={{ ...frame, x }}
        text="Tap here"
        onDismiss={() => {}}
        onTargetPress={() => {}}
      />
    );
  }
  const view = await renderMobile(<Moving />);
  const spotlight = () =>
    StyleSheet.flatten(view.getByTestId("coach-mark-target").props.style).left as number;
  const before = spotlight();
  await act(async () => moveTo(244));
  expect(spotlight()).toBe(before - 56);
  expect(view.getByTestId("coach-mark-head").props.d).toContain(`L ${244 + 22} `);
});

it("renders nothing until the target has been measured", async () => {
  await renderMobile(
    <CoachMark frame={null} text="Tap here" onDismiss={() => {}} onTargetPress={() => {}} />,
  );
  expect(screen.queryByTestId("coach-mark")).toBeNull();
});

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

describe("coach mark persistence (H29)", () => {
  const anchor = {
    current: {
      measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
        done(300, 60, 44, 44),
    },
  };
  const hook = () =>
    renderHook(() =>
      useCoachMark({
        name: "projects-queue",
        userId: 1,
        enabled: true,
        anchor: anchor as never,
        barItemLabel: "Queue",
      }),
    );

  it("a scrim tap hides it for the visit only and returns on the next one", async () => {
    const { result } = await hook();
    await waitFor(() => expect(result.current.frame).not.toBeNull());
    await act(async () => {
      result.current.hide();
    });
    expect(result.current.frame).toBeNull();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    await act(async () => {
      result.current.rearm();
    });
    await waitFor(() => expect(result.current.frame).not.toBeNull());
  });

  it("opening My queue marks it seen for good", async () => {
    const { result } = await hook();
    await waitFor(() => expect(result.current.frame).not.toBeNull());
    await act(async () => {
      result.current.markSeen();
    });
    expect(result.current.frame).toBeNull();
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "hackos.coach-mark-seen.projects-queue",
      "1",
    );
    await act(async () => {
      result.current.rearm();
    });
    expect(result.current.frame).toBeNull();
  });
});

describe("a target that moves after it was measured (#1893)", () => {
  const hook = (anchor: { current: unknown }) =>
    renderHook(() =>
      useCoachMark({
        name: "contacts",
        userId: 1,
        enabled: true,
        anchor: anchor as never,
        barItemLabel: "Queue",
      }),
    );

  it("follows a React view", async () => {
    let x = 300;
    const { result } = await hook({
      current: {
        measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
          done(x, 60, 44, 44),
      },
    });
    await waitFor(() => expect(result.current.frame?.x).toBe(300));
    x = 244;
    await waitFor(() => expect(result.current.frame?.x).toBe(244));
  });

  it("follows a native toolbar item and keeps the same frame while it stands still", async () => {
    mockBarItemFrame.mockResolvedValue({ x: 300, y: 60, width: 44, height: 44 });
    const { result } = await hook({ current: null });
    await waitFor(() => expect(result.current.frame?.x).toBe(300));
    const still = result.current.frame;
    const asked = mockBarItemFrame.mock.calls.length;
    await waitFor(() => expect(mockBarItemFrame.mock.calls.length).toBeGreaterThan(asked));
    expect(result.current.frame).toBe(still);
    mockBarItemFrame.mockResolvedValue({ x: 244, y: 60, width: 44, height: 44 });
    await waitFor(() => expect(result.current.frame?.x).toBe(244));
  });

  it("stops asking once the hint is hidden or its screen loses focus", async () => {
    mockBarItemFrame.mockResolvedValue({ x: 300, y: 60, width: 44, height: 44 });
    const { result } = await hook({ current: null });
    let blur = () => {};
    await act(async () => {
      blur = result.current.rearm();
    });
    await waitFor(() => expect(result.current.frame).not.toBeNull());
    await act(async () => blur());
    expect(result.current.frame).toBeNull();
    const asked = mockBarItemFrame.mock.calls.length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(mockBarItemFrame).toHaveBeenCalledTimes(asked);
  });
});

it("draws the arrow with a dash as long as the curve (H29)", async () => {
  expect(bezierLength([0, 0], [0, 10], [10, 20], [10, 30])).toBeGreaterThan(30);
  expect(bezierLength([0, 0], [10, 0], [20, 0], [30, 0])).toBeCloseTo(30, 5);
  const view = await renderMobile(
    <CoachMark frame={frame} text="Tap here" onDismiss={() => {}} onTargetPress={() => {}} />,
  );
  const dash = view.getByTestId("coach-mark-shaft").props.strokeDasharray;
  expect(dash[0]).toBe(dash[1]);
  expect(dash[0]).toBeGreaterThan(30);
  expect(view.getByTestId("coach-mark-head").props.strokeDasharray).toHaveLength(2);
});
