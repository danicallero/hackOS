import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { LANGS, translateMessage } from "./i18n";
import {
  isNavItemVisible,
  isOwnCompanyMoved,
  type NavVisibilityContext,
  ownCompanyPortalNavItem,
  PERSONAL_NAV,
  personalProjectsNavItem,
  projectsNavItem,
  readCollapsedGroups,
  visibleNavGroups,
  visibleSubDestinations,
  WORKSPACES,
  withOwnCompany,
  writeCollapsedGroups,
} from "./nav";

/** Mirrors the server-side `*` admin wildcard (apps/api/src/lib/capabilities.ts). */
function contextFor(
  capabilities: Capability[],
  associations: {
    isEnterpriseJudge?: boolean;
    isSponsorRep?: boolean;
    isPureApplicant?: boolean;
    hasProject?: boolean;
    hasQueueItems?: boolean;
    hasGallery?: boolean;
  } = {},
): NavVisibilityContext {
  const caps = new Set<string>(capabilities);
  const can = (capability: Capability) => caps.has(CAPABILITIES.ADMIN_ALL) || caps.has(capability);
  return {
    can,
    canAny: (...cs: Capability[]) => cs.some(can),
    isEnterpriseJudge: associations.isEnterpriseJudge ?? false,
    isSponsorRep: associations.isSponsorRep ?? false,
    isPureApplicant: associations.isPureApplicant ?? false,
    hasProject: associations.hasProject ?? true,
    hasQueueItems: associations.hasQueueItems ?? true,
    hasGallery: associations.hasGallery ?? true,
  };
}

function visibleWorkspaceIds(ctx: NavVisibilityContext): string[] {
  return WORKSPACES.filter((w) => w.items.some((item) => isNavItemVisible(item, ctx))).map(
    (w) => w.id,
  );
}

function visibleHrefs(ctx: NavVisibilityContext): string[] {
  return WORKSPACES.flatMap((w) => w.items)
    .filter((item) => isNavItemVisible(item, ctx))
    .map((item) => item.href);
}

function visibleDestinationLabels(ctx: NavVisibilityContext, language: (typeof LANGS)[number]) {
  return [...PERSONAL_NAV, ...WORKSPACES.flatMap((workspace) => workspace.items)]
    .filter((item) => isNavItemVisible(item, ctx))
    .map((item) => translateMessage(language, item.title));
}

describe("stable personal area (audit §3.1)", () => {
  it("is visible to every authenticated account regardless of capability", () => {
    const ctx = contextFor([]);
    for (const item of PERSONAL_NAV.filter((item) => item.href !== "/help-desk")) {
      expect(isNavItemVisible(item, ctx)).toBe(true);
    }
  });
});

describe("dynamic statistics visibility", () => {
  it("shows Stats to a reader with a published panel and no global capability", () => {
    const ctx = contextFor([], {});
    expect(
      isNavItemVisible(
        WORKSPACES.flatMap((w) => w.items).find((item) => item.href === "/logistics/stats")!,
        { ...ctx, hasStatisticsPanels: true },
      ),
    ).toBe(true);
  });

  it("keeps Stats hidden when no panel is published", () => {
    const ctx = contextFor([], {});
    expect(
      isNavItemVisible(
        WORKSPACES.flatMap((w) => w.items).find((item) => item.href === "/logistics/stats")!,
        { ...ctx, hasStatisticsPanels: false },
      ),
    ).toBe(false);
  });
});

