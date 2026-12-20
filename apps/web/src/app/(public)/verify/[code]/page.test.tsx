import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import VerifyCertificatePage from "./page";

vi.mock("next/navigation", () => ({ useParams: () => ({ code: "abc" }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/public-top-bar", () => ({ PublicTopBar: () => null }));
vi.mock("@/components/layout/public-footer", () => ({ PublicFooter: () => null }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.mocked(api.get).mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const buttons = () => [...container.querySelectorAll("button, a")].map((el) => el.textContent);

it("reads a malformed code as unknown, under a title, without Retry (#1083)", async () => {
  vi.mocked(api.get).mockRejectedValue(new ApiError(400, "VALIDATION", "too short"));
  await act(async () => root.render(<VerifyCertificatePage />));
  expect(container.querySelector("h1")?.textContent).toBe("certificateVerifyTitle");
  expect(container.textContent).toContain("certificateNotFound");
  expect(buttons()).toEqual(["certificateTryAnother"]);
});

it("offers Retry only when the lookup failed for a transient reason", async () => {
  vi.mocked(api.get).mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "down"));
  await act(async () => root.render(<VerifyCertificatePage />));
  expect(container.textContent).toContain("couldNotLoadCertificates");
  expect(buttons()).toEqual(["retry"]);
  vi.mocked(api.get).mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "missing"));
  await act(async () => (container.querySelector("button") as HTMLButtonElement).click());
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain("certificateNotFound");
});
