import "./env.js";
import type {
  CampaignAudience,
  CampaignAudienceApplicationStatus,
  CampaignAudienceGroup,
} from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { valkey } from "../../src/lib/valkey.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  ensureApplicationFormVersion,
  grantAttendeeRole,
  useTestApp,
} from "../helpers.js";
import { agree } from "./fixtures.js";

const getApp = useTestApp();

// Ids restart in every test, and so would the per-person limit's key.
beforeEach(async () => {
  const keys = await valkey.keys("ratelimit:campaign-audience-count:*");
  if (keys.length > 0) await valkey.del(...keys);
});

const createReader = () => createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]);

const createReviewer = () =>
  createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.APPLICATIONS_REVIEW]);

/** Same as a campaign created through the API by that person. */
async function campaignOf(author: number, edition = "default"): Promise<number> {
  const { rows } = await pool.query(
    "INSERT INTO campaigns (name, created_by, event_key) VALUES ('News', $1, $2) RETURNING id",
    [author, edition],
  );
  return rows[0].id;
}

const audienceOf = (
  include: CampaignAudienceGroup[],
  rest: Partial<CampaignAudience> = {},
): CampaignAudience => ({ version: 1, include, exclude: [], ...rest });

async function count(headers: Record<string, string>, campaign: number, payload: object) {
  const app = await getApp();
  return app.inject({
    method: "POST",
    url: `/api/campaigns/${campaign}/audience/count`,
    headers,
    payload,
  });
}

async function options(headers: Record<string, string>, campaign: number) {
  const app = await getApp();
  return app.inject({ method: "GET", url: `/api/campaigns/${campaign}/audience/options`, headers });
}

async function recipients(campaign: number, audience: CampaignAudience, batchSize?: number) {
  const { campaignAudienceRecipients } = await import("../../src/modules/campaigns/audience.js");
  return withTransaction(async (client) => {
    const batches = [];
    for await (const batch of campaignAudienceRecipients(client, campaign, audience, batchSize)) {
      batches.push(batch);
    }
    return batches;
  });
}

const recipientIds = async (campaign: number, audience: CampaignAudience) =>
  (await recipients(campaign, audience)).flat().map((person) => person.userId);

/** Someone who has agreed to promotional email. */
async function createReachable(overrides?: Parameters<typeof createUser>[0]): Promise<number> {
  const id = await createUser(overrides);
  await agree([id]);
  return id;
}

/** In the order of their ids, which is the one of the recipients. */
const people = async (n: number) =>
  (await Promise.all(Array.from({ length: n }, () => createReachable()))).sort((a, b) => a - b);

async function withRole(n: number, roleId: number): Promise<number[]> {
  const ids = await people(n);
  for (const id of ids) await assignRole(id, roleId);
  return ids;
}

async function createForm(name: string, edition = "default"): Promise<number> {
  const { rows } = await pool.query(
    "INSERT INTO applications (name, template, event_key) VALUES ($1, '[]', $2) RETURNING id",
    [name, edition],
  );
  await ensureApplicationFormVersion(rows[0].id);
  return rows[0].id;
}

async function apply(userId: number, applicationId: number, status: string): Promise<void> {
  await pool.query(
    `INSERT INTO application_responses (user_id, application_id, application_form_version_id, status)
     VALUES ($1, $2, $3, $4)`,
    [userId, applicationId, await ensureApplicationFormVersion(applicationId), status],
  );
}

const reason = (res: { json: () => { error: { details?: { code?: string } } } }) =>
  res.json().error.details?.code;

const none = { from: 0, to: 4 };

