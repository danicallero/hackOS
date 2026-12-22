import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get },
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));

import { ApplicationTab } from "./application-tab";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetServerStateForTests();
  get.mockReset();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

const retry = () =>
  [...container.querySelectorAll("button")].find((b) => b.textContent === "retry");

it("offers Retry after a transient failure and recovers (H13)", async () => {
  get.mockRejectedValueOnce(new ApiError(503, "unavailable", "Unavailable"));
  await act(async () => root.render(<ApplicationTab userId={5} />));
  expect(retry()).toBeDefined();
  get.mockResolvedValueOnce({ responses: [] });
  await act(async () => retry()?.click());
  expect(container.textContent).toContain("noApplicationsYet");
});

it("offers no Retry when it cannot help (H13)", async () => {
  get.mockRejectedValueOnce(new ApiError(404, "not_found", "Not found"));
  await act(async () => root.render(<ApplicationTab userId={6} />));
  expect(container.textContent).toContain("couldNotLoadApplicationsTitle");
  expect(retry()).toBeUndefined();
});
