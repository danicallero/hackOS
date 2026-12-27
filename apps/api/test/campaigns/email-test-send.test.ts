import "./env.js";
import type { CampaignEmail } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { notify } from "../../src/modules/notifications/service.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { emailWorld, mail } from "./email-fixtures.js";
import { mp4, png } from "./files.js";
import { auditRows, createEditor, reason, whileCampaignIsLocked } from "./fixtures.js";
import { dispatch, dispatchTests, fakeRelay, makeMailDue, outbox } from "./mail-fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { nameTeam, winnerWorld } from "./winner-fixtures.js";

const getApp = useTestApp();
const world = emailWorld(getApp);
const { call, createCampaign, producerWithPiece, uploaded, rendered, create, detail } = world;
const { save, withEmail, withApprovedEmail } = world;
const { winner, winnersPiece } = winnerWorld(world);
const relay = fakeRelay();

const addressOf = async (userId: number): Promise<string> =>
  (await pool.query("SELECT email FROM users WHERE id = $1", [userId])).rows[0].email;

const createReader = () => createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]);

const request = (
  headers: Headers,
  path: string,
  to: string[],
  languages: string[] = ["es"],
  key?: string,
) =>
  call({ ...headers, ...(key && { "idempotency-key": key }) }, "POST", `${path}/email-test`, {
    ...{ to, languages },
  });

/** A draft and the address of whoever wrote it. */
async function withTester(email?: (assetId: number) => CampaignEmail) {
  const context = await withEmail(email);
  const own = await addressOf(context.producer);
  const test = (to = [own], languages?: string[], key?: string) =>
    request(context.headers, context.path, to, languages, key);
  return { ...context, own, test };
}

async function accepted(response: ReturnType<typeof request>) {
  const res = await response;
  expect(res.statusCode, res.body).toBe(202);
  return res.json();
}

async function refused(response: ReturnType<typeof request>, status: number, code: string) {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  expect(reason(res)).toBe(code);
  expect(await outbox()).toEqual([]);
  return res.json().error.details;
}

const hideNames = () => pool.query("UPDATE user_public_profiles SET directory_visible = false");

const lastRow = async () => (await outbox()).at(-1);

describe("a test of a campaign email (H52, #1420)", () => {
  it("sends a draft with its images inside and changes nothing in the delivery", async () => {
    const { headers, path, file, own, test, producer, deliveryId, id } = await withTester();
    const before = await detail(headers, path);
    expect(await accepted(test())).toEqual({ revision: 2, messages: 1 });
    expect(relay.sent).toEqual([]);
    expect(await dispatchTests()).toMatchObject({ claimed: 1, sent: 1 });

    const [message] = relay.sent;
    expect(message).toMatchObject({ to: own, subject: "[Prueba] Inscripciones abiertas" });
    const cid = `campaign-image-${file.id}@hackos`;
    expect(message?.html).toContain(`src="cid:${cid}"`);
    expect(message?.html).not.toContain("/api/public/campaign-images/");
    expect(message?.attachments).toEqual([
      { filename: "image.png", contentType: "image/png", cid, content: await png() },
    ]);
    expect(message?.text).toContain("[Cartel]");

    expect(await detail(headers, path)).toEqual(before);
    const audit = (await auditRows(deliveryId, "campaign_delivery")).at(-1);
    expect(audit).toMatchObject({
      ...{ actor_id: producer, action: "test_requested" },
      after: { campaignId: id, revision: 2, recipients: 1, queued: 1 },
    });
    expect(JSON.stringify([audit, await outbox()])).not.toMatch(/@|Inscripciones|Hola/);
  });

  it("keeps the approval of an approved email", async () => {
    const { headers, path, producer } = await withApprovedEmail();
    const before = await detail(headers, path);
    await accepted(request(headers, path, [await addressOf(producer)]));
    await dispatchTests();
    expect(relay.sent).toHaveLength(1);
    expect(await detail(headers, path)).toEqual(before);
    expect(before.status).toBe("approved");
  });

  it("marks the subject in the language of the email, whatever it says", async () => {
    const subject = "$t(mail.unsubscribe) {{subject}} $& $1";
    const { test } = await withTester(() => ({
      es: mail({ subject }),
      gl: mail({ subject }),
      en: mail({ subject: "" }),
    }));
    expect(await accepted(test(undefined, ["en", "gl", "es"]))).toMatchObject({
      messages: 3,
    });
    await dispatchTests();
    expect(relay.sent.map((message) => message.subject).sort()).toEqual([
      `[Proba] ${subject}`,
      `[Prueba] ${subject}`,
      "[Test]",
    ]);
  });

  it("leaves from the notices sender with no way to unsubscribe", async () => {
    const { test } = await withTester();
    await accepted(test());
    await dispatchTests();
    const { config } = await import("../../src/config.js");
    const [message] = relay.sent;
    expect(message?.from).toBe(`${config.MAIL_FROM_NAME} <${config.MAIL_FROM_ADDRESS}>`);
    expect(Object.keys(message?.headers ?? {}).join()).not.toMatch(/unsubscribe/i);
    expect(`${message?.html}${message?.text}`).not.toMatch(/unsubscribe|dejar de recibir/i);
    const { rows } = await pool.query("SELECT 1 FROM notification_preferences");
    expect(rows).toEqual([]);
  });

  it("sends only the images that a language shows", async () => {
    const { headers, id, path, test, file } = await withTester();
    const other = await uploaded(headers, id);
    const items = [{ assetId: file.id }, { assetId: other.id }];
    const email = { gl: mail({ body: `![Un](asset:${other.id}) ![Outra](asset:${other.id})` }) };
    const saved = await call(headers, "PATCH", path, { basedOn: 2, items, email });
    expect(saved.statusCode, saved.body).toBe(200);
    await accepted(test(undefined, ["gl"]));
    await dispatchTests();
    expect(relay.sent[0]?.attachments?.map(({ cid }) => cid)).toEqual([
      `campaign-image-${other.id}@hackos`,
    ]);
    expect(relay.sent[0]?.html).not.toContain("campaign-images/");
  });
});

