import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useMe } from "@/lib/session";
import type { RoleGrantRule } from "@/lib/types";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import { GrantRulesOverview } from "./grant-rules-overview";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const route = "GET /api/role-grant-rules";

// H8

const rules: RoleGrantRule[] = [
  {
    id: 1,
    roleId: 42,
    roleName: "Organizer",
    triggerEvent: null,
    sourceRoleId: 7,
    sourceRoleName: "Event Director",
    action: "grant",
    enabled: true,
    enterpriseId: null,
    enterpriseName: "José Labs",
  },
  {
    id: 2,
    roleId: 9,
    roleName: "Sponsor",
    triggerEvent: "sponsor.enterprise_linked",
    sourceRoleId: null,
    sourceRoleName: null,
    action: "grant",
    enabled: true,
    enterpriseId: null,
    enterpriseName: null,
  },
];

function OverviewToggle() {
  const me = useMe();
  const [visible, setVisible] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setVisible(!visible)}>
        Toggle overview
      </button>
      {me && visible && <GrantRulesOverview />}
    </>
  );
}

describe("GrantRulesOverview", () => {
  async function openRules() {
    screen.net.reply(route, rules);
    await screen.open(<GrantRulesOverview />);
    await screen.shows("José Labs");
  }

  it("reuses the settled HTTP read when the overview is reopened (#1503)", async () => {
    screen.net.reply(route, rules);
    await screen.open(<OverviewToggle />);
    await screen.shows("José Labs");
    expect(screen.net.requests(route)).toHaveLength(1);
    await screen.click("button", "Toggle overview");
    expect(pageText()).not.toContain("José Labs");
    await screen.click("button", "Toggle overview");
    await screen.shows("José Labs");
    expect(screen.net.requests(route)).toHaveLength(1);
  });

  it("shows a failed read and retries the same request", async () => {
    screen.net.reply(route, () => apiFailure(500, "rejected"));
    await screen.open(<GrantRulesOverview />);
    await screen.shows(text("couldNotLoadGrantRules"));

    screen.net.reply(route, rules);
    await screen.click("button", text("retry"));
    await screen.shows("José Labs");
    expect(screen.net.requests(route)).toHaveLength(2);
  });

  it("names the grant-rule search and matches without case or accent sensitivity", async () => {
    await openRules();
    const label = text("allGrantRulesSearchPlaceholder");
    const search = await screen.find("searchbox", label);
    await act(async () => screen.user.type(search, "JOSE"));
    expect(pageText()).toContain("José Labs");
    expect(pageText()).not.toContain(text("triggerEventSponsorEnterpriseLinked"));
  });

  it("labels the triggers and links each rule to its role's Rules view", async () => {
    await openRules();
    const source = text("triggerSourceRoleAssigned", { roleName: "Event Director" });
    const domain = text("triggerEventSponsorEnterpriseLinked");
    expect((await screen.find("link", new RegExp(source))).getAttribute("href")).toBe(
      "/permissions/42?tab=grantRules",
    );
    expect((await screen.find("link", new RegExp(domain))).getAttribute("href")).toBe(
      "/permissions/9?tab=grantRules",
    );
  });
});