describe("accounts without current role-derived event access", () => {
  const ctx = contextFor([], { isPureApplicant: true });

  it("hides the diary and keeps inbox inside Home", () => {
    const hidden = ["/people", "/inbox"];
    const visible = PERSONAL_NAV.filter((item) => isNavItemVisible(item, ctx)).map(
      (item) => item.href,
    );
    for (const href of hidden) expect(visible).not.toContain(href);
  });

  it("keeps Home, applications, Projects and profile", () => {
    const visible = PERSONAL_NAV.filter((item) => isNavItemVisible(item, ctx)).map(
      (item) => item.href,
    );
    expect(visible).toEqual(["/event", "/my-project", "/my-applications", "/settings/profile"]);
  });

  it("hides Projects until the gallery is scheduled to open to them (H18)", () => {
    const hrefs = (associations: Parameters<typeof contextFor>[1]) =>
      PERSONAL_NAV.filter((item) => isNavItemVisible(item, contextFor([], associations))).map(
        (item) => item.href,
      );
    expect(hrefs({ isPureApplicant: true, hasGallery: false })).not.toContain("/my-project");
    expect(hrefs({ isPureApplicant: false, hasGallery: false })).toContain("/my-project");
  });

  it("a room judge or sponsor rep still keeps operational workspaces, but not event-only personal nav", () => {
    const judge = contextFor([], { isEnterpriseJudge: true, isPureApplicant: true });
    const sponsor = contextFor([], { isSponsorRep: true, isPureApplicant: true });
    const visible = (ctx: NavVisibilityContext) =>
      PERSONAL_NAV.filter((item) => isNavItemVisible(item, ctx)).map((item) => item.href);
    expect(visible(judge)).toEqual([
      "/event",
      "/my-project",
      "/my-applications",
      "/settings/profile",
    ]);
    expect(visible(sponsor)).toEqual([
      "/event",
      "/my-project",
      "/my-applications",
      "/settings/profile",
    ]);
    expect(visibleWorkspaceIds(judge)).toContain("judging");
    expect(visibleWorkspaceIds(sponsor)).toContain("companies");
  });
});

describe("event diary (#934, #935)", () => {
  const hrefs = (ctx: NavVisibilityContext) =>
    PERSONAL_NAV.filter((item) => isNavItemVisible(item, ctx)).map((item) => item.href);

  it("shows the diary to every attendee, with no capability", () => {
    expect(hrefs(contextFor([]))).toContain("/people");
  });

  it("hides the diary without current event access", () => {
    const ctx = contextFor([], { isPureApplicant: true });
    expect(hrefs(ctx)).not.toContain("/people");
  });
});

describe("personal projects (issue #424, #852)", () => {
  it("keeps My projects visible before either a project or queue exists", () => {
    const participant = contextFor([], { hasProject: false, hasQueueItems: false });
    const visible = PERSONAL_NAV.filter((item) => isNavItemVisible(item, participant)).map(
      (item) => item.href,
    );
    // #852: planning happens before a project exists.
    expect(visible).toContain("/my-project");
    expect(visible).not.toContain("/my-queue");
  });

  it("leaves a sponsor representative their company's places, not an attendee's (#424, H55)", () => {
    const visibleFor = (hasProject: boolean) =>
      PERSONAL_NAV.filter((item) =>
        isNavItemVisible(
          item,
          contextFor([], { isSponsorRep: true, hasProject, hasQueueItems: false }),
        ),
      ).map((item) => item.href);
    expect(visibleFor(false)).not.toContain("/my-project");
    expect(visibleFor(true)).toContain("/my-project");
    expect(visibleFor(false)).toContain("/my-applications");
  });

  it("keeps My applications for everyone else, with or without one (H12)", () => {
    const visible = PERSONAL_NAV.filter((item) => isNavItemVisible(item, contextFor([]))).map(
      (item) => item.href,
    );
    expect(visible).toContain("/my-applications");
  });

  it("keeps My projects visible whether the caller has a project or queue data", () => {
    const onlyProject = contextFor([], { hasProject: true, hasQueueItems: false });
    const onlyQueue = contextFor([], { hasProject: false, hasQueueItems: true });
    expect(
      PERSONAL_NAV.filter((item) => isNavItemVisible(item, onlyProject)).map((i) => i.href),
    ).toEqual(expect.arrayContaining(["/my-project"]));
    expect(
      PERSONAL_NAV.filter((item) => isNavItemVisible(item, onlyQueue)).map((i) => i.href),
    ).toEqual(expect.arrayContaining(["/my-project"]));
  });
});