describe("what can be tested (H18, H60, #1420)", () => {
  it("sends an email with problems that only matter to the audience", async () => {
    const { headers, id, path, test, file } = await withTester((assetId) => ({
      es: mail({ subject: "", body: `Hola\n\n![A](asset:${assetId})\n\n![B](asset:999999)` }),
      gl: mail({ body: "" }),
    }));
    const video = await uploaded(headers, id, { bytes: mp4(), fileName: "a.mp4" });
    const items = [{ assetId: file.id }, { assetId: video.id }];
    await call(headers, "PATCH", path, { basedOn: 2, items });
    await call(headers, "POST", `/${id}/assets/${file.id}/archive`);
    const { problems } = await detail(headers, path);
    expect(problems.map((problem) => problem.reason).sort()).toEqual([
      ...["body_missing", "file_archived", "image_not_attached"],
      ...["subject_missing", "unsupported_in_email"],
    ]);
    await accepted(test());
    await dispatchTests();
    expect(relay.sent[0]).toMatchObject({ subject: "[Prueba]" });
    expect(relay.sent[0]?.attachments).toHaveLength(1);
  });

  it.each([
    ["is not written", undefined, "empty"],
    ["has no body", mail({ body: " " }), "body_missing"],
    [
      "has nothing left to send",
      mail({ body: "<script>x</script>", format: "html" }),
      "body_invalid",
    ],
  ] as const)("refuses a language that %s", async (_case, gl, expected) => {
    const { test } = await withTester(() => ({ es: mail(), ...(gl && { gl }) }));
    const details = await refused(
      test(undefined, ["es", "gl"]),
      409,
      "campaign_delivery_not_ready",
    );
    expect(details.problems).toEqual([{ assetId: null, language: "gl", reason: expected }]);
  });

  /** The email of a draft that shows a result nobody has announced, and a name its owner shows. */
  async function withResult() {
    const context = await winner();
    await nameTeam(context.memberIds);
    const { headers, id, producer } = context;
    const winners = await winnersPiece(headers, id, { members: "Ana" });
    const made = await rendered(headers, id, winners);
    const { id: deliveryId } = await create(headers, id, [made], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    const email = { es: mail({ body: `Hola\n\n![A](asset:${made})` }), en: mail() };
    expect((await save(headers, path, email)).statusCode).toBe(200);
    const to = [await addressOf(producer)];
    return { made, test: (language: string) => request(headers, path, to, [language]) };
  }

  it("shows the team a result before it is public", async () => {
    const { test } = await withResult();
    await accepted(test("es"));
    expect(await dispatchTests()).toMatchObject({ sent: 1 });
    expect(relay.sent).toMatchObject([{ attachments: [{ filename: "image.png" }] }]);
  });

  it("does not show a name its owner hides, only the text without it", async () => {
    const { made, test } = await withResult();
    await hideNames();
    const details = await refused(test("es"), 409, "campaign_delivery_not_ready");
    expect(details.problems).toContainEqual({ assetId: made, reason: "name_not_public" });
    await accepted(test("en"));
    await dispatchTests();
    expect(relay.sent).toMatchObject([{ attachments: [] }]);
  });

  it("does not show a file that nobody can trace to its version", async () => {
    const { made, test } = await withResult();
    await pool.query("UPDATE campaign_renders SET asset_id = NULL");
    const details = await refused(test("es"), 409, "campaign_delivery_not_ready");
    expect(details.problems).toEqual([{ assetId: made, reason: "source_unknown" }]);
  });

  it("does not send a name that was hidden while the test was waiting", async () => {
    const { test } = await withResult();
    await accepted(test("es"));
    await hideNames();
    expect(await dispatchTests()).toMatchObject({ superseded: 1, sent: 0 });
    expect(relay.sent).toEqual([]);
  });

  it("refuses images that are too heavy together", async () => {
    const { test } = await withTester();
    await pool.query("UPDATE campaign_assets SET size_bytes = 10 * 1024 * 1024 + 1");
    const details = await refused(test(), 409, "campaign_email_test_too_heavy");
    expect(details.maxMb).toBe(10);
    await pool.query("UPDATE campaign_assets SET size_bytes = 10 * 1024 * 1024");
    await accepted(test());
  });

  it("refuses a social delivery and a canceled one", async () => {
    const { headers, id, path, own, test } = await withTester();
    const social = await create(headers, id, [], "social");
    const socialPath = `/${id}/deliveries/${social.id}`;
    await refused(request(headers, socialPath, [own]), 400, "campaign_delivery_not_email");
    await call(headers, "POST", `${path}/cancel`);
    await refused(test(), 409, "campaign_delivery_canceled");
  });
});

describe("who can receive a test (H54, #1420)", () => {
  it("reaches the team once each, whatever the case or the repeats", async () => {
    const { own, test } = await withTester();
    const reader = await addressOf(await createReader());
    const admin = await addressOf(await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]));
    const to = [own, reader.toUpperCase(), ` ${reader} `, admin];
    expect(await accepted(test(to))).toMatchObject({ messages: 3 });
    await dispatchTests();
    expect(relay.sent.map((message) => message.to).sort()).toEqual([own, reader, admin].sort());
  });

  it.each([
    ["has no account", async () => "stranger@example.com"],
    [
      "cannot read campaigns",
      async () => addressOf(await createUserWithCapabilities([CAPABILITIES.USERS_READ])),
    ],
    [
      "has not verified the address",
      async () => {
        const reader = await createReader();
        await pool.query("UPDATE users SET email_verified = false WHERE id = $1", [reader]);
        return addressOf(reader);
      },
    ],
    [
      "is leaving",
      async () => {
        const reader = await createReader();
        await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [
          reader,
        ]);
        return addressOf(reader);
      },
    ],
    [
      "is a review account",
      async () => {
        const reader = await createReader();
        await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reader]);
        return addressOf(reader);
      },
    ],
  ] as [
    string,
    () => Promise<string>,
  ][])("sends nothing to anyone when one of them %s, and keeps no address", async (_case, someone) => {
    const { own, test } = await withTester();
    const address = await someone();
    const code = "campaign_email_test_recipient_refused";
    const details = await refused(test([own, address], ["es"], "with-key"), 400, code);
    expect(details).toEqual({ code, refused: [1] });
    const { rows } = await pool.query("SELECT * FROM idempotency_keys WHERE key = 'with-key'");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(address);
  });

  it("does not reach someone who stopped being in the team while it was waiting", async () => {
    const { test } = await withTester();
    const reader = await createReader();
    await accepted(test([await addressOf(reader)]));
    await pool.query("DELETE FROM user_roles WHERE user_id = $1", [reader]);
    expect(await dispatchTests()).toMatchObject({ superseded: 1 });
    expect(relay.sent).toEqual([]);
  });

  it("keeps review accounts among themselves", async () => {
    const { own, headers, path } = await withTester();
    const reviewer = await createEditor();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    const theirs = asUser(reviewer);
    await refused(request(theirs, path, [own]), 404, "campaign_not_found");
    const { id } = await createCampaign(theirs);
    const { id: deliveryId } = await create(theirs, id, [], "email");
    const theirPath = `/${id}/deliveries/${deliveryId}`;
    await save(theirs, theirPath, { es: mail() });
    const code = "campaign_email_test_recipient_refused";
    await refused(request(theirs, theirPath, [own]), 400, code);
    await refused(request(headers, theirPath, [own]), 404, "campaign_not_found");
    await accepted(request(theirs, theirPath, [await addressOf(reviewer)]));
  });

  it("needs permission to edit campaigns and a list of one to five addresses", async () => {
    const { own, path, test } = await withTester();
    const reader = asUser(await createReader());
    expect((await request(reader, path, [own])).statusCode).toBe(403);
    expect((await request({}, path, [own])).statusCode).toBe(401);
    for (const to of [
      [],
      Array(6).fill(own),
      ["not an address"],
      [`${own}\r\nBcc: x@example.com`],
    ]) {
      expect((await test(to)).statusCode).toBe(400);
    }
    expect((await test([own], [])).statusCode).toBe(400);
    expect(await outbox()).toEqual([]);
  });
});

