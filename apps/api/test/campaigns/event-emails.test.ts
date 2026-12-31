import "./env.js";
import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  ensureApplicationFormVersion,
  useTestApp,
} from "../helpers.js";
import { mail } from "./email-fixtures.js";
import { agree, auditRows, reason } from "./fixtures.js";
import { dispatchCampaign, fakeRelay } from "./mail-fixtures.js";
import { createSender, sendWorld } from "./send-fixtures.js";

const getApp = useTestApp();
const { call, withEmail, withApprovedEmail, preview, send, createCampaign } = sendWorld(getApp);
const { sent } = fakeRelay();

const TO_ALL: CampaignAudience = {
  version: 1,
  include: [{ type: "access" }],
  exclude: [],
  purpose: "event",
};
const english = () => ({ en: mail() });

async function form(name = "Participants"): Promise<number> {
  const { rows } = await pool.query(
    "INSERT INTO applications (name, template) VALUES ($1, '[]') RETURNING id",
    [name],
  );
  return rows[0].id;
}

async function answer(userId: number, applicationId: number, status: string) {
  await pool.query(
    `INSERT INTO application_responses (user_id, application_id, application_form_version_id, status)
     VALUES ($1, $2, $3, $4)`,
    [userId, applicationId, await ensureApplicationFormVersion(applicationId), status],
  );
}

/** People a role lets into the event, who never said anything about promotional email. */
async function withAccess(count: number): Promise<number[]> {
  const roleId = await createRole();
  await pool.query("UPDATE roles SET event_access = true WHERE id = $1", [roleId]);
  const people: number[] = [];
  for (let n = 0; n < count; n += 1) {
    const id = await createUser({ name: `Person ${n}` });
    await assignRole(id, roleId);
    people.push(id);
  }
  return people;
}

const addressOf = async (userId: number | undefined): Promise<string> =>
  (await pool.query("SELECT email FROM users WHERE id = $1", [userId])).rows[0].email;
const messageTo = async (userId: number | undefined) => {
  const address = await addressOf(userId);
  return sent.find(({ to }) => to === address);
};

/** Approved and sent to everyone the audience has at that moment. */
async function sendToAll(body?: string, audience = TO_ALL) {
  const { path, deliveryId } = await withApprovedEmail(
    () => ({ en: mail(body ? { body } : {}) }),
    audience,
  );
  const headers = asUser(await createSender());
  const { total } = (await call(headers, "GET", `${path}/recipients`)).json();
  const res = await send(headers, path, total);
  expect(res.statusCode, res.body).toBe(202);
  await dispatchCampaign();
  return { deliveryId, total };
}

describe("an email about the event (H15, H51, #1420)", () => {
  it("reaches everyone with access, also who never accepted or took consent back", async () => {
    const people = await withAccess(3);
    await agree([people[1] as number], false);
    const outsider = await createUser();
    const { deliveryId } = await sendToAll();
    for (const id of people) expect(await messageTo(id)).toBeDefined();
    expect(await messageTo(outsider)).toBeUndefined();
    const started = (await auditRows(deliveryId, "campaign_delivery")).find(
      ({ action }) => action === "send_started",
    );
    expect(started?.after).toMatchObject({ withoutConsent: true });
  });

  it("offers no way to unsubscribe from what is not promotional", async () => {
    const [person] = await withAccess(1);
    await sendToAll();
    const message = await messageTo(person);
    expect(message?.html).not.toContain("/unsubscribe");
    expect(message?.text).not.toContain("/unsubscribe");
    expect(message?.headers).not.toHaveProperty("List-Unsubscribe");
  });

  it("still leaves out who has no verified address", async () => {
    const people = await withAccess(2);
    await pool.query("UPDATE users SET email_verified = false WHERE id = $1", [people[0]]);
    await sendToAll();
    expect(await messageTo(people[0])).toBeUndefined();
    expect(await messageTo(people[1])).toBeDefined();
  });

  it("keeps needing consent when it is promotional", async () => {
    const people = await withAccess(2);
    await agree([people[0] as number]);
    const { purpose: _none, ...promotional } = TO_ALL;
    expect((await sendToAll(undefined, promotional)).total).toBe(1);
    expect((await messageTo(people[0]))?.html).toContain("/unsubscribe");
  });

  it("cannot go to past editions", async () => {
    const { headers, path } = await withEmail();
    const audience = { ...TO_ALL, include: [{ type: "checked_in", editions: ["e2025"] }] };
    const res = await call(headers, "PATCH", path, { basedOn: 2, audience });
    expect(res.statusCode).toBe(400);
  });
});