describe("campaign audience: who is in it (H51, #1420)", () => {
  it("adds the included groups, takes out the excluded ones and keeps the chosen languages", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const [mentors, speakers] = [await createRole(), await createRole()];
    const first = await withRole(6, mentors);
    const second = await withRole(6, speakers);
    const [both, spanish] = [first[0] as number, second[1] as number];
    await assignRole(both, speakers);
    await pool.query("UPDATE users SET language = 'es' WHERE id = $1", [spanish]);
    const role = (id: number): CampaignAudienceGroup => ({ type: "role", roleIds: [id] });

    const union = audienceOf([role(mentors), role(speakers)]);
    expect(await recipientIds(campaign, union)).toEqual([...first, ...second]);
    expect((await count(asUser(reader), campaign, union)).json()).toEqual({
      recipients: { from: 10, to: 14 },
      leftOut: {
        review_account: none,
        account_closed: none,
        no_verified_address: none,
        address_bounced: none,
        no_consent: none,
        duplicate_address: none,
      },
      smallGroups: 0,
      promotionalConsentApplied: true,
    });

    const minus = audienceOf([role(mentors), role(speakers)], { exclude: [role(speakers)] });
    expect(await recipientIds(campaign, minus)).toEqual(first.slice(1));
    expect(await recipientIds(campaign, { ...union, languages: ["es", "gl"] })).toEqual([spanish]);
    expect((await recipients(campaign, { ...union, languages: ["es"] })).flat()).toEqual([
      { userId: spanish, email: expect.stringMatching(/@test\.local$/), language: "es" },
    ]);
  });

  it("uses the shared definitions of attendance, company member and checked in", async () => {
    const campaign = await campaignOf(await createReader());
    const form = await createForm("Hackers");
    const [confirmed, mentor, sponsor, arrived, outsider] = await people(5);
    await apply(confirmed as number, form, "confirmed");
    await grantAttendeeRole(mentor as number, "mentor");
    const { rows } = await pool.query(
      "INSERT INTO enterprises (name) VALUES ('Acme') RETURNING id",
    );
    await pool.query("INSERT INTO sponsors (user_id, enterprise_id) VALUES ($1, $2), ($3, $2)", [
      sponsor,
      rows[0].id,
      confirmed,
    ]);
    await pool.query("INSERT INTO check_in_logs (user_id) VALUES ($1), ($1)", [arrived]);

    const who = (group: CampaignAudienceGroup) => recipientIds(campaign, audienceOf([group]));
    expect(await who({ type: "attendance", kinds: ["participant"] })).toEqual([confirmed]);
    expect(await who({ type: "attendance", kinds: ["mentor"] })).toEqual([mentor]);
    // Someone who takes part and also represents a company is in both groups.
    const company = await who({ type: "sponsor_company" });
    expect(company).toHaveLength(2);
    expect(new Set(company)).toEqual(new Set([sponsor, confirmed]));
    expect(await who({ type: "checked_in" })).toEqual([arrived]);
    expect(company).not.toContain(outsider);
  });

  it("shows a decision that was not sent yet as in review", async () => {
    const campaign = await campaignOf(await createReader());
    const form = await createForm("Hackers");
    const ids: Record<string, number> = {};
    for (const status of [
      "draft",
      "review",
      "accepted_internal",
      "rejected_internal",
      "waitlist_internal",
      "waitlist",
      "accepted",
      "rejected",
    ]) {
      ids[status] = await createReachable();
      await apply(ids[status], form, status);
    }
    const inState = (...statuses: CampaignAudienceApplicationStatus[]) =>
      recipientIds(
        campaign,
        audienceOf([{ type: "application", applicationIds: [form], statuses }]),
      );
    expect(await inState("review")).toEqual([
      ids.review,
      ids.accepted_internal,
      ids.rejected_internal,
      ids.waitlist_internal,
    ]);
    expect(await inState("accepted", "rejected")).toEqual([ids.accepted, ids.rejected]);
    expect(await inState("waitlist")).toEqual([ids.waitlist]);
  });

  it("refuses an audience that chooses nobody, or asks for something it does not offer", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const good = { type: "attendance", kinds: ["mentor"] };
    const refused: object[] = [
      {},
      { version: 1 },
      { version: 1, include: [] },
      { version: 1, include: [], exclude: [good] },
      { version: 2, include: [good] },
      { version: 1, include: [{ type: "attendance", kinds: [] }] },
      { version: 1, include: [{ type: "attendance", kinds: ["mentor", "mentor"] }] },
      { version: 1, include: [{ type: "attendance" }] },
      { version: 1, include: [{ type: "application", applicationIds: [1] }] },
      { version: 1, include: [{ type: "role", roleIds: [] }] },
      { version: 1, include: [{ type: "everyone" }] },
      { version: 1, include: [{ type: "checked_in", editions: [] }] },
      { version: 1, include: [{ type: "checked_in", editions: ["e1", "e1"] }] },
      { version: 1, include: [{ type: "role", roleIds: [1], editions: ["e1"] }] },
      { version: 1, include: [{ type: "people", userIds: [] }] },
      {
        version: 1,
        include: [{ type: "people", userIds: Array.from({ length: 101 }, (_, n) => n + 1) }],
      },
      { version: 1, include: [{ type: "dietary", ids: [1] }] },
      { version: 1, include: [{ ...good, email: "ana@example.com" }] },
      { version: 1, include: [good], languages: [] },
      { version: 1, include: [good], where: "true" },
    ];
    for (const body of refused) {
      expect((await count(asUser(reader), campaign, body)).statusCode, JSON.stringify(body)).toBe(
        400,
      );
    }
    const internal = { type: "application", applicationIds: [1], statuses: ["rejected_internal"] };
    const res = await count(asUser(reader), campaign, { version: 1, include: [internal] });
    expect(res.statusCode).toBe(400);
  });
});

