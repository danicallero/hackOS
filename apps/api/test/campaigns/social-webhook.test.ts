import "./env.js";
import { describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { useTestApp } from "../helpers.js";
import { reason } from "./fixtures.js";
import { publicationWorld, savedPublication, work } from "./publication-fixtures.js";

const getApp = useTestApp();
const world = publicationWorld(getApp);
const { fake, accepted, inDoubt, scheduled } = world;

type Delivery = ReturnType<typeof fake.delivery>;

async function deliver({ rawBody, headers }: Delivery) {
  return (await getApp()).inject({
    ...{ method: "POST", url: "/api/campaigns/channels/webhook", payload: rawBody },
    headers: { ...headers, "content-type": "application/json" },
  });
}

const about = (externalId: string | null, options = {}) =>
  fake.delivery({ type: "post.platform.published", object: { id: "post-1", externalId } }, options);

const looks = () => fake.requests("GET /posts/:id").length;

describe("the social provider's webhook (#1420)", () => {
  it("makes the next look come sooner, and believes only the look", async () => {
    const { key, now, publication } = await accepted();
    expect((await deliver(about(key))).statusCode).toBe(202);
    expect((await savedPublication(publication.id)).wait).toBeLessThanOrEqual(0);
    await work();
    expect(await now()).toMatchObject({ status: "accepted" });
    fake.settle(key, "published");
    await deliver(about(key));
    await work();
    expect(await now()).toMatchObject({ status: "published" });
  });

  it("does nothing the second time the same event arrives", async () => {
    const { key } = await accepted();
    const event = about(key);
    await deliver(event);
    await work();
    expect((await deliver(event)).statusCode).toBe(202);
    await work();
    expect(looks()).toBe(1);
  });

  it.each([
    ["another secret", { secret: "whsec_b3RoZXI=" }],
    ["an old date", { sentAt: Date.now() - 6 * 60_000 }],
  ])("refuses an event signed with %s", async (_case, options) => {
    const { key } = await accepted();
    expect((await deliver(about(key, options))).statusCode).toBe(401);
    await work();
    expect(looks()).toBe(0);
  });

  it("refuses a changed body, no body and one that is too big", async () => {
    const { key } = await accepted();
    const { rawBody, headers } = about(key);
    const changed = Buffer.from(rawBody.toString("utf8").replace("published", "failed"));
    expect((await deliver({ rawBody: changed, headers })).statusCode).toBe(401);
    expect((await deliver({ rawBody: Buffer.alloc(0), headers })).statusCode).toBe(401);
    expect((await deliver({ rawBody: Buffer.alloc(300 * 1024, 32), headers })).statusCode).toBe(
      413,
    );
    await work();
    expect(looks()).toBe(0);
  });

  it("answers 503 without its secret", async () => {
    config.ZERNIO_WEBHOOK_SECRET = undefined;
    const res = await deliver(about(null));
    expect([res.statusCode, reason(res)]).toEqual([503, "social_provider_not_configured"]);
  });

  it("ignores posts that are not ours and one that has not been sent", async () => {
    const { publication, now } = await scheduled();
    const { key } = await savedPublication(publication.id);
    expect((await deliver(about("not-a-uuid"))).statusCode).toBe(202);
    expect((await deliver(about(key))).statusCode).toBe(202);
    await work();
    expect(await now()).toMatchObject({ status: "scheduled" });
    expect(fake.posts).toHaveLength(0);
  });

  it("leaves closed what a person has closed", async () => {
    const { publication, act, now } = await inDoubt(false);
    const { key } = await savedPublication(publication.id);
    expect((await act("resolve", { outcome: "published" })).statusCode).toBe(200);
    const before = looks();
    expect((await deliver(about(key))).statusCode).toBe(202);
    await work();
    expect(looks()).toBe(before);
    expect(await now()).toMatchObject({ status: "published" });
  });

  it("does not make hackOS send again a post it does not find yet", async () => {
    const { publication, now } = await inDoubt(false);
    const { key } = await savedPublication(publication.id);
    await deliver(about(key));
    await work();
    expect(fake.requests("POST /posts")).toHaveLength(1);
    expect(await now()).toMatchObject({ status: "unknown" });
  });
});
