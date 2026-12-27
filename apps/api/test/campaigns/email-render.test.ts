import "./env.js";
import type { CampaignEmailPreview } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { closeOld, scoped, setup } from "../edition-fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { emailWorld, MENTORS, mail } from "./email-fixtures.js";
import { png } from "./files.js";
import { reason } from "./fixtures.js";
import { nameTeam, publishWinners, winnerWorld } from "./winner-fixtures.js";

const getApp = useTestApp();
const world = emailWorld(getApp);
const { call, uploaded, rendered, create, createApprover, approve, detail } = world;
const { save, withEmail, withApprovedEmail, preview, open } = world;
const { winner, winnersPiece } = winnerWorld(world);

const lazyRender = () => import("../../src/modules/campaigns/email-render.js");

async function sent(deliveryId: number) {
  const { lockDeliveryToSend } = await import("../../src/modules/campaigns/deliveries.js");
  return withTransaction((client) => lockDeliveryToSend(client, deliveryId));
}

const HOSTILE = `<p onclick="steal()">Hello <b>all</b></p>
  <script>steal()</script><style>body{display:none}</style><iframe src="https://evil.example.com"></iframe>
  <img src="x" onerror="steal()" alt="x"><a href="javascript:steal()">Click</a>
  <form action="https://evil.example.com"><input name="password"></form>`;

describe("what each person receives (H52, #1420)", () => {
  it("sends the whole email in the person's language, or else English, Spanish or Galician", async () => {
    const { emailFor } = await lazyRender();
    const { deliveryId } = await withApprovedEmail(() => ({
      es: mail({ subject: "Asunto" }),
      gl: mail({ subject: "Asunto galego" }),
    }));
    const delivery = await sent(deliveryId);
    const received = (["es", "gl", "en"] as const).map((language) => {
      const email = emailFor(delivery, language);
      expect(email.html).toContain(`<html lang="${email.language}">`);
      return [email.language, email.subject];
    });
    expect(received).toEqual([
      ["es", "Asunto"],
      ["gl", "Asunto galego"],
      ["es", "Asunto"],
    ]);
    const { gl, es } = delivery.email ?? {};
    expect(emailFor({ ...delivery, email: { es, en: mail() } }, "gl").language).toBe("en");
    expect(emailFor({ ...delivery, email: { gl } }, "en").language).toBe("gl");
  });

  it("adds what is only of one person without touching the rest", async () => {
    const { emailFor } = await lazyRender();
    const { deliveryId } = await withApprovedEmail(() => ({ en: mail({ body: "Come." }) }));
    const delivery = await sent(deliveryId);
    const common = emailFor(delivery, "en");
    expect(common.text).toMatch(/^Come\.\n\nIf you were not expecting this email/);
    const url = "https://hackos.example.com/unsubscribe#token=1.a&b";
    const personal = emailFor(delivery, "en", {
      greeting: "Hi <b>Noa</b>\r\nX,",
      unsubscribeUrl: url,
    });
    expect(personal.text).toBe(
      `Hi <b>Noa</b> X,\n\n${common.text.replace("Come.", `Come.\n\nStop receiving promotional email: ${url}`)}`,
    );
    expect(personal.html).toContain("Hi &lt;b&gt;Noa&lt;/b&gt; X,</p>");
    expect(personal.html).toContain(`href="${url.replace("&", "&amp;")}"`);
    expect(common.html).not.toContain("unsubscribe");
  });
});