describe("campaign audience: who is left out (H51, H54, #1420)", () => {
  it("counts each person once, by reason, and keeps one entry per address", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const roleId = await createRole();
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);
    const ready = await withRole(6, roleId);
    const removing = await withRole(5, roleId);
    const unverified = await withRole(5, roleId);
    const refused = await withRole(5, roleId);
    const silent = await withRole(5, roleId);
    const repeated = await withRole(5, roleId);
    await agree(refused, false);
    // Closed and without consent: one reason only.
    await pool.query("DELETE FROM notification_preferences WHERE user_id = ANY($1)", [
      [...silent, removing[0]],
    ]);
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = ANY($1)", [
      removing,
    ]);
    // Closed and unverified: one reason only.
    await pool.query("UPDATE users SET email_verified = false WHERE id = ANY($1)", [
      [...unverified, removing[0]],
    ]);
    for (const [n, id] of repeated.entries()) {
      await pool.query(
        `UPDATE users SET email = ' ' || upper((SELECT email FROM users WHERE id = $2)) WHERE id = $1`,
        [id, ready[n]],
      );
    }

    expect(await recipientIds(campaign, audience)).toEqual(ready);
    const body = (await count(asUser(reader), campaign, audience)).json();
    expect(body.recipients).toEqual({ from: 5, to: 9 });
    expect(body.leftOut).toEqual({
      review_account: none,
      account_closed: { from: 5, to: 9 },
      no_verified_address: { from: 5, to: 9 },
      address_bounced: none,
      no_consent: { from: 10, to: 14 },
      duplicate_address: { from: 5, to: 9 },
    });
  });

  it("uses the account that can receive email when an address is repeated", async () => {
    const campaign = await campaignOf(await createReader());
    const roleId = await createRole();
    const unverified = await createReachable({ email: "Ana@example.com", emailVerified: false });
    const verified = await createReachable({ email: "ana@example.com" });
    for (const id of [unverified, verified]) await assignRole(id, roleId);
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);
    expect(await recipientIds(campaign, audience)).toEqual([verified]);

    // Excluding one of the two accounts keeps the address out.
    const excluded = await createRole();
    await assignRole(unverified, excluded);
    const exclude: CampaignAudienceGroup[] = [{ type: "role", roleIds: [excluded] }];
    expect(await recipientIds(campaign, { ...audience, exclude })).toEqual([]);
  });

  it("uses the account that agreed when an address is repeated", async () => {
    const campaign = await campaignOf(await createReader());
    const roleId = await createRole();
    const silent = await createUser({ email: "Noa@example.com" });
    const agreed = await createReachable({ email: "noa@example.com" });
    for (const id of [silent, agreed]) await assignRole(id, roleId);
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);
    expect(await recipientIds(campaign, audience)).toEqual([agreed]);
  });

  it("keeps review accounts and real people apart in both directions", async () => {
    const [reader, reviewer] = [await createReader(), await createReader()];
    const roleId = await createRole();
    const real = await withRole(10, roleId);
    const synthetic = await withRole(5, roleId);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = ANY($1)", [
      [...synthetic, reviewer],
    ]);
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);

    const organizers = await campaignOf(reader);
    expect(await recipientIds(organizers, audience)).toEqual(real);
    const seen = (await count(asUser(reader), organizers, audience)).json();
    expect(seen.recipients).toEqual({ from: 10, to: 14 });
    expect(seen.leftOut.review_account).toEqual({ from: 5, to: 9 });

    const reviewers = await campaignOf(reviewer);
    expect(await recipientIds(reviewers, audience)).toEqual(synthetic);
    const theirs = (await count(asUser(reviewer), reviewers, audience)).json();
    expect(theirs.recipients).toEqual({ from: 5, to: 9 });
    expect(theirs.leftOut.review_account).toEqual(none);
    expect((await count(asUser(reviewer), organizers, audience)).statusCode).toBe(404);
  });
});

