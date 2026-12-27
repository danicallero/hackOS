import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { RsvpAudienceRows } from "./rsvp-audience-select";

vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

async function render() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<RsvpAudienceRows id="roles" value={[]} onChange={vi.fn()} />));
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}
let cleanup = () => {};

const retryButton = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].find((button) => button.textContent === "retry");

describe("role picker that cannot load its roles (H59)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("says why without a retry when trying again cannot help", async () => {
    vi.spyOn(api, "get").mockRejectedValue(new ApiError(403, "FORBIDDEN", "no"));
    const container = await render();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(retryButton(container)).toBeUndefined();
  });

  it("offers a retry after a server failure and then lists the roles", async () => {
    const get = vi.spyOn(api, "get").mockRejectedValue(new ApiError(503, "UNAVAILABLE", "down"));
    const container = await render();
    get.mockResolvedValue([{ id: 5, name: "Mentor" }]);
    await act(async () => retryButton(container)?.click());
    expect(container.textContent).toContain("Mentor");
  });
});