describe("tests that repeat, fail or cross with a change (#1420)", () => {
  it("leaves the account and event messages their own queue", async () => {
    const { test, producer } = await withTester();
    await accepted(test());
    await withTransaction((client) =>
      notify(client, {
        ...{ userId: producer, category: "schedule", channels: ["in_app" as const] },
        payload: { title: "Taller", body: "Empieza ya" },
      }),
    );
    expect(await dispatch()).toMatchObject({ claimed: 1, sent: 1 });
    expect(relay.sent).toEqual([]);
    expect(await dispatchTests()).toMatchObject({ claimed: 1, sent: 1 });
    expect(relay.sent).toHaveLength(1);
  });

  it("sends once when the request is repeated", async () => {
    const { test, own } = await withTester();
    const first = await accepted(test([own], ["es"], "same"));
    const again = await test([own], ["es"], "same");
    expect(again.headers["idempotency-replayed"]).toBe("true");
    expect(again.json()).toEqual(first);
    const together = await Promise.all([test([own], ["es"], "pair"), test([own], ["es"], "pair")]);
    expect(together.some((res) => res.statusCode === 202)).toBe(true);
    expect(await outbox()).toHaveLength(2);
  });

  it("tries again when the relay or the storage fails, and then sends it once", async () => {
    const { test, id } = await withTester();
    await accepted(test());
    relay.fail("relay down");
    expect(await dispatchTests()).toMatchObject({ failed: 1 });
    expect(await lastRow()).toMatchObject({ status: "queued", last_error: "relay down" });
    await makeMailDue();
    expect(await dispatchTests()).toMatchObject({ sent: 1 });
    await makeMailDue();
    expect(await dispatchTests()).toMatchObject({ claimed: 0 });
    expect(relay.sent).toHaveLength(1);

    await accepted(test());
    const { deletePrefix } = await import("../../src/lib/storage.js");
    await deletePrefix(`campaigns/${id}/`);
    expect(await dispatchTests()).toMatchObject({ superseded: 1 });
    expect(relay.sent).toHaveLength(1);
  });

  it("sends what is saved when it leaves, and nothing once it is canceled or archived", async () => {
    const { headers, id, path, test } = await withTester();
    await accepted(test());
    await save(headers, path, { es: mail({ subject: "Otro asunto" }) }, 2);
    await dispatchTests();
    expect(relay.sent.map((message) => message.subject)).toEqual(["[Prueba] Otro asunto"]);

    await accepted(test());
    await call(headers, "POST", `/${id}/archive`);
    expect(await dispatchTests()).toMatchObject({ superseded: 1 });
    await call(headers, "POST", `/${id}/restore`);
    await accepted(test());
    await call(headers, "POST", `${path}/cancel`);
    expect(await dispatchTests()).toMatchObject({ superseded: 1 });
    expect(relay.sent).toHaveLength(1);
  });

  it("never queues a test of a campaign archived at the same time", async () => {
    const { headers, id, test } = await withTester();
    const [archived, tested] = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([call(headers, "POST", `/${id}/archive`), test()]),
    );
    expect(archived.statusCode).toBe(200);
    expect(await outbox()).toHaveLength(tested.statusCode === 202 ? 1 : 0);
    expect([202, 409]).toContain(tested.statusCode);
    await dispatchTests();
    expect(relay.sent).toEqual([]);
    expect(reason(await test())).toBe("campaign_archived");
  });

  it("limits the tests of a person, and what is refused counts", async () => {
    const { own, test } = await withTester();
    for (let count = 0; count < 5; count += 1) await accepted(test());
    for (let count = 0; count < 5; count += 1) {
      expect((await test(["stranger@example.com"])).statusCode).toBe(400);
    }
    const limited = await test([own], ["es"], "limited");
    expect(limited.statusCode).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(await outbox()).toHaveLength(5);
  });

  it("limits the tests of a campaign between all its people", async () => {
    const { path, own, id } = await withTester();
    const { consumeRateLimit } = await import("../../src/lib/rate-limit.js");
    const rule = { windowSeconds: 3600, max: 30 };
    for (let count = 0; count < 29; count += 1) {
      await consumeRateLimit("campaign-email-test-campaign", String(id), rule);
    }
    await accepted(request(asUser(await createEditor()), path, [own]));
    const limited = await request(asUser(await createEditor()), path, [own]);
    expect(limited.statusCode).toBe(429);
    expect(await outbox()).toHaveLength(1);
  });
});