describe("participant + judge (H8/H55)", () => {
  const ctx = contextFor([], { isEnterpriseJudge: true });

  it("keeps the personal queue and gains Live judging without any capability grant", () => {
    expect(visibleWorkspaceIds(ctx)).toEqual(expect.arrayContaining(["people", "judging"]));
  });

  it("does not unlock queue operations, which requires an actual capability, not the judge association alone", () => {
    expect(visibleHrefs(ctx)).not.toContain("/queue");
  });

  it("does not unlock unrelated workspaces (companies, control, configuration)", () => {
    for (const id of ["companies", "control", "eventSetup"]) {
      expect(visibleWorkspaceIds(ctx)).not.toContain(id);
    }
  });
});

describe("nav offers only what the page admits (H8)", () => {
  it("does not offer project management to a judge:panel holder without a room", () => {
    expect(visibleHrefs(contextFor([CAPABILITIES.JUDGE_PANEL]))).not.toContain("/projects");
    expect(
      visibleHrefs(contextFor([CAPABILITIES.JUDGE_PANEL], { isEnterpriseJudge: true })),
    ).toContain("/projects");
  });

  it("offers project management to project editors, as the page does", () => {
    expect(visibleHrefs(contextFor([CAPABILITIES.PROJECTS_EDIT]))).toContain("/projects");
  });

  it("does not offer event settings for project editing, whose settings live with projects", () => {
    expect(visibleHrefs(contextFor([CAPABILITIES.PROJECTS_EDIT]))).not.toContain("/settings/event");
  });
});

describe("sponsor representative + judge (H8/H55)", () => {
  const ctx = contextFor([], { isEnterpriseJudge: true, isSponsorRep: true });

  it("sees the union of the sponsor and judging workspaces, not just one", () => {
    const ids = visibleWorkspaceIds(ctx);
    expect(ids).toEqual(expect.arrayContaining(["companies", "judging", "people"]));
  });

  it("does not gain rooms via the sponsor association alone (queue:admin only)", () => {
    expect(visibleHrefs(ctx)).not.toContain("/queue/rooms");
  });

  it("gains judging via the room-judge association even without judge:panel", () => {
    expect(visibleHrefs(ctx)).toContain("/judging");
  });
});

describe("sponsor queue management (H46/H55)", () => {
  it("shows queue operations to a sponsor representative without staff capabilities", () => {
    expect(visibleHrefs(contextFor([], { isSponsorRep: true }))).toContain("/queue");
  });

  it("shows queue operations to an org-wide sponsor manager", () => {
    expect(visibleHrefs(contextFor([CAPABILITIES.SPONSORS_MANAGE]))).toContain("/queue");
  });
});

describe("company portal and object homes (owner decision 2, H55)", () => {
  const views = (ctx: NavVisibilityContext) =>
    visibleSubDestinations((item) => isNavItemVisible(item, ctx))
      .filter(({ parent }) => parent.href === "/sponsor-logistics")
      .map(({ item }) => item.href.split("tab=")[1]);

  it("keeps the portal for a representative, with every view of their company", () => {
    const ctx = contextFor([], { isSponsorRep: true });
    expect(visibleHrefs(ctx)).toContain("/sponsor-logistics");
    expect(visibleHrefs(ctx)).not.toContain("/enterprises");
    expect(visibleHrefs(ctx)).not.toContain("/challenges");
    expect(views(ctx)).toEqual(["company", "merch", "challenges", "rsvp", "schedule"]);
  });

  it("shows staff the portal views their capabilities allow", () => {
    const manager = contextFor([CAPABILITIES.SPONSORS_MANAGE]);
    expect(visibleHrefs(manager)).toContain("/sponsor-logistics");
    expect(visibleHrefs(manager)).not.toContain("/enterprises");
    expect(visibleHrefs(manager)).not.toContain("/challenges");
    expect(visibleHrefs(manager)).toContain("/schedule");
    expect(views(manager)).toEqual(["company", "merch", "challenges", "schedule"]);
    const queueAdmin = contextFor([CAPABILITIES.QUEUE_ADMIN]);
    expect(visibleHrefs(queueAdmin)).toContain("/sponsor-logistics");
    expect(views(queueAdmin)).toEqual(["challenges"]);
    const logistics = contextFor([CAPABILITIES.LOGISTICS_STATS]);
    expect(views(logistics)).toEqual(["rsvp"]);
  });
});

