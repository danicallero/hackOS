import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H63, H65, H66: opt-in pagination of the helper directory and the helper inbox. */

let app: App;
const getApp = useTestApp();
beforeEach(async () => {
  app = await getApp();
});

const helperCaps = [CAPABILITIES.HELPDESK_OFFER];
const participantCaps = [CAPABILITIES.HELPDESK_REQUEST];

function call(method: "GET" | "POST" | "PUT", url: string, as: number, payload?: object) {
  return app.inject({
    method,
    url,
    headers: {
      ...asUser(as),
      ...(method === "GET" ? {} : { "idempotency-key": crypto.randomUUID() }),
    },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function publishedHelper() {
  const id = await createUserWithCapabilities(helperCaps);
  const res = await call("PUT", "/api/me/helper-profile", id, { published: true, topicIds: [] });
  expect(res.statusCode).toBe(200);
  return id;
}

async function openRequest() {
  const requester = await createUserWithCapabilities(participantCaps);
  const res = await call("POST", "/api/helpdesk/requests", requester, {
    description: "Stuck",
    location: "Table 4",
    topicIds: [],
    other: true,
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as number;
}

describe("helper directory paging", () => {
  it("keeps the unpaged shape and pages the same order with a total", async () => {
    const viewer = await publishedHelper();
    for (let i = 0; i < 4; i++) await publishedHelper();
    const unpaged = (await call("GET", "/api/helpdesk/helpers", viewer)).json();
    expect(Object.keys(unpaged)).toEqual(["helpers"]);
    expect(unpaged.helpers).toHaveLength(5);

    const seen: number[] = [];
    for (const offset of [0, 2, 4, 6]) {
      const page = (
        await call("GET", `/api/helpdesk/helpers?limit=2&offset=${offset}`, viewer)
      ).json();
      expect(page.total).toBe(5);
      seen.push(...page.helpers.map((h: { userId: number }) => h.userId));
    }
    expect(seen).toEqual(unpaged.helpers.map((h: { userId: number }) => h.userId));
  });

  it("counts the filtered set, not the whole directory", async () => {
    const viewer = await publishedHelper();
    for (let i = 0; i < 3; i++) await publishedHelper();
    const none = (
      await call("GET", "/api/helpdesk/helpers?availableNow=true&limit=2", viewer)
    ).json();
    expect(none).toMatchObject({ helpers: [], total: 0 });
  });

  it("rejects limits outside 1-200", async () => {
    const viewer = await publishedHelper();
    expect((await call("GET", "/api/helpdesk/helpers?limit=201", viewer)).statusCode).toBe(400);
  });
});

describe("helper inbox paging", () => {
  it("pages the open queue in first-come order and reports the total", async () => {
    const helper = await publishedHelper();
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) ids.push(await openRequest());

    const unpaged = (await call("GET", "/api/helpdesk/inbox?scope=open", helper)).json();
    expect(Object.keys(unpaged)).toEqual(["requests"]);
    expect(unpaged.requests.map((r: { id: number }) => r.id)).toEqual(ids);

    const seen: number[] = [];
    for (const offset of [0, 2, 4]) {
      const res = await call(
        "GET",
        `/api/helpdesk/inbox?scope=open&limit=2&offset=${offset}`,
        helper,
      );
      expect(res.statusCode, res.body).toBe(200);
      const page = res.json();
      expect(page.total).toBe(5);
      seen.push(...page.requests.map((r: { id: number }) => r.id));
    }
    expect(seen).toEqual(ids);
  });

  it("pages the claimed scopes and totals only what the scope holds", async () => {
    const helper = await publishedHelper();
    const ids: number[] = [];
    for (let i = 0; i < 3; i++) ids.push(await openRequest());
    for (const id of ids.slice(0, 2)) {
      const claim = await call("POST", `/api/helpdesk/requests/${id}/claim`, helper, {
        mode: "on_my_way",
      });
      expect(claim.statusCode, claim.body).toBe(200);
    }
    for (const scope of ["mine", "team"]) {
      const first = (
        await call("GET", `/api/helpdesk/inbox?scope=${scope}&limit=1`, helper)
      ).json();
      const second = (
        await call("GET", `/api/helpdesk/inbox?scope=${scope}&limit=1&offset=1`, helper)
      ).json();
      expect(first.total).toBe(2);
      expect(first.requests).toHaveLength(1);
      expect(second.requests[0].id).not.toBe(first.requests[0].id);
    }
  });

  it("refuses non-helpers, paged or not", async () => {
    const requester = await createUserWithCapabilities(participantCaps);
    expect((await call("GET", "/api/helpdesk/inbox?limit=5", requester)).statusCode).toBe(403);
  });
});
