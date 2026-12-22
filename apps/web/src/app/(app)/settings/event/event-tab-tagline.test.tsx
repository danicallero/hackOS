import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import { EventConfigProvider } from "./event-config-context";
import { EventTab } from "./event-tab";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
const apiMock = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, api: apiMock }));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ language: "gl", t: (key: string) => key }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetServerStateForTests();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const tagline = () =>
  container.querySelector<HTMLInputElement>('input[aria-label^="taglineLabel"]');

it("opens a tagline saved before translations and saves it per language (H49)", async () => {
  const config = { name: "Event", tagline: "Build", taglineI18n: null, timezone: "Europe/Madrid" };
  apiMock.get.mockResolvedValue(config);
  apiMock.put.mockResolvedValue(config);
  await act(async () =>
    root.render(
      <EventConfigProvider>
        <EventTab view="general" onDirtyChange={vi.fn()} />
      </EventConfigProvider>,
    ),
  );
  await vi.waitFor(() => expect(tagline()?.value).toBe("Build"));

  await act(async () => {
    const input = tagline() as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Ship");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => container.querySelector("form")?.requestSubmit());
  await vi.waitFor(() =>
    expect(apiMock.put).toHaveBeenCalledWith("/api/event", {
      name: "Event",
      taglineI18n: { en: "Ship", es: "", gl: "" },
      timezone: "Europe/Madrid",
    }),
  );
});
