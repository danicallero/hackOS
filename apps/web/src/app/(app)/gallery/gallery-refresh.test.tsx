import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { GalleryRefresh } from "./gallery-refresh";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), subscribe: vi.fn(), language: "es" }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: mocks.language }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/use-event-source", () => ({ useEventSource: mocks.subscribe }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
  mocks.language = "es";
  document.documentElement.dataset.localeReady = "false";
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("refreshes once, jittered, for a burst across its streams, without polling", async () => {
  vi.useFakeTimers();
  root = createRoot(document.createElement("div"));
  await act(async () => root?.render(<GalleryRefresh language="es" />));
  const streams = mocks.subscribe.mock.calls.map(([, options]) => options);
  act(() => {
    streams[0]?.onEvent();
    streams[1]?.onEvent();
    streams[2]?.onResync();
    vi.advanceTimersByTime(3_000);
  });
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(10 * 60_000));
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

it("cancels a pending refresh on unmount", async () => {
  vi.useFakeTimers();
  root = createRoot(document.createElement("div"));
  await act(async () => root?.render(<GalleryRefresh language="es" />));
  act(() => mocks.subscribe.mock.calls[0]?.[1].onEvent());
  await act(async () => root?.unmount());
  root = null;
  act(() => vi.advanceTimersByTime(10_000));
  expect(mocks.refresh).not.toHaveBeenCalled();
});

it("asks for the page again when the reader's language is not the one it was written in (H50)", async () => {
  root = createRoot(document.createElement("div"));
  // Spanish is only the shell that hydrates until the stored language is read.
  await act(async () => root?.render(<GalleryRefresh language="en" />));
  expect(mocks.refresh).not.toHaveBeenCalled();

  document.documentElement.dataset.localeReady = "true";
  mocks.language = "en";
  await act(async () => root?.render(<GalleryRefresh language="en" />));
  expect(mocks.refresh).not.toHaveBeenCalled();

  mocks.language = "gl";
  await act(async () => root?.render(<GalleryRefresh language="en" />));
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});
