import { act, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, Text, UIManager } from "react-native";
import { InkTextInput } from "@/components/ink-text-input";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { KeyboardRoomContext } from "@/components/keyboard-scroll-view";
import { renderMobile } from "./render";

const listeners: Record<string, Set<(event: object) => void>> = {};
async function emit(name: string, event: object = {}) {
  await act(async () => {
    for (const listener of listeners[name] ?? []) listener(event);
  });
}

beforeEach(() => {
  for (const name of Object.keys(listeners)) delete listeners[name];
  jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
    const heard = listeners[name] ?? new Set();
    listeners[name] = heard;
    heard.add(listener as (event: object) => void);
    return { remove: () => heard.delete(listener as (event: object) => void) } as never;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const bottom = () => StyleSheet.flatten(screen.getByText("page").parent?.props.style).paddingBottom;

const page = (
  <KeyboardRoomView rest={20}>
    <Text>page</Text>
  </KeyboardRoomView>
);

it("rests above the home indicator while the keyboard is closed (H55, #1935)", async () => {
  await renderMobile(page);
  expect(bottom()).toBe(20);
});

it("on iOS follows the keyboard before it moves, not once it is up (H55, #1935)", async () => {
  await renderMobile(page);
  expect(listeners.keyboardWillShow?.size).toBe(1);
  expect(listeners.keyboardWillHide?.size).toBe(1);
  expect(listeners.keyboardDidShow).toBeUndefined();
});

it("on Android drops its resting room while the keyboard is open (H55, #1935)", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  jest.spyOn(AccessibilityInfo, "prefersCrossFadeTransitions").mockResolvedValue(false);
  await renderMobile(page);
  expect(bottom()).toBe(20);
  await emit("keyboardWillShow", { endCoordinates: { screenY: 500, height: 300 }, duration: 0 });
  await emit("keyboardDidShow", { endCoordinates: { screenY: 500, height: 300 }, duration: 0 });
  expect(bottom()).toBe(0);
});

it("leaves the room to a sheet that already makes it (H55, #1935)", async () => {
  await renderMobile(
    <KeyboardRoomContext.Provider value={true}>{page}</KeyboardRoomContext.Provider>,
  );
  expect(bottom()).toBe(20);
  expect(listeners.keyboardWillShow).toBeUndefined();
});

describe("a field that opens with the cursor in it (H55, #1935)", () => {
  let focused = true;
  async function open(os: "ios" | "android") {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, "OS", os);
    focused = true;
    const ask = jest.spyOn(UIManager, "dispatchViewManagerCommand").mockImplementation(() => {});
    const field = { current: null as { isFocused: () => boolean } | null };
    await renderMobile(<InkTextInput ref={field as never} autoFocus />);
    if (field.current) field.current.isFocused = () => focused;
    return ask;
  }
  const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

  it("asks Android for the keyboard until it is up", async () => {
    const ask = await open("android");
    await wait(200);
    expect(ask.mock.calls.length).toBeGreaterThan(1);
    await emit("keyboardDidShow", { endCoordinates: { screenY: 500, height: 300 } });
    ask.mockClear();
    await wait(1000);
    expect(ask).not.toHaveBeenCalled();
  });

  it("still asks when the focus is announced late, and stops when it is lost", async () => {
    const ask = await open("android");
    focused = false;
    await wait(100);
    expect(ask).not.toHaveBeenCalled();
    focused = true;
    await wait(100);
    expect(ask).toHaveBeenCalled();
    focused = false;
    await wait(100);
    ask.mockClear();
    focused = true;
    await wait(500);
    expect(ask).not.toHaveBeenCalled();
  });

  it("gives up when no keyboard comes, as with a physical one", async () => {
    const ask = await open("android");
    await wait(3000);
    ask.mockClear();
    await wait(1000);
    expect(ask).not.toHaveBeenCalled();
  });

  it("leaves iOS alone", async () => {
    const ask = await open("ios");
    await wait(500);
    expect(ask).not.toHaveBeenCalled();
  });
});
