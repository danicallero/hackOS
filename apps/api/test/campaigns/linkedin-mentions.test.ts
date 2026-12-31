import "./env.js";
import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { describe, expect, it } from "vitest";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import { zernioError } from "./fake-social-provider.js";
import { createEditor, reason } from "./fixtures.js";
import type { Headers } from "./render-fixtures.js";
import { useFakeSocialProvider } from "./social-fixtures.js";

const getApp = useTestApp();
const fake = useFakeSocialProvider();
const { call, createCampaign } = deliveryWorld(getApp);

const PAGE = "https://www.linkedin.com/company/acme";
const ACME = { kind: "company", id: "urn:li:organization:1035", name: "Acme" };
const ANA = { kind: "member", id: "urn:li:person:a-B_1", name: "Ana Pérez" };
const LOOKUP = "GET /accounts/:id/profile-lookups";

/** `account-1` is on LinkedIn and `account-2` on X. */
async function withDraft() {
  fake.connect({ platform: "linkedin" });
  fake.connect({ platform: "twitter" });
  fake.profiles.set(PAGE, { urn: ACME.id, type: "organization", displayName: ACME.name });
  const headers = asUser(await createEditor());
  const { id } = await createCampaign(headers);
  const res = await call(headers, "POST", `/${id}/deliveries`, { kind: "social", name: "Post" });
  const path = `/${id}/deliveries/${(res.json() as CampaignDeliveryDetail).id}`;
  const edit = (basedOn: number, change: Record<string, unknown>) =>
    call(headers, "PATCH", path, {
      basedOn,
      post: { channelId: "account-1", placement: "feed", language: "es", text: "", ...change },
    });
  return { headers, path, edit };
}

const search = (headers: Headers, q: string, channelId = "account-1") =>
  call(headers, "GET", `/accounts?${new URLSearchParams({ channelId, q })}`);

describe("naming a LinkedIn account in a post (#1420)", () => {
  it("finds whose a page is, and then by name once a post mentions it", async () => {
    const { headers, edit } = await withDraft();
    const found = await search(headers, "linkedin.com/company/acme/about/");
    expect(found.json(), found.body).toEqual({ items: [ACME] });
    expect((await search(headers, "acm")).json()).toEqual({ items: [] });
    await edit(1, { text: "Gracias @Acme", mentions: [ACME] });
    expect((await search(headers, "acm")).json()).toEqual({ items: [ACME] });
    expect((await search(headers, "%")).json()).toEqual({ items: [] });
    expect(fake.requests(LOOKUP)).toHaveLength(1);
  });

  it("tells a profile nobody knows from one that LinkedIn does not let us look up", async () => {
    const { headers } = await withDraft();
    const ana = "https://www.linkedin.com/in/ana";
    expect((await search(headers, ana)).json()).toEqual({ items: [] });
    fake.failNext(LOOKUP, zernioError(403, "linkedin_mention_lookup_forbidden"));
    const refused = await search(headers, ana);
    expect([refused.statusCode, reason(refused)]).toEqual([400, "campaign_account_lookup_refused"]);
    fake.failNext(LOOKUP, { status: 500 });
    expect((await search(headers, ana)).statusCode).toBe(503);
  });

  it("asks nobody for a network where the handle is enough", async () => {
    const { headers } = await withDraft();
    expect((await search(headers, PAGE, "account-2")).json()).toEqual({ items: [] });
    expect(fake.requests(LOOKUP)).toHaveLength(0);
    expect(reason(await search(headers, PAGE, "gone"))).toBe("campaign_channel_unknown");
  });

  it("needs the permission to write campaigns", async () => {
    await withDraft();
    const reader = asUser(await createUserWithCapabilities(["campaigns:read"]));
    expect((await search(reader, PAGE)).statusCode).toBe(403);
  });

  it("saves only the ones that the text names", async () => {
    const { edit } = await withDraft();
    const text = "Gracias @Acme y @Ana Pérez";
    const saved = await edit(1, { text, mentions: [ACME, ANA] });
    expect(saved.json(), saved.body).toMatchObject({ post: { text, mentions: [ACME, ANA] } });
    const fewer = await edit(2, { text: "Gracias @Acme y Ana", mentions: [ACME, ANA] });
    expect(fewer.json().post.mentions).toEqual([ACME]);
    const none = await edit(3, { text: "Gracias", mentions: [ACME] });
    expect(none.json().post).not.toHaveProperty("mentions");
  });

  it.each([
    ["an account in another network", { channelId: "account-2", mentions: [ACME] }],
    ["who is only in Discord", { mentions: [{ kind: "role", id: "701" }] }],
  ])("refuses %s", async (_name, change) => {
    const { edit } = await withDraft();
    const res = await edit(1, { text: "Gracias @Acme", ...change });
    expect([res.statusCode, reason(res)]).toEqual([400, "campaign_mention_unknown"]);
  });

  it("refuses a name that would break the markup", async () => {
    const { edit } = await withDraft();
    const mentions = [{ ...ACME, name: "Acme](x)" }];
    expect((await edit(1, { text: "@Acme](x)", mentions })).statusCode).toBe(400);
  });
});
