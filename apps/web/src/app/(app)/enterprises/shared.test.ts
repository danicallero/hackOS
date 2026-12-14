import { describe, expect, it } from "vitest";
import { resolveUrlTab } from "@/lib/url-tab";
import {
  ENTERPRISE_TAB_ALIASES,
  type Enterprise,
  enterpriseTabs,
  groupEnterprises,
} from "./shared";

describe("enterpriseTabs (#928, #929, #935)", () => {
  it("shows every tab to managers", () => {
    expect(enterpriseTabs({ canManage: true, isSponsorRep: false })).toEqual([
      "summary",
      "profile",
      "members",
      "stand",
    ]);
  });

  it("keeps the staff-only company tags from the enterprise's rep", () => {
    expect(enterpriseTabs({ canManage: false, isSponsorRep: true })).toEqual([
      "summary",
      "profile",
      "members",
    ]);
  });

  it("hides sponsor planning tabs when the account has no sponsor access", () => {
    expect(enterpriseTabs({ canManage: false, isSponsorRep: false })).toEqual(["profile"]);
  });

  it("maps removed tab links to profile", () => {
    const options = {
      values: enterpriseTabs({ canManage: true, isSponsorRep: false }),
      defaultValue: "profile" as const,
      aliases: ENTERPRISE_TAB_ALIASES,
    };
    expect(resolveUrlTab("overview", options)).toBe("profile");
    expect(resolveUrlTab("invitations", options)).toBe("profile");
    expect(resolveUrlTab("members", options)).toBe("members");
    expect(resolveUrlTab("challenges", options)).toBe("summary");
    expect(resolveUrlTab("judges", options)).toBe("members");
    expect(
      resolveUrlTab("stand", {
        ...options,
        values: enterpriseTabs({ canManage: false, isSponsorRep: true }),
      }),
    ).toBe("profile");
  });
});

describe("groupEnterprises (H45)", () => {
  const e = (
    id: number,
    name: string,
    kind: Enterprise["kind"],
    priority: number | null,
    position: number | null = null,
  ) => ({ id, name, kind, priority, position }) as Enterprise;

  it("groups by priority only and honors manual position", () => {
    const groups = groupEnterprises([
      e(1, "Zed", "sponsor", 2),
      e(2, "Entity", "collaborator", 1),
      e(3, "Alpha", "sponsor", 2, 2),
      e(4, "Beta", "collaborator", 2, 1),
      e(5, "Main", "sponsor", 1),
      e(6, "Loose", "sponsor", null),
    ]);
    expect(groups.map((g) => [g.priority, g.items.map((i) => i.name)])).toEqual([
      [1, ["Entity", "Main"]],
      [2, ["Beta", "Alpha", "Zed"]],
      [null, ["Loose"]],
    ]);
  });
});