describe("campaign audience: what a count tells (H54, #1420)", () => {
  it("answers the same whether or not the one person of a small group is in the audience", async () => {
    const reader = await createReviewer();
    const campaign = await campaignOf(reader);
    const form = await createForm("Hackers");
    const only = await createRole();
    const applicants = await people(10);
    for (const id of applicants) await apply(id, form, "rejected");
    const known = applicants[0] as number;
    await assignRole(known, only);
    const rejected: CampaignAudienceGroup = {
      type: "application",
      applicationIds: [form],
      statuses: ["rejected"],
    };
    const role: CampaignAudienceGroup = { type: "role", roleIds: [only] };
    const ask = async (audience: CampaignAudience) =>
      (await count(asUser(reader), campaign, audience)).json();

    const all = await ask(audienceOf([rejected]));
    const without = audienceOf([rejected], { exclude: [role] });
    expect(all.recipients).toEqual({ from: 10, to: 14 });
    expect(await ask(without)).toEqual({ ...all, smallGroups: 1 });
    // Only the count ignores the small group; the recipients respect it.
    expect(await recipientIds(campaign, without)).not.toContain(known);

    const alone = await ask(audienceOf([role]));
    const nobody = await ask(audienceOf([{ type: "role", roleIds: [await createRole()] }]));
    expect(alone).toEqual(nobody);
    expect(alone).toMatchObject({ recipients: none, smallGroups: 1 });
  });

  it("needs applications:review to choose or exclude by application state", async () => {
    const [reader, reviewer] = [await createReader(), await createReviewer()];
    const campaign = await campaignOf(reader);
    const form = await createForm("Hackers");
    const group: CampaignAudienceGroup = {
      type: "application",
      applicationIds: [form],
      statuses: ["rejected"],
    };
    const everyone: CampaignAudienceGroup = { type: "checked_in" };
    for (const audience of [audienceOf([group]), audienceOf([everyone], { exclude: [group] })]) {
      const res = await count(asUser(reader), campaign, audience);
      expect(res.statusCode).toBe(403);
      expect(reason(res)).toBe("campaign_audience_application_forbidden");
      expect((await count(asUser(reviewer), campaign, audience)).statusCode).toBe(200);
    }
    expect((await options(asUser(reader), campaign)).json().canUseApplications).toBe(false);
    expect((await options(asUser(reviewer), campaign)).json().canUseApplications).toBe(true);
  });

  it("measures each choice of a group on its own, so a big one cannot hide a small one", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const [big, small] = [await createRole(), await createRole()];
    await withRole(9, big);
    await withRole(4, small);
    const audience = audienceOf([{ type: "role", roleIds: [big, small] }]);
    const body = (await count(asUser(reader), campaign, audience)).json();
    expect(body).toMatchObject({ recipients: { from: 5, to: 9 }, smallGroups: 1 });
    expect(await recipientIds(campaign, audience)).toHaveLength(13);
  });

  it("needs campaigns:read and stops after 30 counts in a minute", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const audience = audienceOf([{ type: "checked_in" }]);
    const writer = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]);
    for (const [headers, status] of [
      [{}, 401],
      [asUser(writer), 403],
      [asUser(reader), 200],
    ] as const) {
      expect((await count(headers, campaign, audience)).statusCode).toBe(status);
      expect((await options(headers, campaign)).statusCode).toBe(status);
    }
    for (let n = 1; n < 30; n++) {
      expect((await count(asUser(reader), campaign, audience)).statusCode).toBe(200);
    }
    expect((await count(asUser(reader), campaign, audience)).statusCode).toBe(429);
  });
});

