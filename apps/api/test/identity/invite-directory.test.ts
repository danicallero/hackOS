import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H9/H10/H43: server-paged invitation workspace (emails + user links + enterprise links). */

const getApp = useTestApp();

type Item = {
  source: string;
  id: number;
  email: string | null;
  url: string | null;
  status: string;
  enterpriseName: string | null;
  redemptions: { email: string; redeemedIp: string | null }[];
};
type Page = {
  items: Item[];
  total: number;
  counts: Record<"all" | "active" | "expired" | "used" | "withdrawn" | "exhausted", number>;
};

async function pool() {
  return (await import("../../src/db/pool.js")).pool;
}

async function enterprise(name: string): Promise<number> {
  const { rows } = await (await pool()).query(
    `INSERT INTO enterprises (name) VALUES ($1) RETURNING id`,
    [name],
  );
  return rows[0].id;
}

/** `ageMinutes` places rows on a deterministic created_at timeline. */
async function email(
  address: string,
  ageMinutes: number,
  opts: { expired?: boolean; usedBy?: number; withdrawn?: boolean; enterpriseId?: number } = {},
): Promise<number> {
  const { rows } = await (await pool()).query(
    `INSERT INTO email_verification_tokens
       (token, type, email, kind, enterprise_id, expires_at, used_at, user_id, created_at)
     VALUES ($1, $2::token_type, $3, $4, $5,
             now() + CASE WHEN $6 THEN interval '-1 hour' ELSE interval '1 day' END,
             CASE WHEN $7::int IS NOT NULL OR $8 THEN now() END, $7,
             now() - make_interval(mins => $9))
     RETURNING id`,
    [
      `tok-${address}`,
      opts.enterpriseId ? "sponsor_invite" : "account_claim",
      address,
      opts.enterpriseId ? "sponsor" : "staff",
      opts.enterpriseId ?? null,
      opts.expired ?? false,
      opts.usedBy ?? null,
      opts.withdrawn ?? false,
      ageMinutes,
    ],
  );
  return rows[0].id;
}

async function userLink(
  token: string,
  ageMinutes: number,
  opts: {
    kind?: string;
    enterpriseId?: number;
    max?: number;
    redeemed?: number;
    revoked?: boolean;
    expired?: boolean;
  } = {},
): Promise<number> {
  const kind = opts.enterpriseId ? "sponsor" : (opts.kind ?? "participant");
  const { rows } = await (await pool()).query(
    `INSERT INTO user_invite_links
       (token, kind, enterprise_id, max_redeems, redeemed_count, revoked_at, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END,
             CASE WHEN $7 THEN now() - interval '1 hour' END, now() - make_interval(mins => $8))
     RETURNING id`,
    [
      token,
      kind,
      opts.enterpriseId ?? null,
      opts.max ?? null,
      opts.redeemed ?? 0,
      opts.revoked ?? false,
      opts.expired ?? false,
      ageMinutes,
    ],
  );
  return rows[0].id;
}

async function enterpriseLink(token: string, enterpriseId: number, ageMinutes: number) {
  const { rows } = await (await pool()).query(
    `INSERT INTO enterprise_invite_links (token, enterprise_id, created_at)
     VALUES ($1, $2, now() - make_interval(mins => $3)) RETURNING id`,
    [token, enterpriseId, ageMinutes],
  );
  return rows[0].id;
}

