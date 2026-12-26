import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import { StatsVisibility } from "./stats-visibility";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;
const scope = "application:1";
const ACCESS = "PUT /api/statistics/access";
const row = (panel_key: string, state: string) => ({
  scope_key: scope,
  panel_key,
  role_id: 4,
  state,
});
const rows = [row("overview", "allow"), row("shirt-sizes", "deny")];

beforeEach(async () => {
  net.reply("GET /api/statistics/access", {
    // The row of another form must never show here.
    access: [...rows, { ...row("overview", "deny"), scope_key: "application:2" }],
    roles: [
      { id: 4, name: "Mentor", position: 3, general_state: "inherit" },
      { id: 5, name: "Organiser", position: 1, general_state: "allow" },
    ],
    scopes: [{ key: scope, panelKeys: ["overview", "shirt-sizes"] }],
  });
  await screen.open(<StatsVisibility scopeKey={scope} open onOpenChange={() => {}} />);
  await screen.shows("Mentor");
});

const choose = async (state: "Allow" | "Inherit" | "Deny") =>
  screen.click("radio", text(`capabilityState${state}`));
const chosen = async (state: "Allow" | "Inherit" | "Deny") =>
  ((await screen.find("radio", text(`capabilityState${state}`))) as HTMLInputElement).checked;

describe("who sees each statistic (H27)", () => {
  it("keeps the trailing slot on rows without Remove so statuses end at one edge", () => {
    const slots = [...document.querySelectorAll('[data-slot="collapsible-row"] > div')];
    expect(slots).toHaveLength(2);
    expect(slots[1].className).toBe(slots[0].className);
    expect(slots[0].querySelector("button")).not.toBeNull();
    expect(slots[1].querySelector("button")).toBeNull();
  });

  it("saves the state chosen for that role and statistic", async () => {
    await screen.click("button", /^Mentor/);
    // The last statistic listed.
    expect(await chosen("Deny")).toBe(true);
    await choose("Inherit");
    await screen.until(async () => expect(await chosen("Inherit")).toBe(true));
    expect(net.writes()).toEqual([[ACCESS, row("shirt-sizes", "inherit")]]);
  });

  it("keeps the saved state when the change is refused", async () => {
    net.reply(ACCESS, () => apiFailure(403, "forbidden"));
    await screen.click("button", /^Mentor/);
    await choose("Allow");
    await screen.shows(text("apiErrorForbidden"));
    expect(await chosen("Deny")).toBe(true);
  });

  it("asks for the states of the form on screen only", async () => {
    await screen.click("button", /^Mentor/);
    const overview = document.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')[0];
    expect(overview.value).toBe("allow");
  });

  it("removes a role at once and puts its states back on Undo", async () => {
    await screen.click("button", text("removeStatisticsRole", { name: "Mentor" }));
    await screen.shows(text("undo"));
    expect(net.requests("DELETE /api/statistics/access/4")[0].query).toEqual({ scope_key: scope });
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain("Mentor");

    await screen.click("button", text("undo"));
    await screen.until(() =>
      expect(net.writes().slice(1)).toEqual(rows.map((saved) => [ACCESS, saved])),
    );
    await screen.until(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Mentor"),
    );
    expect(pageText()).not.toContain(text("couldNotSaveStatisticsVisibility"));
  });
});