describe("campaign audience: people chosen by hand (H51, H54, #1420)", () => {
  const chosen = (...userIds: number[]): CampaignAudienceGroup => ({ type: "people", userIds });
  const createDirector = () =>
    createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_SEND]);
  async function find(headers: Record<string, string>, campaign: number, query: string) {
    const url = `/api/campaigns/${campaign}/audience/people?${query}`;
    return (await getApp()).inject({ method: "GET", url, headers });
  }

  it("adds and takes out those people, with the rules of everybody else", async () => {
    const campaign = await campaignOf(await createReader());
    const roleId = await createRole();
    const [first, second, third] = (await withRole(3, roleId)) as [number, number, number];
    const outsider = await createReachable();
    const silent = await createUser();
    const role: CampaignAudienceGroup = { type: "role", roleIds: [roleId] };
    const audience = audienceOf([role, chosen(outsider, silent, first)], {
      exclude: [chosen(third)],
    });
    expect(await recipientIds(campaign, audience)).toEqual([first, second, outsider]);
    expect(await recipientIds(campaign, audienceOf([chosen(outsider)]))).toEqual([outsider]);
  });

  it("never counts them, so the numbers do not tell who agreed", async () => {
    const reader = await createReader();
    const campaign = await campaignOf(reader);
    const roleId = await createRole();
    await withRole(6, roleId);
    const others = await people(9);
    const role: CampaignAudienceGroup = { type: "role", roleIds: [roleId] };
    const ask = async (audience: CampaignAudience) =>
      (await count(asUser(reader), campaign, audience)).json();
    const alone = await ask(audienceOf([role]));
    expect(alone).toMatchObject({ recipients: { from: 5, to: 9 }, smallGroups: 0 });
    expect(await ask(audienceOf([role, chosen(...others)]))).toEqual(alone);
    expect(await ask(audienceOf([chosen(...others)]))).toMatchObject({ recipients: none });
  });

  it("finds them by name or address, in any order and without accents", async () => {
    const director = await createDirector();
    const campaign = await campaignOf(director);
    const ana = await createUser({ name: "Ana", email: "ana@example.com" });
    await pool.query("UPDATE users SET surname = 'Pérez' WHERE id = $1", [ana]);
    const closed = await createUser({ name: "Ana closed" });
    const review = await createUser({ name: "Ana review" });
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [closed]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [review]);
    const person = { id: ana, name: "Ana", surname: "Pérez", email: "ana@example.com" };
    for (const query of ["q=perez%20ana", "q=ANA", "q=ana@example", `ids=${closed},${ana}`]) {
      const res = await find(asUser(director), campaign, query);
      expect(res.json(), query).toEqual({ items: [person] });
    }
    for (const query of ["", "q=a", "q=%20%20", "ids=x", "ids=99999999999", "q=ana&ids=1"]) {
      expect((await find(asUser(director), campaign, query)).statusCode, query).toBe(400);
    }
  });

  it("only names people for whoever can send", async () => {
    const [reader, director] = [await createReader(), await createDirector()];
    const campaign = await campaignOf(director);
    expect((await find({}, campaign, "q=ana")).statusCode).toBe(401);
    expect((await find(asUser(reader), campaign, "q=ana")).statusCode).toBe(403);
    expect((await find(asUser(director), campaign + 1, "q=ana")).statusCode).toBe(404);
  });
});

