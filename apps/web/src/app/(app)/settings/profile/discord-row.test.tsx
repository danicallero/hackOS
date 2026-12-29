import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { DiscordRow } from "./discord-row";

// H43, #2155

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.mocked(api.get);
const remove = vi.mocked(api.delete);
const NOBODY = { isAvailable: true, canLink: true, username: null, profileUrl: null, roles: [] };

describe("Discord in the profile", () => {
  let container: HTMLUListElement;
  let root: Root;
  const render = async (status: object) => {
    get.mockResolvedValue(status);
    await act(async () => root.render(<DiscordRow />));
  };
  const unlink = () => act(async () => container.querySelector("button")?.click());

  beforeEach(() => {
    resetServerStateForTests();
    container = document.body.appendChild(document.createElement("ul"));
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  it("leads to the page that links it", async () => {
    await render(NOBODY);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/discord-role");
  });

  it("goes straight to Discord and back while the event gives no roles (#935)", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("offline"));
    await render({ ...NOBODY, isAvailable: false });
    expect(container.querySelector("a")).toBeNull();
    await act(async () => container.querySelector("button")?.click());
    expect(api.post).toHaveBeenCalledWith("/api/me/discord/connect", { returnTo: "account" });
    expect(toast.error).toHaveBeenCalledWith("couldNotLinkDiscord", expect.anything());
  });

  it("unlinks it, also when the event gives no roles any more", async () => {
    remove.mockResolvedValue({ ...NOBODY, isAvailable: false, canLink: false });
    await render({ ...NOBODY, isAvailable: false, username: "al" });
    expect(container.textContent).toContain("discordLinkedAs");
    await unlink();
    expect(remove).toHaveBeenCalledWith("/api/me/discord");
    expect(container.textContent).toBe("");
  });

  it("stays linked and says so when it fails", async () => {
    remove.mockRejectedValue(new Error("offline"));
    await render({ ...NOBODY, username: "al" });
    await unlink();
    expect(toast.error).toHaveBeenCalledWith("couldNotUnlinkDiscord", expect.anything());
    expect(container.textContent).toContain("discordLinkedAs");
  });

  it("is not there when there is nothing to do", async () => {
    await render({ ...NOBODY, isAvailable: false, canLink: false });
    expect(container.textContent).toBe("");
  });
});