describe("tests and editions (#1420)", () => {
  it("belongs to its edition and stops when it closes", async () => {
    const { admin } = await setup();
    const inOld = scoped(admin, "old");
    const { id } = await createCampaign(inOld);
    const { id: deliveryId } = await create(inOld, id, [], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    await save(inOld, path, { es: mail() });
    const own = await addressOf(admin);
    await refused(request(scoped(admin), path, [own]), 404, "campaign_not_found");
    await accepted(request(inOld, path, [own]));
    await dispatchTests();
    expect(relay.sent).toHaveLength(1);

    await accepted(request(inOld, path, [own]));
    await closeOld();
    expect(await dispatchTests()).toMatchObject({ superseded: 1 });
    expect(relay.sent).toHaveLength(1);
    const closed = await request(inOld, path, [own]);
    expect(closed.json()).toMatchObject({ error: { code: "edition_closed" } });
    expect(await outbox()).toHaveLength(2);
  });

  it("does not reach someone whose permission is of another edition", async () => {
    const { admin } = await setup();
    const reader = await createReader();
    await pool.query("UPDATE user_roles SET event_key = 'e2' WHERE user_id = $1", [reader]);
    const headers = scoped(admin);
    const { id } = await createCampaign(headers);
    const { id: deliveryId } = await create(headers, id, [], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    await save(headers, path, { es: mail() });
    const code = "campaign_email_test_recipient_refused";
    await refused(request(headers, path, [await addressOf(reader)]), 400, code);
  });
});

it("shows a photo with its own type", async () => {
  const { headers, id } = await producerWithPiece();
  const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } })
    .jpeg()
    .toBuffer();
  const photo = await uploaded(headers, id, { bytes, fileName: "private name.jpg" });
  const { id: deliveryId } = await create(headers, id, [photo.id], "email");
  const path = `/${id}/deliveries/${deliveryId}`;
  await save(headers, path, { en: mail({ body: `![Photo](asset:${photo.id})` }) });
  const reader = await addressOf(await createReader());
  await accepted(request(headers, path, [reader], ["en"]));
  await dispatchTests();
  expect(relay.sent[0]?.attachments).toMatchObject([
    { filename: "image.jpg", contentType: "image/jpeg", content: bytes },
  ]);
});
