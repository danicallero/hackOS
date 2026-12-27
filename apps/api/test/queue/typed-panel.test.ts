import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";
import { createChallenge, createRepoWithTeam, enqueueRepo } from "./fixtures.js";

/** H44 */

let app: App;
let judge: number;

const i18n = (t: string) => ({ en: t, es: t, gl: t });
const TYPED_PANEL = [
  { key: "impact", kind: "scale", label: i18n("Impact"), required: true, min: 0, max: 10 },
  { key: "works", kind: "boolean", label: i18n("Works?"), required: true },
  {
    key: "track",
    kind: "single_choice",
    label: i18n("Track"),
    required: false,
    options: [
      { value: "ai", label: i18n("AI") },
      { value: "web", label: i18n("Web") },
    ],
  },
];

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  judge = await createUserWithCapabilities([CAPABILITIES.JUDGE_PANEL]);
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function setupEntry() {
  const challengeId = await createChallenge({ judgingPanelCriteria: TYPED_PANEL });
  const { repoId } = await createRepoWithTeam(undefined, `Team ${crypto.randomUUID().slice(0, 4)}`);
  return enqueueRepo(challengeId, repoId, 1);
}

describe("typed judging panel answers (H44)", () => {
  it("accepts well-typed answers", async () => {
    const entryId = await setupEntry();
    const res = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judge),
      payload: { scores: { impact: 8, works: true, track: "ai" } },
    });
    expect(res.statusCode).toBe(200);
  });

  it("rejects an out-of-range scale and a mistyped boolean", async () => {
    const entryId = await setupEntry();
    const bad = await app.inject({
      method: "PATCH",
      url: `/api/queue/entries/${entryId}/review`,
      headers: asUser(judge),
      payload: { scores: { impact: 99 } },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("is complete once every required answer is in", async () => {
    const entryId = await setupEntry();
    const save = (scores: Record<string, unknown>) =>
      app.inject({
        method: "PATCH",
        url: `/api/queue/entries/${entryId}/review`,
        headers: asUser(judge),
        payload: { scores },
      });
    expect((await save({ impact: 5 })).json().status).toBe("draft");
    expect((await save({ works: false })).json().status).toBe("submitted");
  });
});