async function list(actor: number, query = ""): Promise<Page> {
  const res = await (await getApp()).inject({
    method: "GET",
    url: `/api/invites/directory${query ? `?${query}` : ""}`,
    headers: asUser(actor),
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

async function seed() {
  const acme = await enterprise("ACME Labs");
  const globex = await enterprise("Globex");
  const redeemer = await createUser();
  await email("ana@example.com", 50);
  await email("bea@example.com", 40, { expired: true });
  await email("carla@example.com", 30, { usedBy: redeemer });
  await email("dani@example.com", 20, { withdrawn: true });
  await email("eva@sponsor.test", 10, { enterpriseId: acme });
  const open = await userLink("link-open", 45);
  await userLink("link-full", 35, { max: 2, redeemed: 2 });
  await userLink("link-revoked", 25, { revoked: true });
  await userLink("link-sponsor", 15, { enterpriseId: globex });
  await userLink("link-old", 5, { expired: true });
  await enterpriseLink("elink-acme", acme, 55);
  await (await pool()).query(
    `INSERT INTO user_invite_link_redemptions (link_id, email, name, redeemed_ip)
     VALUES ($1, 'x@example.com', 'X', '10.0.0.1')`,
    [open],
  );
}

describe("GET /api/invites/directory", () => {
  it("needs invites:manage or sponsors:manage", async () => {
    const outsider = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    const res = await (await getApp()).inject({
      method: "GET",
      url: "/api/invites/directory",
      headers: asUser(outsider),
    });
    expect(res.statusCode).toBe(403);
  });

  it("pages the union with no overlap, a stable total and per-status counts", async () => {
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);

    const first = await list(admin, "limit=4");
    expect(first.total).toBe(11);
    expect(first.counts).toEqual({
      all: 11,
      active: 5,
      expired: 2,
      used: 1,
      withdrawn: 2,
      exhausted: 1,
    });

    const seen: string[] = [];
    for (let offset = 0; offset < 12; offset += 4) {
      const page = await list(admin, `limit=4&offset=${offset}`);
      expect(page.total).toBe(11);
      seen.push(...page.items.map((i) => `${i.source}:${i.id}`));
    }
    expect(seen).toHaveLength(11);
    expect(new Set(seen).size).toBe(11);
  });

  it("filters by status with total following the filter and counts staying whole", async () => {
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);
    for (const [status, expected] of Object.entries({
      active: 5,
      expired: 2,
      used: 1,
      withdrawn: 2,
      exhausted: 1,
    })) {
      const page = await list(admin, `status=${status}&limit=3`);
      expect(page.total).toBe(expected);
      expect(page.counts.all).toBe(11);
      expect(page.items.length).toBe(Math.min(3, expected));
      expect(page.items.every((i) => i.status === status)).toBe(true);
    }
  });

  it("searches email, claim token and enterprise name, and scopes counts to the search", async () => {
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);

    const byEmail = await list(admin, "q=ANA%40exam");
    expect(byEmail.items.map((i) => i.email)).toEqual(["ana@example.com"]);

    const byToken = await list(admin, "q=link-revoked");
    expect(byToken.total).toBe(1);
    expect(byToken.items[0]?.status).toBe("withdrawn");

    const byEnterprise = await list(admin, "q=acme");
    expect(byEnterprise.items.map((i) => i.source).sort()).toEqual(["email", "enterprise-link"]);
    expect(byEnterprise.counts.all).toBe(2);
    expect(byEnterprise.counts.exhausted).toBe(0);

    const none = await list(admin, "q=zzzz");
    expect(none.total).toBe(0);
    expect(none.counts.all).toBe(0);

    const wildcard = await list(admin, "q=%25");
    expect(wildcard.total).toBe(0);
  });

  it("finds a match that sits beyond the first page of the whole list", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);
    for (let i = 0; i < 30; i += 1) await email(`filler${i}@example.com`, i + 1);
    await email("needle@elsewhere.test", 500);
    const firstPage = await list(admin, "limit=10");
    expect(firstPage.items.some((i) => i.email === "needle@elsewhere.test")).toBe(false);
    const found = await list(admin, "limit=10&q=needle");
    expect(found.items.map((i) => i.email)).toEqual(["needle@elsewhere.test"]);
    expect(found.total).toBe(1);
  });

  it("sorts by created, recipient, status and expires in both directions", async () => {
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);

    const newest = await list(admin, "limit=200");
    const oldest = await list(admin, "limit=200&dir=asc");
    expect(oldest.items.map((i) => `${i.source}:${i.id}`)).toEqual(
      newest.items.map((i) => `${i.source}:${i.id}`).reverse(),
    );

    const recipients = (await list(admin, "sort=recipient&dir=asc&limit=200")).items
      .map((i) => i.email)
      .filter(Boolean);
    expect(recipients).toEqual([...recipients].sort());
    const desc = (await list(admin, "sort=recipient&dir=desc&limit=200")).items
      .map((i) => i.email)
      .filter(Boolean);
    expect(desc).toEqual([...recipients].reverse());

    const byStatus = (await list(admin, "sort=status&dir=asc&limit=200")).items.map(
      (i) => i.status,
    );
    const rank = ["active", "expired", "exhausted", "used", "withdrawn"];
    expect(byStatus.map((s) => rank.indexOf(s))).toEqual(
      [...byStatus.map((s) => rank.indexOf(s))].sort((a, b) => a - b),
    );

    const expires = (await list(admin, "sort=expires&dir=asc&limit=200")).items;
    const withExpiry = expires.filter((i) => i.source === "email");
    expect(withExpiry.length).toBe(5);
    // Never-expiring links sort after rows with a date, in both directions.
    expect(expires.at(-1)?.source).not.toBe("email");
    expect((await list(admin, "sort=expires&dir=desc&limit=200")).items.at(-1)?.source).not.toBe(
      "email",
    );
  });

  it("returns link urls, enterprise names and redemptions on the page rows", async () => {
    await seed();
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);
    const page = await list(admin, "q=link-open");
    const link = page.items[0];
    expect(link?.url).toMatch(/claim-account\?token=link-open$/);
    expect(link?.redemptions).toEqual([
      expect.objectContaining({ email: "x@example.com", redeemedIp: "10.0.0.1" }),
    ]);
    const sponsorEmail = (await list(admin, "q=eva")).items[0];
    expect(sponsorEmail?.enterpriseName).toBe("ACME Labs");
  });

  it("shows sponsor managers only sponsor user links and enterprise links", async () => {
    await seed();
    const sponsorManager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const page = await list(sponsorManager, "limit=200");
    expect(page.items.map((i) => i.source).sort()).toEqual(["enterprise-link", "user-link"]);
    expect(page.total).toBe(2);
    expect(page.counts.all).toBe(2);
  });

  it("rejects an out-of-range page size", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);
    const res = await (await getApp()).inject({
      method: "GET",
      url: "/api/invites/directory?limit=500",
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(400);
  });
});
