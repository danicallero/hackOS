import "./env.js";
import type { CampaignEmailContent } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { emailWorld, MENTORS, mail } from "./email-fixtures.js";
import { mp4 } from "./files.js";
import { auditRows, reason, whileCampaignIsLocked } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";

const getApp = useTestApp();
const world = emailWorld(getApp);
const { call, createCampaign, producerWithPiece, uploaded, create, approve, detail } = world;
const { save, withEmail, withApprovedEmail, preview } = world;

const problems = async (headers: Headers, path: string) => (await detail(headers, path)).problems;

describe("what an email delivery says (H52, #1420)", () => {
  it("keeps the content of each language and raises the revision once per save", async () => {
    const { producer, headers, path, deliveryId, content } = await withEmail();
    expect(await detail(headers, path)).toMatchObject({
      ...{ kind: "email", revision: 2, status: "draft", problems: [] },
      email: content,
    });
    const en = mail({ subject: "  Applications are open  ", preheader: "  ", format: "html" });
    const saved = await save(headers, path, { en }, 2);
    expect(saved.json()).toMatchObject({ revision: 3 });
    expect(saved.json().email).toEqual({
      ...content,
      en: { ...en, subject: "Applications are open", preheader: null },
    });
    const removed = await save(headers, path, { es: null, gl: null }, 3);
    expect(Object.keys(removed.json().email)).toEqual(["en"]);

    const audit = await auditRows(deliveryId, "campaign_delivery");
    expect(audit.slice(1)).toMatchObject([
      { actor_id: producer, changed_fields: ["email.es", "audience"] },
      { changed_fields: ["email.en"], after: { revision: 3 } },
      { changed_fields: ["email.es"], after: { revision: 4 } },
    ]);
    expect(JSON.stringify(audit)).not.toMatch(/Inscripciones|Applications|build/);
  });

  it("drops the approval when the content changes and keeps it when it does not", async () => {
    const { headers, path, content } = await withApprovedEmail();
    const same = await save(headers, path, { ...content, gl: null }, 3);
    expect(same.json()).toMatchObject({ status: "approved", revision: 3 });
    const changed = await save(headers, path, { es: mail() }, 3);
    expect(changed.json()).toMatchObject({ status: "draft", revision: 4, approval: null });
    const { rows } = await pool.query(
      "SELECT changed_fields FROM audit_log WHERE entity_type = 'campaign_delivery' ORDER BY id DESC LIMIT 1",
    );
    expect(rows[0].changed_fields).toEqual(["email.es", "status"]);
  });

  it.each([
    ["a header after a line break", { subject: "News\r\nBcc: everyone@example.com" }],
    ["a line break at the end", { subject: "News\n" }],
    ["a Unicode line separator", { subject: "News\u2028Bcc: x" }],
    ["a tab", { subject: "News\tnow" }],
    ["a subject that is too long", { subject: "x".repeat(151) }],
    ["a line break in the preheader", { preheader: "Soon\nBcc: x" }],
    ["a preheader that is too long", { preheader: "x".repeat(201) }],
    ["half an emoji", { subject: "News \ud83c" }],
    ["a null character in the body", { body: "a\0b" }],
    ["too much Markdown", { body: "x".repeat(20_001) }],
    ["another format", { format: "mjml" as never }],
  ] as [string, Partial<CampaignEmailContent>][])("refuses %s", async (_case, change) => {
    const { headers, path, content } = await withEmail();
    expect((await save(headers, path, { es: mail(change) }, 2)).statusCode).toBe(400);
    expect((await preview(headers, path, { content: mail(change) })).statusCode).toBe(400);
    expect(await detail(headers, path)).toMatchObject({ revision: 2, email: content });
  });

  it("does not exist in a social delivery", async () => {
    const { headers, id } = await producerWithPiece();
    const social = await create(headers, id, [], "social");
    expect(social).not.toHaveProperty("email");
    const path = `/${id}/deliveries/${social.id}`;
    for (const res of [
      await save(headers, path, { es: mail() }),
      await preview(headers, path, { content: mail() }),
    ]) {
      expect(res.statusCode).toBe(400);
      expect(reason(res)).toBe("campaign_delivery_not_email");
    }
    await expect(
      pool.query(
        `INSERT INTO campaign_delivery_emails (delivery_id, language, subject, format, body)
         VALUES ($1, 'es', 'News', 'html', 'x')`,
        [social.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("limits how often one person saves content, not other edits", async () => {
    const { headers, path, content } = await withEmail();
    for (let count = 1; count < 30; count += 1) {
      expect((await save(headers, path, content, 2)).statusCode).toBe(200);
    }
    expect((await save(headers, path, content, 2)).statusCode).toBe(429);
    const renamed = await call(headers, "PATCH", path, { basedOn: 2, name: "Renamed" });
    expect(renamed.statusCode).toBe(200);
  });
});

describe("approving an email (H52, H53, #1420)", () => {
  it("needs one whole language, and no language half written", async () => {
    const { headers, approverHeaders, id, path } = await withEmail(() => ({
      en: mail({ subject: " ", body: "" }),
      gl: mail({ body: " \n " }),
      es: mail({ body: "<script>alert(1)</script>", format: "html" }),
    }));
    const refused = await approve(approverHeaders, path, 2);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      code: "campaign_delivery_not_ready",
      problems: [
        { assetId: null, language: "en", reason: "subject_missing" },
        { assetId: null, language: "en", reason: "body_missing" },
        { assetId: null, language: "es", reason: "body_invalid" },
        { assetId: null, language: "gl", reason: "body_missing" },
      ],
    });
    await save(headers, path, { en: null, es: null, gl: null }, 2);
    expect(await problems(headers, path)).toEqual([{ assetId: null, reason: "empty" }]);

    const { id: textOnly } = await create(headers, id, [], "email");
    const textPath = `/${id}/deliveries/${textOnly}`;
    await save(headers, textPath, { gl: mail() }, 1, MENTORS);
    expect((await approve(approverHeaders, textPath, 2)).statusCode).toBe(200);
  });

  it("refuses an image that is not a file of the delivery", async () => {
    const { headers, id, path } = await withEmail();
    const loose = await uploaded(headers, id);
    let revision = 2;
    for (const [format, body] of [
      ["markdown", "Hi\n\n![Logo](https://tracker.example.com/open.gif)"],
      ["html", `<p>Hi</p><img alt="Logo" src="https://tracker.example.com/open.gif">`],
      ["markdown", `Hi\n\n![Poster](asset:${loose.id})`],
      ["html", `<p>Hi</p><img alt="Poster" src="/api/campaigns/${id}/assets/${loose.id}/file">`],
      ["html", `<p>Hi</p><img alt="Poster" src="data:image/png;base64,AAAA">`],
    ] as const) {
      const saved = await save(headers, path, { es: mail({ format, body }) }, revision);
      revision += 1;
      expect(saved.json().problems, body).toEqual([
        { assetId: null, language: "es", reason: "image_not_attached" },
      ]);
    }
    const { asset } = (await detail(headers, path)).items[0] ?? {};
    const attached = await call(headers, "PATCH", path, {
      basedOn: revision,
      items: [{ assetId: loose.id }, { assetId: asset?.id }],
      email: { es: mail({ body: `![Poster](asset:${loose.id})` }) },
    });
    expect(attached.json()).toMatchObject({ revision: revision + 1, problems: [] });
  });

  it("refuses an image without a description, which the email would leave out", async () => {
    const { headers, approverHeaders, path } = await withEmail();
    const [item] = (await detail(headers, path)).items;
    const reference = `asset:${item?.asset.id}`;
    let revision = 2;
    for (const [format, body, reasons] of [
      ["markdown", `Hi\n\n![](${reference})`, ["image_without_alt"]],
      ["html", `<p>Hi</p><img src="${reference}">`, ["image_without_alt"]],
      ["html", `<p>Hi</p><img src="${reference}" alt=" ">`, ["image_without_alt"]],
      [
        "markdown",
        `Hi\n\n![](${reference})\n\n![Logo](https://tracker.example.com/open.gif)`,
        ["image_not_attached", "image_without_alt"],
      ],
    ] as const) {
      const saved = await save(headers, path, { es: mail({ format, body }) }, revision);
      revision += 1;
      const expected = reasons.map((reason) => ({ assetId: null, language: "es", reason }));
      expect(saved.json().problems, body).toEqual(expected);
      const refused = await approve(approverHeaders, path, revision);
      expect(refused.json().error.details.code, body).toBe("campaign_delivery_not_ready");
    }
    const described = await save(
      headers,
      path,
      { es: mail({ body: `![Poster](${reference})` }) },
      revision,
    );
    expect(described.json().problems).toEqual([]);
  });

  it("refuses a file that some mail clients cannot show", async () => {
    const { headers, id, path } = await withEmail();
    const webp = await sharp(Buffer.alloc(300, 9), { raw: { width: 10, height: 10, channels: 3 } })
      .webp()
      .toBuffer();
    const files = [
      await uploaded(headers, id, { bytes: mp4() }),
      await uploaded(headers, id, { bytes: webp }),
    ];
    const edited = await call(headers, "PATCH", path, {
      basedOn: 2,
      items: files.map((file) => ({ assetId: file.id })),
      email: { es: mail() },
    });
    expect(edited.json().problems).toEqual(
      files.map((file) => ({ assetId: file.id, reason: "unsupported_in_email" })),
    );
  });

  it("checks the content again right before it goes out", async () => {
    const { lockDeliveryToSend } = await import("../../src/modules/campaigns/deliveries.js");
    const { deliveryId, content } = await withApprovedEmail();
    const sent = await withTransaction((client) => lockDeliveryToSend(client, deliveryId));
    expect(sent.email).toEqual(content);
    // As if the reader of the body had become stricter since the approval.
    const outcome = withTransaction(async (client) => {
      await client.query("ALTER TABLE campaign_delivery_emails DISABLE TRIGGER USER");
      await client.query("UPDATE campaign_delivery_emails SET body = '<hr>'");
      await lockDeliveryToSend(client, deliveryId);
    });
    await expect(outcome).rejects.toMatchObject({
      details: { problems: [{ assetId: null, language: "es", reason: "body_invalid" }] },
    });
  });

  it("never approves content nobody saw, and one of two saves wins", async () => {
    const { headers, approverHeaders, id, path } = await withEmail();
    const [saved, approved] = await whileCampaignIsLocked(id, 2, () =>
      Promise.all([save(headers, path, { es: mail() }, 2), approve(approverHeaders, path, 2)]),
    );
    expect([saved.statusCode, approved.statusCode].sort((a, b) => a - b)).toEqual([200, 409]);

    const { revision } = await detail(headers, path);
    const saves = await whileCampaignIsLocked(id, 2, () =>
      Promise.all(
        ["A", "B"].map((subject) => save(headers, path, { es: mail({ subject }) }, revision)),
      ),
    );
    const winner = saves.find(({ statusCode }) => statusCode === 200);
    expect(saves.map(({ statusCode }) => statusCode).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await detail(headers, path)).toEqual(winner?.json());
  });

  it("does not let SQL change what was approved or canceled, nor add a line to a header", async () => {
    const { headers, path, deliveryId } = await withApprovedEmail();
    const insert = `INSERT INTO campaign_delivery_emails (delivery_id, language, subject, format, body)
      VALUES ($1, $2, $3, 'html', 'x')`;
    const refused = async (code: string, sql: string, ...values: unknown[]) =>
      expect(pool.query(sql, values), sql).rejects.toMatchObject({ code });
    await refused("55006", "UPDATE campaign_delivery_emails SET subject = 'x'");
    await refused("55006", "UPDATE campaign_delivery_emails SET body = 'x'");
    await refused("55006", "DELETE FROM campaign_delivery_emails");
    await refused("55006", insert, deliveryId, "en", "News");
    await call(headers, "POST", `${path}/withdraw-approval`);
    await call(headers, "POST", `${path}/cancel`);
    await refused("55006", insert, deliveryId, "en", "News");
    const late = await save(headers, path, { en: mail() }, 4);
    expect(reason(late)).toBe("campaign_delivery_canceled");

    const draft = await withEmail();
    await refused("23514", insert, draft.deliveryId, "en", "News\nBcc: x");
    await refused("23514", insert, draft.deliveryId, "fr", "News");
  });
});

describe("email content out of reach (H54, #1420)", () => {
  it("is not found from another campaign or edition, and freezes with its edition", async () => {
    const { admin } = await setup();
    const old = scoped(admin, "old");
    const { id } = await createCampaign(old);
    const { id: deliveryId } = await create(old, id, [], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    expect((await save(old, path, { es: mail() })).statusCode).toBe(200);
    // Written from the current edition, it still belongs to the edition of its delivery.
    await pool.query(
      `INSERT INTO campaign_delivery_emails (delivery_id, language, subject, format, body)
       VALUES ($1, 'en', 'News', 'html', 'x')`,
      [deliveryId],
    );
    const { rows } = await pool.query("SELECT event_key FROM campaign_delivery_emails");
    expect(rows).toEqual([{ event_key: "old" }, { event_key: "old" }]);

    const sibling = await createCampaign(old, "Another campaign");
    const elsewhere = `/${sibling.id}/deliveries/${deliveryId}`;
    for (const [headers, place, code] of [
      [old, elsewhere, "campaign_delivery_not_found"],
      [scoped(admin), path, "campaign_not_found"],
    ] as const) {
      for (const res of [
        await save(headers, place, { es: mail() }, 2),
        await preview(headers, place),
      ]) {
        expect(res.statusCode).toBe(404);
        expect(reason(res)).toBe(code);
      }
    }
    await closeOld();
    await expect(pool.query("DELETE FROM campaign_delivery_emails")).rejects.toMatchObject({
      code: "HKE01",
    });
  });

  it("is read-only in an archived campaign", async () => {
    const { headers, id, path, content } = await withEmail();
    await call(headers, "POST", `/${id}/archive`);
    expect(reason(await save(headers, path, { es: mail() }, 2))).toBe("campaign_archived");
    expect((await detail(headers, path)).email).toEqual(content);
    expect((await preview(headers, path)).statusCode).toBe(200);
  });

  it("stays on its side of the review accounts and goes with their campaign", async () => {
    const { headers, id, path } = await withEmail();
    const reviewer = asUser(
      await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]),
    );
    await pool.query(
      `UPDATE users SET is_test_account = true WHERE id = (SELECT max(id) FROM users)`,
    );
    expect((await save(reviewer, path, { es: mail() }, 2)).statusCode).toBe(404);
    expect((await preview(reviewer, path, { content: mail() })).statusCode).toBe(404);
    expect((await detail(headers, path)).revision).toBe(2);
    await pool.query("DELETE FROM campaigns WHERE id = $1", [id]);
    expect((await pool.query("SELECT 1 FROM campaign_delivery_emails")).rowCount).toBe(0);
  });
});
