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
const NO_ROLES = { pairs: [] };
const OFF = { bot, roles: NO_ROLES, roleOptions: null };
const roleOptions = {
  roles: [
    { id: "40", name: "Boss", color: null, problem: "above_bot" },
    { id: "41", name: "Sponsor", color: "#3498db", problem: null },
    { id: "42", name: "Team", color: null, problem: "administrator" },
  ],
  hackosRoles: [
    { id: 7, name: "Organization" },
    { id: 8, name: "Mentor" },
    { id: 9, name: "Sponsor" },
  ],
  ...{ inviteUrl: null, needsSecret: false, missingRedirect: null, answersCommands: true },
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
      roles: NO_ROLES,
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

  describe("the roles that hackOS gives (H43)", () => {
    const load = (changes: object = {}) =>
      get.mockResolvedValue({ ...OFF, serverId: SERVER.id, roleOptions, ...changes });
    const field = (id: string) => section.container.querySelector(id) as HTMLButtonElement;
    const SPONSOR = "#discord-role-9";
    const TEAM = "#discord-role-7";

    it("pairs each role of hackOS with one of Discord", async () => {
      load();
      await render();
      const user = await choose("Team", SPONSOR);
      await choose("Team", TEAM);
      expect(text()).toContain("discordRoleGivesAdministrator");
      await choose("Sponsor", "#discord-role-8");
      await choose("discordRoleNone", TEAM);
      await act(async () => user.click(button("saveChanges")));
      expect(put).toHaveBeenCalledWith("/api/campaigns/discord", {
        serverId: SERVER.id,
        roles: {
          pairs: [
            { hackosRoleId: 9, discordRoleId: "42" },
            { hackosRoleId: 8, discordRoleId: "41" },
          ],
        },
      });
    });

    it("says in the list why a role cannot be given", async () => {
      load();
      await render();
      await act(async () => userEvent.setup().click(field(SPONSOR)));
      const disabled = [...document.querySelectorAll("[role=option][aria-disabled=true]")];
      expect(disabled.map((option) => option.textContent)).toEqual([
        "Boss (discordRoleOptionAboveBot)",
      ]);
    });

    it("says why the chosen role stopped working, or that it is gone", async () => {
      load({
        roles: {
          pairs: [
            { hackosRoleId: 9, discordRoleId: "40" },
            { hackosRoleId: 7, discordRoleId: "99" },
          ],
        },
      });
      await render();
      expect(text()).toContain("discordRoleAboveBot");
      expect(text()).toContain("discordRoleGone");
    });

    it("says everything that is missing before it can be turned on", async () => {
      const missing = { inviteUrl: "https://discord.com/more", needsSecret: true };
      load({ roleOptions: { ...roleOptions, ...missing, missingRedirect: "https://hackos/x" } });
      await render();
      expect(field(SPONSOR).disabled).toBe(true);
      expect(section.container.querySelector("a[href='https://discord.com/more']")).not.toBeNull();
      expect(text()).toContain("discordNeedsSecret");
      expect(text()).toContain("https://hackos/x");
    });

    it("says that the commands do not work while Discord cannot call hackOS", async () => {
      load();
      await render();
      expect(text()).not.toContain("discordCannotCall");
      load({ roleOptions: { ...roleOptions, answersCommands: false } });
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(text()).toContain("discordCannotCall");
    });

    it("goes away with the server", async () => {
      load({ roles: { pairs: [{ hackosRoleId: 9, discordRoleId: "41" }] } });
      await render();
      const user = await choose("discordServerNone");
      expect(field(SPONSOR)).toBeNull();
      await act(async () => user.click(button("saveChanges")));
      expect(put).toHaveBeenCalledWith("/api/campaigns/discord", {
        serverId: null,
        roles: NO_ROLES,
      });
    });
  });
});