describe("the link to give a place back (H14, H15, #1420)", () => {
  const link = (applicationId: number) => `/my-applications/${applicationId}`;

  it("goes only to whoever has a place thanks to an application", async () => {
    const [confirmed, accepted, undisclosed, declined, byRole] = await withAccess(5);
    const applicationId = await form();
    await answer(confirmed as number, applicationId, "confirmed");
    await answer(accepted as number, applicationId, "accepted");
    await answer(undisclosed as number, applicationId, "accepted_internal");
    await answer(declined as number, applicationId, "declined");
    await sendToAll();
    for (const id of [confirmed, accepted]) {
      const message = await messageTo(id);
      expect(message?.html).toContain(link(applicationId));
      expect(message?.text).toContain(link(applicationId));
    }
    for (const id of [undisclosed, declined, byRole]) {
      const message = await messageTo(id);
      expect(message?.html).toBeDefined();
      expect(message?.html).not.toContain("/my-applications");
    }
  });

  it("goes to the list of applications for somebody with two places", async () => {
    const [person] = await withAccess(1);
    for (const name of ["Participants", "Mentors"]) {
      await answer(person as number, await form(name), "confirmed");
    }
    await sendToAll();
    expect((await messageTo(person))?.text).toMatch(/\/my-applications$/m);
  });

  it("is not there once the event has started, or when the text already has it", async () => {
    const [person] = await withAccess(1);
    await answer(person as number, await form(), "confirmed");
    const { config } = await import("../../src/config.js");
    await sendToAll(`[See my application](${config.WEB_URL}/my-applications)`);
    expect((await messageTo(person))?.text?.match(/\/my-applications/g)).toHaveLength(1);
    sent.length = 0;
    await pool.query(
      "UPDATE editions SET starts_at = now() - interval '1 hour' WHERE event_key = current_edition()",
    );
    await sendToAll();
    expect((await messageTo(person))?.html).not.toContain("/my-applications");
  });

  it("is in the preview of an email about the event, saved or not", async () => {
    const { headers, path, producer } = await withEmail(english);
    const shown = async (body = {}) => (await preview(headers, path, body)).json().html;
    expect(await shown()).not.toContain("/my-applications");
    expect(await shown({ placeLink: true })).toContain("/my-applications");
    const choose = (basedOn: number, audience: CampaignAudience) =>
      call(headers, "PATCH", path, { basedOn, audience });
    await choose(2, TO_ALL);
    expect(await shown()).toContain("/my-applications");
    const reviewer = await createRole([CAPABILITIES.APPLICATIONS_REVIEW]);
    await assignRole(producer, reviewer);
    const res = await choose(3, { ...TO_ALL, exclude: [{ type: "place" }] });
    expect(res.statusCode, res.body).toBe(200);
    expect(await shown()).not.toContain("/my-applications");
  });
});

describe("a reminder to give the place back (H15, #1420)", () => {
  const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, APPLICATIONS_REVIEW } = CAPABILITIES;
  const start = async (
    capabilities: Parameters<typeof createUserWithCapabilities>[0],
    body = {},
  ) => {
    const headers = asUser(await createUserWithCapabilities(capabilities));
    const { id } = await createCampaign(headers);
    const reminder = { kind: "email", name: "Reminder", startFrom: "place_reminder", ...body };
    return { headers, id, res: await call(headers, "POST", `/${id}/deliveries`, reminder) };
  };

  it("comes written in every language, for whoever has a place", async () => {
    await pool.query(
      `UPDATE editions SET name = 'HackTest', name_is_placeholder = false,
              starts_at = '2100-02-26T16:00:00Z' WHERE event_key = current_edition()`,
    );
    const { res } = await start([CAMPAIGNS_READ, CAMPAIGNS_WRITE, APPLICATIONS_REVIEW]);
    expect(res.statusCode, res.body).toBe(201);
    const { email, ...delivery } = res.json();
    expect(delivery).toMatchObject({
      ...{ status: "draft", revision: 1, problems: [] },
      audience: { include: [{ type: "place" }], purpose: "event" },
    });
    expect(email.es.body).toContain("26 de febrero");
    for (const language of ["es", "gl", "en"]) {
      expect(email[language].subject).toContain("HackTest");
      expect(JSON.stringify(email[language])).not.toMatch(/\{\{|mail\./);
    }
  });

  it("needs to see applications, and creates nothing without it", async () => {
    const { headers, id, res } = await start([CAMPAIGNS_READ, CAMPAIGNS_WRITE]);
    expect(res.statusCode).toBe(403);
    expect(reason(res)).toBe("campaign_audience_application_forbidden");
    expect((await call(headers, "GET", `/${id}/deliveries`)).json().total).toBe(0);
  });

  it("can be read before creating it", async () => {
    const headers = asUser(await createUserWithCapabilities([CAMPAIGNS_READ]));
    const path = "/email-starts/place_reminder/preview?language=gl";
    const res = await call(headers, "GET", path);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ language: "gl", images: [] });
    expect(res.json().html).not.toMatch(/\{\{|mail\./);
    const { rows } = await pool.query("SELECT 1 FROM campaign_deliveries");
    expect(rows).toHaveLength(0);
    expect((await call(asUser(await createUser()), "GET", path)).statusCode).toBe(403);
  });

  it("is not a post", async () => {
    const all = [CAMPAIGNS_READ, CAMPAIGNS_WRITE, APPLICATIONS_REVIEW];
    expect((await start(all, { kind: "social" })).res.statusCode).toBe(400);
  });

  it("reaches whoever has a place, confirmed or not, and nobody else", async () => {
    const people = await withAccess(3);
    const applicationId = await form();
    for (const [index, status] of ["confirmed", "accepted", "waitlist"].entries()) {
      await answer(people[index] as number, applicationId, status);
    }
    const reader = await createUserWithCapabilities([CAMPAIGNS_READ, APPLICATIONS_REVIEW]);
    const { campaignAudienceRecipients } = await import("../../src/modules/campaigns/audience.js");
    const { withTransaction } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(
      "INSERT INTO campaigns (name, created_by) VALUES ('News', $1) RETURNING id",
      [reader],
    );
    const audience = { ...TO_ALL, include: [{ type: "place" as const }] };
    const reached = await withTransaction(async (client) => {
      const ids: number[] = [];
      for await (const batch of campaignAudienceRecipients(client, rows[0].id, audience)) {
        ids.push(...batch.map(({ userId }) => userId));
      }
      return ids;
    });
    expect(reached).toEqual(people.slice(0, 2));
  });
});
