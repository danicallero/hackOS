import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect, it } from "vitest";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

const getApp = useTestApp();

async function seed() {
  const reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
  const appId = await createApplication();
  for (let i = 0; i < 7; i++) {
    const user = await createUser({ name: i % 2 ? "Marta" : "Pablo", email: `p${i}@example.test` });
    await createResponse(user, appId, { status: i < 4 ? "review" : "accepted_internal" });
  }
  return { reviewer, appId };
}

type Body = { responses: { id: number }[]; total?: number; active_decision_wave: number };

it("keeps the unpaged response shape without limit (H13)", async () => {
  const app = await getApp();
  const { reviewer, appId } = await seed();
  const res = await app.inject({
    method: "GET",
    url: `/api/applications/${appId}/responses`,
    headers: asUser(reviewer),
  });
  const body = res.json() as Body;
  expect(body.responses).toHaveLength(7);
  expect(body).not.toHaveProperty("total");
  expect(Object.keys(body).sort()).toEqual(["active_decision_wave", "responses"]);
});

it("pages without overlap, covers every response and reports total (H13)", async () => {
  const app = await getApp();
  const { reviewer, appId } = await seed();
  const get = async (qs: string) =>
    (
      await app.inject({
        method: "GET",
        url: `/api/applications/${appId}/responses?${qs}`,
        headers: asUser(reviewer),
      })
    ).json() as Body;
  const full = (await get("")).responses.map((r) => r.id);
  const seen: number[] = [];
  for (let offset = 0; offset < 8; offset += 3) {
    const page = await get(`limit=3&offset=${offset}`);
    expect(page.total).toBe(7);
    seen.push(...page.responses.map((r) => r.id));
  }
  expect(seen).toEqual(full);
});

it("applies status and search filters to pages and total (H13)", async () => {
  const app = await getApp();
  const { reviewer, appId } = await seed();
  const get = async (qs: string) =>
    (
      await app.inject({
        method: "GET",
        url: `/api/applications/${appId}/responses?${qs}`,
        headers: asUser(reviewer),
      })
    ).json() as Body;
  const byStatus = await get("status=review&limit=3&offset=3");
  expect(byStatus.total).toBe(4);
  expect(byStatus.responses).toHaveLength(1);
  const bySearch = await get("search=marta&limit=2");
  expect(bySearch.total).toBe(3);
  expect(bySearch.responses).toHaveLength(2);
  const beyond = await get("limit=3&offset=50");
  expect(beyond.total).toBe(7);
  expect(beyond.responses).toEqual([]);
});

it("rejects an out-of-range limit (H13)", async () => {
  const app = await getApp();
  const { reviewer, appId } = await seed();
  const res = await app.inject({
    method: "GET",
    url: `/api/applications/${appId}/responses?limit=201`,
    headers: asUser(reviewer),
  });
  expect(res.statusCode).toBe(400);
});