describe("the preview of an email (H52, #1420)", () => {
  it("is what will be sent, and tells which address belongs to each image", async () => {
    const { emailFor } = await lazyRender();
    const { headers, path, file, deliveryId } = await withApprovedEmail();
    const res = await preview(headers, path);
    expect(res.statusCode, res.body).toBe(200);
    const { images, ...email } = res.json() as CampaignEmailPreview;
    expect(email).toEqual(emailFor(await sent(deliveryId), "es"));
    expect(images).toEqual([{ assetId: file.id, url: expect.stringMatching(/^http/) }]);
    expect(email.html).toContain(`<img src="${images[0]?.url}" alt="Cartel"`);
    expect((await preview(headers, path, { language: "gl" })).json().language).toBe("es");
    // The web shows one color scheme at a time by replacing these two.
    expect(email.html).toContain("@media (prefers-color-scheme: dark)");
    expect(email.html).toContain("color-scheme: light dark;");
  });

  it("shows an edit without saving it", async () => {
    const { headers, id, path, content } = await withEmail();
    const added = await uploaded(headers, id, { bytes: await png(9, 9) });
    const res = await preview(headers, path, {
      language: "en",
      content: mail({ preheader: "Soon", body: `![New](asset:${added.id})` }),
      items: [{ assetId: added.id }],
    });
    expect(res.json()).toMatchObject({
      ...{ language: "en", subject: "Applications are open", warnings: [] },
      images: [{ assetId: added.id }],
    });
    expect(res.json().html).toContain(res.json().images[0].url);
    expect(res.json().html).toContain(">Soon</div>");
    expect(await detail(headers, path)).toMatchObject({ revision: 2, email: content });
    const unknown = await preview(headers, path, { items: [{ assetId: added.id + 1 }] });
    expect(reason(unknown)).toBe("campaign_asset_not_found");
  });

  it("leaves nothing hostile in the page and says what it left out", async () => {
    const { headers, path } = await withEmail();
    const body = `${HOSTILE}<img alt="Pixel" src="https://evil.example.com/open.gif">`;
    const { html, text, warnings } = (
      await preview(headers, path, { content: mail({ format: "html", body, subject: "<script>" }) })
    ).json() as CampaignEmailPreview;
    expect(html).not.toMatch(/<script|<iframe|<form|<input|onerror|onclick|javascript:|evil/i);
    expect(html).toContain("&lt;script&gt;");
    expect(text).not.toMatch(/steal|evil/);
    expect(warnings).toContainEqual({
      ...{ code: "image_address_unsupported", count: 1 },
      detail: "https://evil.example.com/open.gif",
    });
  });

  it("says why a body cannot be read, and that there is nothing to show", async () => {
    const { headers, path } = await withEmail();
    const nested = "<div>".repeat(200);
    for (const [body, code] of [
      ["", "email_content_empty"],
      [nested, "email_content_too_complex"],
      [`<p>${"x".repeat(60_000)}</p>`, "email_content_too_long"],
    ]) {
      const refused = await preview(headers, path, { content: mail({ format: "html", body }) });
      expect(refused.statusCode).toBe(400);
      expect(reason(refused)).toBe(code);
    }
    await save(headers, path, { es: null }, 2);
    expect(reason(await preview(headers, path))).toBe("campaign_delivery_not_ready");
  });

  it("needs campaigns:read and has a limit per person", async () => {
    const { headers, path } = await withEmail();
    const writer = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]));
    expect((await preview({}, path)).statusCode).toBe(401);
    expect((await preview(writer, path)).statusCode).toBe(403);
    for (let count = 0; count < 30; count += 1) {
      expect((await preview(headers, path)).statusCode).toBe(200);
    }
    expect((await preview(headers, path)).statusCode).toBe(429);
  });
});