describe("object views (object-first IA, H8)", () => {
  const viewsOf = (ctx: NavVisibilityContext, parent: string) =>
    visibleSubDestinations((item) => isNavItemVisible(item, ctx))
      .filter((entry) => entry.parent.href === parent)
      .map(({ item }) => item.href);

  it("gives an accreditation volunteer People with only All", () => {
    expect(viewsOf(contextFor([CAPABILITIES.ACCREDIT_SCAN]), "/users")).toEqual(["/users"]);
  });

  it("gives a meal volunteer People › All and Programme › Attendance only", () => {
    const ctx = contextFor([CAPABILITIES.ACTIVITY_SCAN]);
    expect(viewsOf(ctx, "/users")).toEqual(["/users"]);
    expect(viewsOf(ctx, "/schedule")).toEqual(["/schedule?view=attendance"]);
  });

  it("opens every People view to an administrator", () => {
    expect(viewsOf(contextFor([CAPABILITIES.ADMIN_ALL]), "/users")).toEqual([
      "/users",
      "/users?view=presence",
      "/users?view=hours",
      "/users?view=certificates",
      "/users?view=helpers",
      "/users?view=invites",
    ]);
  });
});

describe("admin wildcard (H8)", () => {
  const ctx = contextFor([CAPABILITIES.ADMIN_ALL]);

  it("sees every workspace and every item, including the company portal", () => {
    expect(visibleWorkspaceIds(ctx)).toEqual(WORKSPACES.map((w) => w.id));
    for (const item of WORKSPACES.flatMap((w) => w.items)) {
      expect(isNavItemVisible(item, ctx)).toBe(true);
    }
  });
});

