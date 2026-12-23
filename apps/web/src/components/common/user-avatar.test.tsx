import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type EnlargePhoto, UserAvatar } from "./user-avatar";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string, values?: { name: string }) => `${key} ${values?.name}` }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;
const opened = vi.fn((event: React.MouseEvent) => event.preventDefault());

beforeEach(() => {
  vi.useFakeTimers();
  opened.mockClear();
  vi.stubGlobal(
    "Image",
    class extends EventTarget {
      complete = true;
      naturalWidth = 1;
      src = "";
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const show = (enlarge: EnlargePhoto, image: string | null = "/photo") =>
  act(() => {
    const avatar = <UserAvatar name="Ada" image={image} enlarge={enlarge} decorative />;
    root.render(
      enlarge === "nested" ? (
        <a href="/users/1" onClick={opened}>
          {avatar}
        </a>
      ) : (
        avatar
      ),
    );
  });
const large = () => document.querySelector('[role="img"][aria-label="Ada"]');
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const pointer = (target: Element, type: string, pointerType: string) =>
  act(() => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    target.dispatchEvent(event);
  });
const tap = (target: Element) => {
  pointer(target, "pointerdown", "touch");
  act(() => (target as HTMLElement).click());
};

it("enlarges a photo after the pointer rests on it, and puts it away after (H36)", () => {
  show("control");
  const trigger = host.querySelector("button")!;
  expect(trigger.getAttribute("aria-label")).toBe("enlargePhotoOf Ada");
  pointer(trigger, "pointerover", "mouse");
  wait(200);
  expect(large()).toBeNull();
  wait(300);
  expect(large()).not.toBeNull();
  pointer(trigger, "pointerout", "mouse");
  wait(200);
  expect(large()).toBeNull();
});

it("opens at once when pressed and closes on the next press or Escape (H36)", () => {
  show("control");
  const trigger = host.querySelector("button")!;
  tap(trigger);
  expect(large()).not.toBeNull();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  tap(trigger);
  expect(large()).toBeNull();
  act(() => trigger.click());
  expect(large()).not.toBeNull();
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(large()).toBeNull();
});

it("inside a link adds no control, shows on tap and leaves a click to the link (H22)", () => {
  show("nested");
  expect(host.querySelector("button")).toBeNull();
  const photo = host.querySelector("a > span")!;
  tap(photo);
  expect(large()).not.toBeNull();
  expect(opened).not.toHaveBeenCalled();
  act(() => (large() as HTMLElement).click());
  expect(opened).not.toHaveBeenCalled();
  expect(large()).toBeNull();
  pointer(photo, "pointerdown", "mouse");
  act(() => (photo as HTMLElement).click());
  expect(opened).toHaveBeenCalledOnce();
});

it("never enlarges the mascot", () => {
  show("control", null);
  expect(host.querySelector("button")).toBeNull();
});
