import { describe, expect, it } from "vitest";
import { resolveUrlTab } from "@/lib/url-tab";
import {
  ENTERPRISE_TAB_ALIASES,
  type Enterprise,
  enterpriseTabs,
  groupEnterprises,
  moveEnterprise,
  priorityFromText,
  websiteFromLabel,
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

describe("inline enterprise fields (H43, H44)", () => {
  it("completes a website typed without its scheme", () => {
    expect(websiteFromLabel(" acme.example.com ", null)).toBe("https://acme.example.com");
    expect(websiteFromLabel("acme.example.com/jobs", "http://acme.example.com")).toBe(
      "http://acme.example.com/jobs",
    );
    expect(websiteFromLabel("http://acme.example.com", null)).toBe("http://acme.example.com");
    expect(websiteFromLabel("  ", "https://acme.example.com")).toBeNull();
    expect(websiteFromLabel("not a website", null)).toBeUndefined();
  });

  it("accepts only positive whole priorities", () => {
    expect(priorityFromText(" 3 ")).toBe(3);
    expect(priorityFromText("")).toBeNull();
    for (const invalid of ["0", "-1", "1.5", "first"])
      expect(priorityFromText(invalid)).toBeUndefined();
  });
});

describe("moveEnterprise (H45)", () => {
  const list = [
    { id: 1, priority: 1, position: 1 },
    { id: 2, priority: 1, position: 2 },
    { id: 3, priority: 1, position: 3 },
    { id: 4, priority: 2, position: 1 },
    { id: 5, priority: null, position: null },
  ] as Enterprise[];

  it("reorders inside a tier and returns the whole tier", () => {
    expect(moveEnterprise(list, 1, "3")).toEqual({ ids: [2, 3, 1], priority: 1 });
    expect(moveEnterprise(list, 3, "1")).toEqual({ ids: [3, 1, 2], priority: 1 });
  });

  it("moves into another tier, at a row or at its end", () => {
    expect(moveEnterprise(list, 5, "2")).toEqual({ ids: [1, 5, 2, 3], priority: 1 });
    expect(moveEnterprise(list, 1, "group:2")).toEqual({ ids: [4, 1], priority: 2 });
    expect(moveEnterprise(list, 1, "group:3")).toEqual({ ids: [1], priority: 3 });
  });

  it("ignores a drop on the enterprises without priority", () => {
    expect(moveEnterprise(list, 1, "5")).toBeNull();
    expect(moveEnterprise(list, 1, "group:none")).toBeNull();
  });
});