describe("capability-gated workspace, no association or wildcard", () => {
  it("does not expose Manage schedule to an unrelated capability holder", () => {
    const ctx = contextFor([CAPABILITIES.APPLICATIONS_DECIDE]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["people"]);
    expect(visibleHrefs(ctx)).toEqual(["/applications"]);
  });

  it("gives an accreditation volunteer People and nothing else (owner decision 1)", () => {
    const ctx = contextFor([CAPABILITIES.ACCREDIT_SCAN]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["people"]);
    expect(visibleHrefs(ctx)).toEqual(["/users"]);
  });

  it("gives a meal volunteer People and the Programme (owner decision 1)", () => {
    const ctx = contextFor([CAPABILITIES.ACTIVITY_SCAN]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["people", "programme"]);
    expect(visibleHrefs(ctx)).toEqual(["/users", "/schedule"]);
  });

  it("exposes Manage schedule only with schedule-management capability", () => {
    const ctx = contextFor([CAPABILITIES.SCHEDULE_MANAGE]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["companies", "programme", "control"]);
    expect(visibleHrefs(ctx)).toEqual(["/sponsor-logistics", "/schedule", "/translations"]);
  });

  it("exposes the schedule to a read-only holder", () => {
    const ctx = contextFor([CAPABILITIES.SCHEDULE_READ]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["programme"]);
    expect(visibleHrefs(ctx)).toEqual(["/schedule"]);
  });

  it("keeps announcement management in Program without adding Manage schedule", () => {
    const ctx = contextFor([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    expect(visibleWorkspaceIds(ctx)).toEqual(["programme", "control"]);
    expect(visibleHrefs(ctx)).toEqual(["/announcements", "/translations"]);
    expect(WORKSPACES.some((workspace) => workspace.id === "communications")).toBe(false);
  });

  it("exposes campaigns to their readers only (#1420)", () => {
    const reader = contextFor([CAPABILITIES.CAMPAIGNS_READ]);
    expect(visibleWorkspaceIds(reader)).toEqual(["programme"]);
    expect(visibleHrefs(reader)).toEqual(["/campaigns"]);
    expect(visibleHrefs(contextFor([CAPABILITIES.CAMPAIGNS_WRITE]))).toEqual([]);
  });

  it("holds no work workspace with no capability and no association", () => {
    const ctx = contextFor([]);
    expect(visibleWorkspaceIds(ctx)).toEqual([]);
  });
});

describe("route stability (deep links, issue #187)", () => {
  it("keeps every previously published href unchanged", () => {
    const hrefs = [...PERSONAL_NAV, ...WORKSPACES.flatMap((w) => w.items)].flatMap((i) => [
      i.href,
      ...(i.activePaths ?? []),
    ]);
    const legacyHrefs = [
      "/timetable",
      "/my-applications",
      "/my-project",
      "/inbox",
      "/settings/profile",
      "/applications",
      "/projects",
      "/queue",
      "/judging",
      // Merged pages redirect server-side (lib/redirects.ts) and are not nav items.
      // Enterprise and challenge lists are Company portal views (H73).
      "/logistics/stats",
      "/schedule",
      "/tv/control",
      "/announcements",
      "/settings/event",
      "/settings/libraries",
      "/users",
      "/permissions",
      "/audit",
    ];
    for (const legacy of legacyHrefs) {
      expect(hrefs).toContain(legacy);
    }
    const own = WORKSPACES.flatMap((workspace) => workspace.items).map((item) => item.href);
    expect(own).not.toContain("/enterprises");
    expect(own).not.toContain("/challenges");
  });

  it("marks a sidebar entry on every page of the app", () => {
    /** Pages that pass the reader on, or stand outside the sidebar's places. */
    const UNMARKED: Record<string, string> = {
      "/logistics": "sends each account to its own screen",
      "/logistics/presence": "redirects to /users",
      "/logistics/presence/[userId]": "redirects to the person's record",
      "/logistics/rsvps": "redirects to /schedule",
      "/sponsor-merch": "redirects to the portal",
      "/onboarding": "first-run steps, before any place",
    };
    const app = resolve(process.cwd(), "src/app/(app)");
    const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith("/page.tsx"))
      .map((file) => `/${file.replace(/\/page\.tsx$/, "").replace(/\([^)]+\)\//g, "")}`);
    const places = [...PERSONAL_NAV, ...WORKSPACES.flatMap((workspace) => workspace.items)].flatMap(
      (item) => [item.href, ...(item.activePaths ?? [])],
    );
    const unmarked = routes.filter(
      (route) => !places.some((place) => route === place || route.startsWith(`${place}/`)),
    );
    expect(unmarked.sort()).toEqual(Object.keys(UNMARKED).sort());
  });

  it("has no duplicate hrefs across the personal area and workspaces", () => {
    const hrefs = [...PERSONAL_NAV, ...WORKSPACES.flatMap((w) => w.items)].map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("folded sidebar groups (docs/ui-standard.md §1)", () => {
  it("are remembered per account", () => {
    const store = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => store.delete(key),
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
    expect(readCollapsedGroups(1)).toEqual([]);
    writeCollapsedGroups(1, ["programme", "sponsors"]);
    expect(readCollapsedGroups(1)).toEqual(["programme", "sponsors"]);
    expect(readCollapsedGroups(2)).toEqual([]);
    expect(readCollapsedGroups(null)).toEqual([]);
  });
});

describe("sidebar labels (docs/ui-standard.md §1)", () => {
  it("are one or two words in every language, so none is truncated", () => {
    const items = [...PERSONAL_NAV, ...WORKSPACES.flatMap((workspace) => workspace.items)];
    for (const language of ["es", "gl", "en"] as const) {
      for (const item of items) {
        const label = translateMessage(language, item.navTitle ?? item.title);
        expect(label.split(/\s+/).length, `${language}: ${label}`).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe("one name per destination (issue #297)", () => {
  it("gives every sidebar destination a distinct label key", () => {
    const keys = [...PERSONAL_NAV, ...WORKSPACES.flatMap((w) => w.items)].map((i) => i.title);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("never labels a multi-destination workspace with one of its own destinations", () => {
    for (const workspace of WORKSPACES.filter((w) => w.items.length > 1)) {
      expect(workspace.items.map((i) => i.title)).not.toContain(workspace.label);
    }
  });
});

describe("cross-capability navigation in every locale (issue #303)", () => {
  const accounts = [
    ["participant + judge", contextFor([], { isEnterpriseJudge: true })],
    ["sponsor + judge", contextFor([], { isEnterpriseJudge: true, isSponsorRep: true })],
    ["admin", contextFor([CAPABILITIES.ADMIN_ALL])],
  ] as const;
  const checks: Array<[string, NavVisibilityContext, (typeof LANGS)[number]]> = accounts.flatMap(
    ([account, context]) =>
      LANGS.map((language): [string, NavVisibilityContext, (typeof LANGS)[number]] => [
        account,
        context,
        language,
      ]),
  );

  it.each(checks)("shows %s every destination once in %s", (_account, context, language) => {
    const labels = visibleDestinationLabels(context, language);

    expect(labels).not.toContain("");
    expect(new Set(labels).size).toBe(labels.length);
  });
});

// H18
describe("grouped personal destinations", () => {
  it("keeps gallery inside Projects and inbox/event inside Home", () => {
    expect(PERSONAL_NAV.find((item) => item.href === "/my-project")?.activePaths).toContain(
      "/gallery",
    );
    expect(PERSONAL_NAV.find((item) => item.href === "/event")?.activePaths).toEqual([
      "/timetable",
      "/inbox",
      "/challenge",
    ]);
    expect(
      PERSONAL_NAV.some((item) => ["/gallery", "/inbox", "/timetable"].includes(item.href)),
    ).toBe(false);
  });
});

describe("visibleNavGroups (quick search, #1182)", () => {
  const groupsFor = (ctx: NavVisibilityContext) =>
    visibleNavGroups((item) => isNavItemVisible(item, ctx)).map((group) => ({
      id: group.id,
      hrefs: group.items.map((item) => item.href),
    }));

  it("lists only the personal area for an account without work capabilities", () => {
    const groups = groupsFor(contextFor([]));
    expect(groups.map((group) => group.id)).toEqual(["personal"]);
    expect(groups[0].hrefs).toContain("/event");
  });

  it("adds exactly the workspaces and items the capabilities grant", () => {
    const groups = groupsFor(contextFor([CAPABILITIES.USERS_READ]));
    expect(groups.map((group) => group.id)).toEqual(["personal", "people"]);
    expect(groups[1].hrefs).toEqual(["/users"]);
  });

  it("matches the sidebar's workspace set for an administrator", () => {
    const ctx = contextFor([CAPABILITIES.ADMIN_ALL]);
    const ids = groupsFor(ctx).map((group) => group.id);
    expect(ids).toEqual(["personal", ...visibleWorkspaceIds(ctx)]);
  });
});

describe("quick search sub-destinations (#1182)", () => {
  const hrefsFor = (ctx: NavVisibilityContext) =>
    visibleSubDestinations((item) => isNavItemVisible(item, ctx)).map((entry) => entry.item.href);

  it("lists only the event settings sections the caller can manage", () => {
    const hrefs = hrefsFor(contextFor([CAPABILITIES.WALLET_MANAGE]));
    expect(hrefs).toContain("/settings/event?tab=wallet");
    expect(hrefs).not.toContain("/settings/event?tab=venue");
    expect(hrefs).not.toContain("/settings/event?tab=danger");
  });

  it("lists only profile views for a caller without capabilities", () => {
    const hrefs = hrefsFor(contextFor([]));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((href) => href.startsWith("/settings/profile?tab="))).toBe(true);
  });

  it("points every view at its destination with a tab or a view", () => {
    for (const item of WORKSPACES.flatMap((w) => w.items)) {
      const pages = [item.href, ...(item.activePaths ?? [])];
      for (const subItem of item.subItems ?? []) {
        expect(
          pages.some(
            (page) =>
              subItem.href === page ||
              subItem.href.startsWith(`${page}?tab=`) ||
              subItem.href.startsWith(`${page}?view=`),
          ),
        ).toBe(true);
      }
    }
  });
});

// H61-H67
describe("help desk navigation", () => {
  const item = PERSONAL_NAV.find((item) => item.href === "/help-desk")!;
  it("hides the desk without access and shows it for each help capability", () => {
    expect(isNavItemVisible(item, contextFor([]))).toBe(false);
    for (const cap of [
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
      CAPABILITIES.ADMIN_ALL,
    ])
      expect(isNavItemVisible(item, contextFor([cap]))).toBe(true);
  });
});

describe("a representative of one company (H73)", () => {
  const portal = WORKSPACES.flatMap((w) => w.items).find((i) => i.href === "/sponsor-logistics")!;

  it("names the destination after their company and opens the company portal", () => {
    const item = ownCompanyPortalNavItem(portal, 7);
    expect(item).toMatchObject({
      title: "myEnterprise",
      href: "/sponsor-logistics?tab=company",
    });
  });

  it("leaves the list destination for everyone else and other items alone", () => {
    expect(ownCompanyPortalNavItem(portal, null)).toBe(portal);
    const profile = PERSONAL_NAV.find((i) => i.href === "/settings/profile")!;
    expect(ownCompanyPortalNavItem(profile, 7)).toBe(profile);
  });
});

describe("the projects workspace named for its reader (H55)", () => {
  const projects = WORKSPACES.flatMap((w) => w.items).find((i) => i.href === "/projects")!;
  it("reads Projects for a representative or room judge, Manage projects for project staff", () => {
    expect(projectsNavItem(projects, false).title).toBe("projects");
    expect(projectsNavItem(projects, true).title).toBe("manageProjects");
  });

  it("leaves other items alone", () => {
    const profile = PERSONAL_NAV.find((i) => i.href === "/settings/profile")!;
    expect(projectsNavItem(profile, false)).toBe(profile);
  });
});

describe("the personal Projects entry for a pure applicant (H17, H19)", () => {
  const mine = PERSONAL_NAV.find((i) => i.href === "/my-project")!;
  it("opens the gallery directly, staying active on both routes", () => {
    const item = personalProjectsNavItem(mine, true);
    expect(item.href).toBe("/gallery");
    expect(item.activePaths).toContain("/my-project");
  });

  it("leaves it alone for everyone else", () => {
    expect(personalProjectsNavItem(mine, false)).toBe(mine);
    const profile = PERSONAL_NAV.find((i) => i.href === "/settings/profile")!;
    expect(personalProjectsNavItem(profile, true)).toBe(profile);
  });
});

describe("a representative's company beside Home (H73)", () => {
  it("sits right after Home and moves the portal entry out of Companies", () => {
    const personal = withOwnCompany(PERSONAL_NAV, 7);
    expect(personal.slice(0, 2).map((item) => [item.title, item.href])).toEqual([
      [PERSONAL_NAV[0]?.title, PERSONAL_NAV[0]?.href],
      ["myEnterprise", "/sponsor-logistics?tab=company"],
    ]);
    const sponsors = WORKSPACES.find((workspace) => workspace.id === "companies")!;
    expect(sponsors.items.filter((item) => isOwnCompanyMoved(item, 7)).map((i) => i.href)).toEqual([
      "/sponsor-logistics",
    ]);
  });

  it("moves the list of their companies there too when they represent several", () => {
    const personal = withOwnCompany(PERSONAL_NAV, "several");
    expect(personal.slice(0, 2).map((item) => [item.title, item.href])).toEqual([
      [PERSONAL_NAV[0]?.title, PERSONAL_NAV[0]?.href],
      ["myEnterprises", "/sponsor-logistics?tab=company"],
    ]);
    const sponsors = WORKSPACES.find((workspace) => workspace.id === "companies")!;
    expect(
      sponsors.items.filter((item) => isOwnCompanyMoved(item, "several")).map((item) => item.href),
    ).toEqual(["/sponsor-logistics"]);
  });

  it("changes nothing for anyone else", () => {
    expect(withOwnCompany(PERSONAL_NAV, null)).toBe(PERSONAL_NAV);
    expect(WORKSPACES.flatMap((w) => w.items).some((item) => isOwnCompanyMoved(item, null))).toBe(
      false,
    );
  });
});

it("keeps coverage in Help desk rather than the staff workspace (H61)", () => {
  const ctx = contextFor([CAPABILITIES.HELPDESK_COVERAGE]);
  expect(visibleHrefs(ctx)).not.toContain("/help-desk/coverage");
  expect(
    PERSONAL_NAV.some((item) => item.href === "/help-desk" && isNavItemVisible(item, ctx)),
  ).toBe(true);
});