describe("campaign audience: groups and editions (H8, #1420)", () => {
  it("offers the edition's forms and the public roles, and refuses any other", async () => {
    const { admin } = await setup();
    const campaign = await campaignOf(admin, "e2026");
    const here = await createForm("Hackers", "e2026");
    const elsewhere = await createForm("Hackers", "e2");
    const visible = await createRole([], { name: "Speaker" });
    const hidden = await createRole([], { name: "Internal", isVisible: false });
    const deleted = await createRole([], { name: "Old role" });
    await pool.query("UPDATE roles SET deleted_at = now() WHERE id = $1", [deleted]);

    const offered = (await options(scoped(admin), campaign)).json();
    expect(offered.applications).toEqual([{ id: here, name: "Hackers" }]);
    expect(offered.roles).toContainEqual({ id: visible, name: "Speaker" });
    expect(JSON.stringify(offered)).not.toMatch(/Internal|Old role/);

    const audience = audienceOf([{ type: "checked_in" }], {
      exclude: [
        { type: "role", roleIds: [visible, hidden, deleted] },
        { type: "application", applicationIds: [here, elsewhere], statuses: ["rejected"] },
      ],
    });
    const res = await count(scoped(admin), campaign, audience);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual({
      code: "campaign_audience_group_unavailable",
      applicationIds: [elsewhere],
      roleIds: [hidden, deleted],
      editions: [],
    });
    await expect(recipients(campaign, audience)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reads the campaign's edition, whatever edition the caller is on", async () => {
    const { admin } = await setup();
    const campaign = await campaignOf(admin, "e2");
    const [roleId, everywhere] = [await createRole(), await createRole([], { isProtected: true })];
    const [there, here, always] = await people(3);
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id, event_key)
       VALUES ($1, $4, 'e2'), ($2, $4, 'e2026'), ($3, $5, NULL)`,
      [there, here, always, roleId, everywhere],
    );
    await pool.query(
      "INSERT INTO check_in_logs (user_id, event_key) VALUES ($1, 'e2'), ($2, 'e2026')",
      [there, here],
    );
    const roles: CampaignAudienceGroup = { type: "role", roleIds: [roleId, everywhere] };
    expect(new Set(await recipientIds(campaign, audienceOf([roles])))).toEqual(
      new Set([there, always]),
    );
    expect(await recipientIds(campaign, audienceOf([{ type: "checked_in" }]))).toEqual([there]);

    const audience = audienceOf([{ type: "checked_in" }]);
    const res = await count(scoped(admin), campaign, audience);
    expect(res.statusCode).toBe(404);
    expect(reason(res)).toBe("campaign_not_found");
    expect((await options(scoped(admin), campaign)).statusCode).toBe(404);
    expect((await count(scoped(admin, "e2"), campaign, audience)).statusCode).toBe(200);
  });

  it("does not count for a closed edition", async () => {
    await setup();
    const reader = await createReader();
    await pool.query("UPDATE user_roles SET event_key = 'old' WHERE user_id = $1", [reader]);
    const campaign = await campaignOf(reader, "old");
    await closeOld();
    const old = scoped(reader, "old");
    const res = await count(old, campaign, audienceOf([{ type: "checked_in" }]));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("edition_closed");
    expect((await options(old, campaign)).statusCode).toBe(200);
  });
});

describe("campaign audience: people of past editions (H8, H51, #2139)", () => {
  const checkedIn = (...editions: string[]): CampaignAudienceGroup => ({
    type: "checked_in",
    editions,
  });
  const createHistorian = () =>
    createUserWithCapabilities([
      ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_PAST_EDITIONS],
    ]);
  const checkIn = (edition: string, ...userIds: (number | undefined)[]) =>
    pool.query("INSERT INTO check_in_logs (user_id, event_key) SELECT unnest($1::int[]), $2", [
      userIds,
      edition,
    ]);

  /** The campaign is of `e2026`; `e2` started before it, `old` is closed, and both had people. */
  async function past() {
    const { admin } = await setup();
    await pool.query("UPDATE editions SET starts_at = '2026-02-01' WHERE event_key = 'e2026'");
    await pool.query("UPDATE editions SET starts_at = '2025-02-01' WHERE event_key = 'e2'");
    return { admin, campaign: await campaignOf(admin, "e2026") };
  }

  it("reaches once whoever was in several, with the consent and the account of today", async () => {
    const { campaign } = await past();
    const [here, second, both, first] = await people(4);
    const silent = await createUser();
    const closed = await createReachable();
    await checkIn("e2026", here);
    await checkIn("e2", second, both, silent, closed);
    await checkIn("old", both, first);
    await closeOld();
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [closed]);

    const who = (...editions: string[]) =>
      recipientIds(campaign, audienceOf([checkedIn(...editions)]));
    expect(await who("e2", "old")).toEqual([second, both, first]);
    expect(await who("e2026", "e2")).toEqual([here, second, both]);
    expect(await recipientIds(campaign, audienceOf([{ type: "checked_in" }]))).toEqual([here]);
    const minus = audienceOf([checkedIn("e2")], { exclude: [checkedIn("old")] });
    expect(await recipientIds(campaign, minus)).toEqual([second]);
  });

  it("reads the kind each person had in that edition", async () => {
    const { campaign } = await past();
    const [person] = await people(1);
    await apply(person as number, await createForm("Hackers", "old"), "confirmed");
    await apply(person as number, await createForm("Hackers", "e2"), "rejected");
    await closeOld();
    const who = (kind: "participant" | "mentor", ...editions: string[]) =>
      recipientIds(campaign, audienceOf([{ type: "attendance", kinds: [kind], editions }]));
    expect(await who("participant", "old")).toEqual([person]);
    expect(await who("mentor", "old")).toEqual([]);
    expect(await who("participant", "e2", "e2026")).toEqual([]);
  });

  it("leaves out whoever already applied to this edition, not who only started", async () => {
    const { campaign } = await past();
    const here = await createForm("Hackers", "e2026");
    const [drafting, applied, before] = await people(3);
    await checkIn("e2", drafting, applied, before);
    await apply(drafting as number, here, "draft");
    await apply(applied as number, here, "rejected_internal");
    await apply(before as number, await createForm("Hackers", "e2"), "confirmed");
    const audience = audienceOf([checkedIn("e2")], { exclude: [{ type: "applied" }] });
    expect(await recipientIds(campaign, audience)).toEqual([drafting, before]);
  });

  it("needs applications:review to tell who applied (H54)", async () => {
    const [reader, reviewer] = [await createReader(), await createReviewer()];
    const campaign = await campaignOf(reader);
    const audience = audienceOf([{ type: "checked_in" }], { exclude: [{ type: "applied" }] });
    const refused = await count(asUser(reader), campaign, audience);
    expect([refused.statusCode, reason(refused)]).toEqual([
      ...[403, "campaign_audience_application_forbidden"],
    ]);
    expect((await count(asUser(reviewer), campaign, audience)).statusCode).toBe(200);
  });

  it("needs its own permission, also to exclude them", async () => {
    await past();
    await closeOld();
    const [reader, historian] = [await createReader(), await createHistorian()];
    const campaign = await campaignOf(reader, "e2026");
    for (const audience of [
      audienceOf([checkedIn("old")]),
      audienceOf([{ type: "checked_in" }], { exclude: [checkedIn("e2026", "old")] }),
      audienceOf([{ type: "attendance", kinds: ["mentor"], editions: ["nowhere"] }]),
    ]) {
      const res = await count(asUser(reader), campaign, audience);
      expect([res.statusCode, reason(res)]).toEqual([403, "campaign_audience_editions_forbidden"]);
    }
    const own = audienceOf([checkedIn("e2026")]);
    expect((await count(asUser(reader), campaign, own)).statusCode).toBe(200);
    const there = await count(asUser(historian), campaign, audienceOf([checkedIn("old")]));
    expect(there.statusCode).toBe(200);
    expect((await options(asUser(reader), campaign)).json().canUsePastEditions).toBe(false);
    expect((await options(asUser(historian), campaign)).json().canUsePastEditions).toBe(true);
  });

  it("only offers and takes editions that already were", async () => {
    const { admin, campaign } = await past();
    await closeOld();
    await pool.query(
      `INSERT INTO editions (event_key, name, status, starts_at) VALUES
         ('e2027', 'E2027', 'active', '2027-02-01'), ('hidden', 'Hidden', 'draft', '2024-02-01')`,
    );
    const offered = (await options(scoped(admin), campaign)).json();
    expect(offered.edition).toEqual({ eventKey: "e2026", name: "E2026" });
    const keys = offered.pastEditions.map(({ eventKey }: { eventKey: string }) => eventKey);
    expect(keys).toEqual(["e2", "old"]);
    const audience = audienceOf([checkedIn("e2", "e2027", "hidden", "nowhere")]);
    const res = await count(scoped(admin), campaign, audience);
    expect(res.json().error.details).toEqual({
      ...{ code: "campaign_audience_group_unavailable", applicationIds: [], roleIds: [] },
      editions: ["e2027", "hidden", "nowhere"],
    });
    await expect(recipients(campaign, audience)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("does not count an edition with fewer than five people", async () => {
    const { admin, campaign } = await past();
    await checkIn("e2", ...(await people(6)));
    await checkIn("old", ...(await people(4)));
    await closeOld();
    const body = (
      await count(scoped(admin), campaign, audienceOf([checkedIn("e2", "old")]))
    ).json();
    expect(body).toMatchObject({ recipients: { from: 5, to: 9 }, smallGroups: 1 });
  });
});

describe("campaign audience: recipients for a send (#1420)", () => {
  it("gives ordered batches from one snapshot while other people change", async () => {
    const campaign = await campaignOf(await createReader());
    const roleId = await createRole();
    const ids = await withRole(7, roleId);
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);
    const { campaignAudienceRecipients } = await import("../../src/modules/campaigns/audience.js");

    const batches: number[][] = [];
    await withTransaction(async (client) => {
      for await (const batch of campaignAudienceRecipients(client, campaign, audience, 3)) {
        if (batches.length === 0) {
          await assignRole(await createReachable(), roleId);
          await pool.query("DELETE FROM user_roles WHERE user_id = $1", [ids[6]]);
        }
        batches.push(batch.map((person) => person.userId));
      }
    });
    expect(batches).toEqual([ids.slice(0, 3), ids.slice(3, 6), ids.slice(6)]);
    expect(await recipientIds(campaign, audience)).toHaveLength(7);
  });

  it("reports the caller's own error when it stops halfway", async () => {
    const campaign = await campaignOf(await createReader());
    const roleId = await createRole();
    await withRole(3, roleId);
    const audience = audienceOf([{ type: "role", roleIds: [roleId] }]);
    const { campaignAudienceRecipients } = await import("../../src/modules/campaigns/audience.js");
    const failing = withTransaction(async (client) => {
      for await (const _batch of campaignAudienceRecipients(client, campaign, audience, 1)) {
        await client.query("SELECT 1 / 0");
      }
    });
    await expect(failing).rejects.toThrow("division by zero");
    expect(await recipientIds(campaign, audience)).toHaveLength(3);
  });
});
