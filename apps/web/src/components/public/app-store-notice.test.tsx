import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStoreNotice, isIosVisitor } from "./app-store-notice";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";

let container: HTMLDivElement;
let root: Root;

async function render(agent: string, referrer = "") {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
  vi.spyOn(document, "referrer", "get").mockReturnValue(referrer);
  await act(async () => root.render(<AppStoreNotice />));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.sessionStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("isIosVisitor", () => {
  it("recognizes iPhone, iPad and an iPad posing as a Mac", () => {
    expect(isIosVisitor(IPHONE, "iPhone", 5)).toBe(true);
    expect(isIosVisitor(MAC, "MacIntel", 5)).toBe(true);
    expect(isIosVisitor(MAC, "MacIntel", 0)).toBe(false);
    expect(isIosVisitor("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5)).toBe(false);
  });
});

describe("AppStoreNotice", () => {
  it("offers the App Store to an iPhone that arrives without a referrer", async () => {
    await render(IPHONE);
    const link = container.querySelector<HTMLAnchorElement>("a");
    expect(link?.href).toMatch(/^https:\/\/apps\.apple\.com\/app\/id\d+$/);
  });

  it("stays out of the way of other visitors and referred navigation", async () => {
    await render(MAC);
    expect(container.querySelector("a")).toBeNull();
    await render(IPHONE, "https://example.org/");
    expect(container.querySelector("a")).toBeNull();
  });

  it("is dismissed for the session", async () => {
    await render(IPHONE);
    await act(async () => container.querySelector<HTMLButtonElement>("button")?.click());
    expect(container.querySelector("a")).toBeNull();
    expect(window.sessionStorage.getItem("hackos.app-store-notice.dismissed")).toBe("true");
  });
});
