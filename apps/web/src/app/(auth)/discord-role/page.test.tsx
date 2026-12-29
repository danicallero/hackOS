import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import DiscordRolePage from "./page";

// H43, #2155

const session = vi.hoisted(() => ({ me: null as object | null, status: "authenticated" }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { useLocale: () => ({ t }) };
});
vi.mock("@/lib/session", () => ({ useSessionContext: () => session }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const API = "/api/me/discord";
const SERVER = "https://discord.com/channels/1/2";
const NOBODY = {
  ...{ isAvailable: true, canLink: true, username: null, profileUrl: null },
  ...{ asked: null, serverUrl: SERVER, roles: [] },
};
const linked = (status: string) => ({
  ...{ isAvailable: true, username: "al", asked: null, serverUrl: SERVER },
  roles: [{ id: "41", name: "Mentors", color: "#3498db", status }],
});

describe("the role in Discord", () => {
  let container: HTMLDivElement;
  let root: Root;

  const open = async (query = "") => {
    window.history.replaceState(null, "", `/discord-role${query}`);
    await act(async () => root.render(<DiscordRolePage />));
  };
  const text = () => container.textContent;

  beforeEach(() => {
    Object.assign(session, { me: { id: 1 }, status: "authenticated" });
    get.mockResolvedValue(NOBODY);
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.resetAllMocks();
  });

  it("goes back to the queue for who came for it, also after the bot has answered (H38)", async () => {
    const nothing = { ...linked("given"), roles: [] };
    get.mockResolvedValue({ ...nothing, serverUrl: "https://discord.com/channels/1" });
    post.mockResolvedValue({ ...nothing, serverUrl: "https://discord.com/channels/1" });
    post.mockResolvedValueOnce({ ...nothing, asked: "queue" });
    await open("?code=abc&state=xyz");
    expect(text()).toContain("discordLinkedDone");
    expect(text()).toContain("discordQueueReady");
    expect(text()).not.toContain("discordRoleNothing");
    expect(container.querySelector(`a[href="${SERVER}"]`)).not.toBeNull();
  });

  it("asks to sign in first and comes back here", async () => {
    Object.assign(session, { me: null, status: "unauthenticated" });
    await open();
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs.join()).toMatch(/^\/login\?.*discord-role,\/signup\?.*discord-role$/);
    expect(get).not.toHaveBeenCalled();
  });

  it("starts at Discord", async () => {
    await open();
    post.mockRejectedValueOnce(
      new ApiError(503, "x", "x", { code: "social_provider_unavailable" }),
    );
    await act(async () => container.querySelector("button")?.click());
    expect(post).toHaveBeenCalledWith(`${API}/connect`, { returnTo: undefined });
    expect(text()).toContain("apiError_social_provider_unavailable");
  });

  it("links with what Discord sent back, once, and takes it out of the address", async () => {
    get.mockResolvedValue(linked("given"));
    post.mockResolvedValue(linked("given"));
    await open("?code=c&state=s");
    expect(post).toHaveBeenCalledWith(API, { code: "c", state: "s" });
    expect(window.location.search).toBe("");
    expect(document.querySelector(".celebration")?.textContent).toContain("Mentors");
    expect(text()).toContain("@al");
    expect(text()).toContain("Mentors");
    expect(text()).toContain("discordRoleDone");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(SERVER);
  });

  it.each([
    ["linked", "code=c", () => post.mockResolvedValue(linked("given"))],
    ["failed", "code=c", () => post.mockRejectedValue(new Error("down"))],
    ["cancelled", "error=access_denied", () => undefined],
  ])("goes back to the profile that started it: %s (#935)", async (result, query, prepare) => {
    prepare();
    const state = `${btoa(JSON.stringify({ returnTo: "public-profile" }))}.mac`;
    await open(`?${query}&state=${state}`);
    expect(post.mock.calls).toEqual(result === "cancelled" ? [] : [[API, { code: "c", state }]]);
    expect(router.replace.mock.calls).toEqual([[`/settings/profile?tab=public&discord=${result}`]]);
    expect(get).not.toHaveBeenCalled();
  });

  it.each(["given", "pending", "outside"])("checks again on every visit: %s", async (status) => {
    get.mockResolvedValue(linked("pending"));
    post.mockResolvedValue(linked(status));
    await open();
    expect(post.mock.calls).toEqual([[`${API}/check`]]);
    expect(text()?.includes(`discordRoleStatus_${status}`)).toBe(status !== "given");
    expect(text()?.includes("discordRoleDone")).toBe(status === "given");
    expect(document.querySelector(".celebration")).toBeNull();
  });

  it("says that nothing corresponds", async () => {
    const none = { ...linked("given"), roles: [] };
    get.mockResolvedValue(none);
    post.mockResolvedValue(none);
    await open();
    expect(text()).toContain("discordRoleNothing");
  });

  it("says why it could not be linked, or that they cancelled, and lets them try again", async () => {
    post.mockRejectedValueOnce(new ApiError(400, "x", "x", { code: "discord_link_failed" }));
    await open("?code=c&state=s");
    expect(text()).toContain("apiError_discord_link_failed");
    expect(text()).toContain("discordRoleConnect");
    await act(async () => root.unmount());
    root = createRoot(container);
    await open("?error=access_denied&state=s");
    expect(text()).toContain("discordRoleCancelled");
    expect(window.location.search).toBe("");
  });

  it.each([
    [503, 1],
    [403, 0],
  ])("says why it could not be read, and offers to retry only what can change: %s", async (status, buttons) => {
    get.mockRejectedValue(new ApiError(status, "x", "x"));
    await open();
    expect(text()).toContain("discordRoleTitleapiError");
    expect(container.querySelectorAll("button")).toHaveLength(buttons);
  });

  it("offers nothing while the event gives no roles", async () => {
    get.mockResolvedValue({ ...NOBODY, isAvailable: false });
    await open();
    expect(text()).toContain("discordRolesClosed");
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/");
  });
});
