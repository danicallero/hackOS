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
const OFF = { bot, sponsors: null, sponsorOptions: null };
const sponsorOptions = {
  channels: [{ id: "31", name: "#welcome" }],
  roles: [{ id: "41", name: "Sponsor" }],
  inviteUrl: null,
};
const get = vi.mocked(api.get);
const put = vi.mocked(api.put);
const section = sectionHarness((onDirtyChange) => <DiscordTab onDirtyChange={onDirtyChange} />);
const { render, button } = section;
const text = () => section.container.textContent;

async function choose(name: string, field = "#discord-server") {
  const user = userEvent.setup();
  await act(async () => user.click(section.container.querySelector(field) as Element));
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
  get.mockResolvedValue({ serverId: null, ...OFF });
  put.mockImplementation(async (_path, body) => ({ ...OFF, ...(body as object) }));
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
    expect(put).toHaveBeenCalledWith("/api/campaigns/discord", {
      serverId: SERVER.id,
      sponsors: null,
    });
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("looks for the new server when the person comes back from inviting the bot", async () => {
    get.mockResolvedValueOnce({ ...OFF, serverId: null, bot: { ...bot, servers: [] } });
    await render();
    const invite = section.container.querySelector<HTMLAnchorElement>("a[target=_blank]");
    expect(invite?.href).toBe(bot.inviteUrl);
    await act(async () => window.dispatchEvent(new Event("focus")));
    await choose(SERVER.name);
    expect(text()).toContain(SERVER.name);
  });

  it("says when the bot left the chosen server", async () => {
    get.mockResolvedValue({ ...OFF, serverId: "100000000000000099" });
    await render();
    expect(text()).toContain("discordServerGone");
  });

  it("only says what is missing when there is no bot", async () => {
    get.mockResolvedValue({ ...OFF, serverId: null, bot: null });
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

  describe("the role of the sponsors (H43)", () => {
    const toggle = () => section.container.querySelector("#discord-sponsors") as HTMLButtonElement;
    const load = (changes: object = {}) =>
      get.mockResolvedValue({ ...OFF, serverId: SERVER.id, sponsorOptions, ...changes });

    it("is turned on with its channel and its role, and not without them", async () => {
      load();
      await render();
      const user = userEvent.setup();
      await act(async () => user.click(toggle()));
      await act(async () => user.click(button("saveChanges")));
      expect(put).not.toHaveBeenCalled();
      expect(text()).toContain("fieldRequired");
      await choose("#welcome", "#discord-sponsor-channel");
      await choose("Sponsor", "#discord-sponsor-role");
      await act(async () => user.click(button("saveChanges")));
      expect(put).toHaveBeenCalledWith("/api/campaigns/discord", {
        serverId: SERVER.id,
        sponsors: { channelId: "31", roleId: "41" },
      });
    });

    it("asks for the permission first when the bot does not have it", async () => {
      load({ sponsorOptions: { ...sponsorOptions, inviteUrl: "https://discord.com/more" } });
      await render();
      expect(toggle().disabled).toBe(true);
      expect(section.container.querySelector("a[href='https://discord.com/more']")).not.toBeNull();
    });

    it("says why there is no role to choose", async () => {
      load({ sponsorOptions: { ...sponsorOptions, roles: [] } });
      await render();
      expect(toggle().disabled).toBe(true);
      expect(text()).toContain("discordNoRoles");
    });

    it("says when the saved role is no longer there", async () => {
      load({ sponsors: { channelId: "31", roleId: "99" } });
      await render();
      expect(text()).toContain("discordSponsorGone");
    });

    it("goes away with the server", async () => {
      load({ sponsors: { channelId: "31", roleId: "41" } });
      await render();
      const user = await choose("discordServerNone");
      expect(toggle()).toBeNull();
      await act(async () => user.click(button("saveChanges")));
      expect(put).toHaveBeenCalledWith("/api/campaigns/discord", {
        serverId: null,
        sponsors: null,
      });
    });
  });
});
