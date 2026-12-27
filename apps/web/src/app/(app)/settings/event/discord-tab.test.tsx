import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { DiscordTab } from "./discord-tab";
import { sectionHarness } from "./notifications-test-harness";

// #1420, R011

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), put: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => import("./notifications-test-harness"));

const SERVER = { id: "100000000000000001", name: "Example Hackathon" };
const bot = { name: "example-bot", inviteUrl: "https://discord.com/invite-bot", servers: [SERVER] };
const get = vi.mocked(api.get);
const put = vi.mocked(api.put);
const section = sectionHarness((onDirtyChange) => <DiscordTab onDirtyChange={onDirtyChange} />);
const { render, button } = section;
const text = () => section.container.textContent;

async function choose(name: string) {
  const user = userEvent.setup();
  await act(async () => user.click(section.container.querySelector("#discord-server") as Element));
  const option = [...document.querySelectorAll("[role=option]")].find(
    (o) => o.textContent === name,
  );
  await act(async () => user.click(option as Element));
  return user;
}

beforeEach(() => {
  section.mount();
  Object.assign(Element.prototype, {
    hasPointerCapture: () => false,
    scrollIntoView: () => undefined,
  });
  get.mockResolvedValue({ serverId: null, bot });
  put.mockImplementation(async (_path, body) => ({ ...(body as object), bot }));
});

afterEach(() => {
  section.unmount();
  vi.clearAllMocks();
});

describe("DiscordTab", () => {
  it("chooses the server and saves it with the page's own bar", async () => {
    await render();
    expect(section.container.querySelector("[data-contextual-save-bar]")).toBeNull();
    const user = await choose(SERVER.name);
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(true);
    await act(async () => user.click(button("saveChanges")));
    expect(put).toHaveBeenCalledWith("/api/campaigns/discord", { serverId: SERVER.id });
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("looks for the new server when the person comes back from inviting the bot", async () => {
    get.mockResolvedValueOnce({ serverId: null, bot: { ...bot, servers: [] } });
    await render();
    const invite = section.container.querySelector<HTMLAnchorElement>("a[target=_blank]");
    expect(invite?.href).toBe(bot.inviteUrl);
    await act(async () => window.dispatchEvent(new Event("focus")));
    await choose(SERVER.name);
    expect(text()).toContain(SERVER.name);
  });

  it("says when the bot left the chosen server", async () => {
    get.mockResolvedValue({ serverId: "100000000000000099", bot });
    await render();
    expect(text()).toContain("discordServerGone");
  });

  it("only says what is missing when there is no bot", async () => {
    get.mockResolvedValue({ serverId: null, bot: null });
    await render();
    expect(text()).toContain("discordNoBot");
    expect(section.container.querySelector("#discord-server")).toBeNull();
  });

  it("keeps the choice and says why when it cannot be saved", async () => {
    await render();
    const user = await choose(SERVER.name);
    put.mockRejectedValueOnce(new Error("offline"));
    await act(async () => user.click(button("saveChanges")));
    expect(text()).toContain("couldNotSaveDiscordSettings");
    expect(text()).toContain(SERVER.name);
  });
});