describe("the images of an email (H18, H60, #1420)", () => {
  /** An approved email and the address its image has in the page. */
  async function withImage() {
    const context = await withApprovedEmail();
    const { html } = (await preview(context.headers, context.path)).json();
    const url = /<img src="([^"]*campaign-images[^"]*)"/.exec(html)?.[1] as string;
    return { ...context, url };
  }

  const expectHidden = async (url: string) => {
    const res = await open(url);
    expect(res.statusCode, url).toBe(404);
    expect(res.json().error).toMatchObject({
      message: "Image not found",
      details: { code: "campaign_asset_not_found" },
    });
  };

  it("load without a session, as a file that never runs and without its name", async () => {
    const { url } = await withImage();
    const res = await open(url);
    expect(res.statusCode).toBe(200);
    expect(res.rawPayload.equals(await png())).toBe(true);
    expect(res.headers).toMatchObject({
      "content-type": "image/png",
      "content-disposition": expect.stringContaining("image.png"),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
    expect(JSON.stringify(res.headers)).not.toContain("poster");
  });

  it("load only while the email that pins them is approved", async () => {
    const { headers, approverHeaders, path } = await withEmail();
    const { images } = (await preview(headers, path)).json() as CampaignEmailPreview;
    const url = images[0]?.url as string;
    await expectHidden(url);
    await approve(approverHeaders, path, 2);
    expect((await open(url)).statusCode).toBe(200);
    await call(approverHeaders, "POST", `${path}/withdraw-approval`);
    await expectHidden(url);
    await approve(approverHeaders, path, 4);
    expect((await open(url)).statusCode).toBe(200);
    await call(headers, "POST", `${path}/cancel`);
    await expectHidden(url);
  });

  it("need the exact signature, and a signature gives no other file", async () => {
    const { emailImageUrl } = await import("../../src/modules/campaigns/email-images.js");
    const { headers, approverHeaders, id, deliveryId, file, url } = await withImage();
    const loose = await uploaded(headers, id);
    const [, mac] = url.split(`${deliveryId}.${file.id}.`);
    const base = url.slice(0, url.lastIndexOf("/") + 1);
    for (const token of [
      ...["x", `${deliveryId}.${file.id}`, `${deliveryId}.${file.id}.`],
      ...[`${deliveryId}.${loose.id}.${mac}`, `${deliveryId}.${file.id}.${"A".repeat(43)}`],
    ]) {
      await expectHidden(base + token);
    }
    // Signed, but not of this delivery, or of one that is not an email.
    await expectHidden(emailImageUrl(deliveryId, loose.id));
    const social = await create(headers, id, [file.id]);
    await approve(approverHeaders, `/${id}/deliveries/${social.id}`);
    await expectHidden(emailImageUrl(social.id, file.id));
  });

  it("disappear while the result they show is not public", async () => {
    const context = await winner();
    const { headers, id, winners } = context;
    await publishWinners(true);
    const made = await rendered(headers, id, winners);
    const { id: deliveryId } = await create(headers, id, [made], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    await save(headers, path, { es: mail({ body: `![Ganador](asset:${made})` }) }, 1, MENTORS);
    const { approverHeaders } = await createApprover();
    expect((await approve(approverHeaders, path, 2)).statusCode).toBe(200);
    const { images } = (await preview(headers, path)).json() as CampaignEmailPreview;
    const url = images[0]?.url as string;
    expect((await open(url)).statusCode).toBe(200);
    await publishWinners(false);
    await expectHidden(url);
    await expect(sent(deliveryId)).rejects.toMatchObject({
      details: { problems: [{ assetId: made, reason: "result_not_public" }] },
    });
  });

  it("load before the result is public when the approver confirmed it, never a hidden name", async () => {
    const context = await winner();
    const { headers, id, memberIds } = context;
    await nameTeam(memberIds);
    const made = await rendered(headers, id, await winnersPiece(headers, id, { members: "Ana" }));
    const { id: deliveryId } = await create(headers, id, [made], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    await save(headers, path, { es: mail({ body: `![Ganador](asset:${made})` }) }, 1, MENTORS);
    const { approverHeaders } = await createApprover();
    const confirm = { confirmUnpublishedResult: true };
    expect((await approve(approverHeaders, path, 2, confirm)).statusCode).toBe(200);
    const { images } = (await preview(headers, path)).json() as CampaignEmailPreview;
    const url = images[0]?.url as string;
    expect((await open(url)).statusCode).toBe(200);
    await pool.query("UPDATE user_public_profiles SET directory_visible = false");
    await expectHidden(url);
  });

  it("keep loading in an email of a past edition or an archived campaign", async () => {
    const { headers, id, file, url } = await withImage();
    await call(headers, "POST", `/${id}/assets/${file.id}/archive`);
    await call(headers, "POST", `/${id}/archive`);
    expect((await open(url)).statusCode).toBe(200);

    const { admin } = await setup();
    const old = scoped(admin, "old");
    const { id: oldId } = await world.createCampaign(old);
    const oldFile = await uploaded(old, oldId);
    const { id: deliveryId } = await create(old, oldId, [oldFile.id], "email");
    const path = `/${oldId}/deliveries/${deliveryId}`;
    await save(old, path, { es: mail() }, 1, MENTORS);
    expect((await approve(old, path, 2)).statusCode).toBe(200);
    const { images } = (await preview(old, path)).json() as CampaignEmailPreview;
    await closeOld();
    expect((await open(images[0]?.url as string)).statusCode).toBe(200);
  });
});
