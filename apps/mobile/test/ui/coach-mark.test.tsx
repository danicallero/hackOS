import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { bezierLength, CoachMark, useCoachMark } from "@/components/coach-mark";
import { renderMobile } from "./render";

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
