import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { admitParticipant, setHackingWindow } from "./fixtures.js";

let app: App;
let owner: number;
let attendee: number;
let outsider: number;
let staff: number;
let id: number;
beforeEach(async () => {
  await truncateAll();
  await invalidateSharedCache("gallery");
  app ??= await buildTestApp();
  owner = await createUser();
  attendee = await createUser();
  outsider = await createUser();
  staff = await createUserWithCapabilities([CAPABILITIES.PROJECTS_READ, CAPABILITIES.EVENT_MANAGE]);
  await admitParticipant(owner);
  await admitParticipant(attendee);
  await setHackingWindow(true);
  await pool.query(`INSERT INTO project_form_versions(template) VALUES('[]')`);
  id = (
    await app.inject({
      method: "POST",
      url: "/api/me/projects",
      headers: asUser(owner),
      payload: { name: "Gallery project" },
    })
  ).json().id;
});
afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});
function get(path: string, user?: number) {
  return app.inject({ method: "GET", url: path, headers: user ? asUser(user) : {} });
}
describe("Gallery phase/consent/snapshot policy (#1008,#1009)", () => {
  it("searches gallery project names without case or accent sensitivity (H18)", async () => {
    await pool.query(`UPDATE repos SET name='José' WHERE id=$1`, [id]);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/me/projects/${id}/submit`,
          headers: asUser(owner),
        })
      ).statusCode,
    ).toBe(200);
    const lowerId = (
      await app.inject({
        method: "POST",
        url: "/api/me/projects",
        headers: asUser(attendee),
        payload: { name: "josé" },
      })
    ).json().id as number;
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/me/projects/${lowerId}/submit`,
          headers: asUser(attendee),
        })
      ).statusCode,
    ).toBe(200);
    await pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second',
              project_gallery_audience='public'
        WHERE is_current`,
    );
    await invalidateSharedCache("gallery");

    for (const [search, matchingId] of [
      ["jose", id],
      ["JOSE", lowerId],
    ] as const) {
      const result = await get(`/api/public/projects?search=${search}`, outsider);
      expect(result.statusCode).toBe(200);
      expect(result.json().items.map((item: { id: number }) => item.id)).toContain(matchingId);
    }
  });

  it.each([
    "team_only",
    "attendees",
    "public",
  ])("gates draft detail for %s visibility", async (visibility) => {
    await pool.query(`UPDATE editions SET project_draft_visibility=$1 WHERE is_current`, [
      visibility,
    ]);
    expect((await get(`/api/public/projects/${id}`)).statusCode).toBe(
      visibility === "public" ? 200 : 404,
    );
    expect((await get(`/api/public/projects/${id}`, attendee)).statusCode).toBe(
      visibility === "team_only" ? 404 : 200,
    );
    expect((await get(`/api/me/projects/${id}`, owner)).statusCode).toBe(200);
    await pool.query(
      `UPDATE editions SET project_drafts_open_at=now()+interval '1 hour' WHERE is_current`,
    );
    expect((await get(`/api/public/projects/${id}`, attendee)).statusCode).toBe(404);
  });
  it.each([
    "staff",
    "attendees",
    "public",
  ])("gates submitted gallery list and detail for %s audience", async (audience) => {
    await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    await pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second', project_gallery_audience=$1
        WHERE is_current`,
      [audience],
    );
    expect((await get("/api/public/projects")).statusCode).toBe(audience === "public" ? 200 : 403);
    expect((await get("/api/public/projects", attendee)).statusCode).toBe(
      audience === "staff" ? 403 : 200,
    );
    expect((await get("/api/public/projects", outsider)).statusCode).toBe(
      audience === "public" ? 200 : 403,
    );
    expect((await get("/api/public/projects", staff)).statusCode).toBe(200);
    await pool.query(
      `UPDATE editions SET project_gallery_opens_at=now()+interval '1 hour' WHERE is_current`,
    );
    const early = await get("/api/public/projects", audience === "staff" ? outsider : attendee);
    expect(early.statusCode).toBe(403);
    // H18: say why, so clients show "opens on …" rather than a permission error.
    expect(early.json().error.details.reason).toBe(
      audience === "staff" ? "gallery_audience" : "gallery_closed",
    );
    if (audience !== "staff")
      expect(early.json().error.details.opensAt).toEqual(expect.any(String));
    expect((await get("/api/public/projects", staff)).statusCode).toBe(200);
    await pool.query(`UPDATE editions SET project_gallery_opens_at=NULL WHERE is_current`);
    expect((await get("/api/public/projects", staff)).statusCode).toBe(200);
  });
  it("lists only fixture projects to a synthetic account, so every listed project opens (H18)", async () => {
    await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    await pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second',
              project_gallery_audience='public'
        WHERE is_current`,
    );
    const reviewer = await createUser();
    await pool.query(`UPDATE users SET is_test_account=true WHERE id=$1`, [reviewer]);
    const { rows } = await pool.query(
      `INSERT INTO repos(name,submission_status,is_test_account) VALUES('Fixture project','submitted',true) RETURNING id`,
    );
    await invalidateSharedCache("gallery");
    const real = (await get("/api/public/projects", outsider)).json().items;
    expect(real.map((item: { id: number }) => item.id)).toEqual([id]);
    const fixture = (await get("/api/public/projects", reviewer)).json().items;
    expect(fixture.map((item: { id: number }) => item.id)).toEqual([rows[0].id]);
    expect((await get(`/api/public/projects/${rows[0].id}`, reviewer)).statusCode).toBe(200);
    expect((await get(`/api/public/projects/${id}`, reviewer)).statusCode).toBe(404);
  });
  it("freezes a submitted project until the team withdraws it inside the window (H20, H21)", async () => {
    const draft = (description: string, revision: number) =>
      app.inject({
        method: "PUT",
        url: `/api/me/projects/${id}/draft`,
        headers: asUser(owner),
        payload: { responses: { description }, revision },
      });
    const mine = async () => (await get(`/api/me/projects/${id}`, owner)).json();
    expect((await draft("Submitted", 0)).statusCode).toBe(200);
    const submit = () =>
      app.inject({
        method: "POST",
        url: `/api/me/projects/${id}/submit`,
        headers: asUser(owner),
      });
    expect((await submit()).statusCode).toBe(200);
    expect((await draft("Sneaky", 1)).statusCode).toBe(409);
    const frozen = await mine();
    expect(frozen).toMatchObject({ canEdit: false, canWithdraw: true });
    expect(frozen.responses.description).toBe("Submitted");

    const withdraw = (userId = owner) =>
      app.inject({
        method: "POST",
        url: `/api/me/projects/${id}/withdraw-submission`,
        headers: asUser(userId),
      });
    expect((await withdraw(outsider)).statusCode).toBe(403);
    expect((await withdraw()).statusCode).toBe(200);
    expect(await mine()).toMatchObject({
      submissionStatus: "draft",
      canEdit: true,
      canWithdraw: false,
    });
    expect((await draft("Fixed", 1)).statusCode).toBe(200);
    expect((await submit()).statusCode).toBe(200);
    expect((await mine()).responses.description).toBe("Fixed");

    await pool.query(
      `UPDATE editions SET project_submissions_close_at=now()-interval '1 second' WHERE is_current`,
    );
    const late = await withdraw();
    expect(late.statusCode).toBe(403);
    expect(late.json().error.details.code).toBe("project_window_closed");
    expect((await mine()).canWithdraw).toBe(false);
  });
  async function publishGallery() {
    await app.inject({
      method: "POST",
      url: `/api/me/projects/${id}/submit`,
      headers: asUser(owner),
    });
    await pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second',
              project_gallery_audience='public'
        WHERE is_current`,
    );
    await pool.query(`UPDATE users SET name='Xoana',surname='Freire' WHERE id=$1`, [owner]);
  }
  async function shareProfile(visible: boolean) {
    const saved = await app.inject({
      method: "PUT",
      url: "/api/me/public-profile",
      headers: asUser(owner),
      payload: {
        directoryVisible: visible,
        showSurname: false,
        showPhoto: false,
        showProject: true,
        headline: "",
        locationNote: "",
      },
    });
    expect(saved.statusCode, saved.body).toBe(200);
  }
  /** Raw bodies: a name must not travel in any field of the response. */
  async function expectNamed(named: boolean) {
    for (const viewer of [undefined, attendee, outsider]) {
      for (const path of [`/api/public/projects/${id}`, "/api/public/projects"]) {
        const response = await get(path, viewer);
        expect(response.statusCode, response.body).toBe(200);
        expect(response.headers["cache-control"]).toBe("no-store");
        expect(response.body.includes("Xoana"), `${path} for ${viewer}`).toBe(named);
        expect(response.body).not.toContain("Freire");
      }
    }
  }
  it("names a member exactly while their public profile is on, with no stale cache (H18)", async () => {
    await publishGallery();
    await expectNamed(false);
    await shareProfile(true);
    await expectNamed(true);
    await shareProfile(false);
    await expectNamed(false);

    await shareProfile(true);
    await expectNamed(true);
    const declined = await app.inject({
      method: "PUT",
      url: "/api/me/onboarding/networking",
      headers: asUser(owner),
      payload: { action: "decline" },
    });
    expect(declined.statusCode, declined.body).toBe(200);
    await expectNamed(false);
  });
  it("keeps the names for the team, the judges in scope and staff, only on their own screens (H18, H21)", async () => {
    await publishGallery();
    const judge = await createUser();
    const { rows } = await pool.query(
      `WITH company AS (INSERT INTO enterprises(name) VALUES('Acme') RETURNING id),
            seat AS (INSERT INTO sponsors(enterprise_id,user_id) SELECT id,$1 FROM company RETURNING enterprise_id),
            challenge AS (INSERT INTO challenges(title,enterprise_id) SELECT 'Best hack',enterprise_id FROM seat RETURNING id)
       INSERT INTO project_challenges(repo_id,challenge_id) SELECT $2,id FROM challenge RETURNING challenge_id`,
      [judge, id],
    );
    expect(rows).toHaveLength(1);
    const readers: [string, number][] = [
      [`/api/me/projects/${id}`, owner],
      [`/api/repos/${id}`, judge],
      ["/api/repos", judge],
      [`/api/repos/${id}`, staff],
    ];
    for (const [path, reader] of readers) {
      const response = await get(path, reader);
      expect(response.statusCode, `${path}: ${response.body}`).toBe(200);
      expect(response.body, path).toContain("Xoana");
    }
    for (const reader of [judge, staff]) {
      expect((await get(`/api/public/projects/${id}`, reader)).body).not.toContain("Xoana");
    }
    expect((await get(`/api/me/projects/${id}`, attendee)).body).not.toContain("Xoana");
  });
  it("shows a member photo exactly when the public profile shares it (H18, #934)", async () => {
    await pool.query(`UPDATE editions SET project_draft_visibility='public' WHERE is_current`);
    await pool.query(
      `UPDATE users SET photo_key='profiles/'||id||'/photo/'||repeat('a',32)||'.jpg',photo_updated_at=now() WHERE id=$1`,
      [owner],
    );
    const photoUrl = async () =>
      (await get(`/api/public/projects/${id}`)).json().members[0].photoUrl;
    expect(await photoUrl()).toBeNull();
    await pool.query(
      `INSERT INTO user_public_profiles(user_id,directory_visible,show_photo,consented_at) VALUES($1,true,false,now())`,
      [owner],
    );
    expect(await photoUrl()).toBeNull();
    await pool.query(`UPDATE user_public_profiles SET show_photo=true WHERE user_id=$1`, [owner]);
    expect(await photoUrl()).toContain(`/members/${owner}/photo`);
    await pool.query(`UPDATE user_public_profiles SET directory_visible=false WHERE user_id=$1`, [
      owner,
    ]);
    expect(await photoUrl()).toBeNull();
    expect((await get(`/api/public/projects/${id}/members/${owner}/photo`)).statusCode).toBe(404);
    expect((await get("/api/me/project-gallery-consent", owner)).statusCode).toBe(404);
  });
  it("shows a member's surname exactly when the public profile shares it (H18)", async () => {
    await pool.query(`UPDATE editions SET project_draft_visibility='public' WHERE is_current`);
    await pool.query(`UPDATE users SET surname='Lovelace' WHERE id=$1`, [owner]);
    const surname = async () => (await get(`/api/public/projects/${id}`)).json().members[0].surname;
    expect(await surname()).toBeNull();
    await pool.query(
      `INSERT INTO user_public_profiles(user_id,directory_visible,show_surname,consented_at) VALUES($1,true,false,now())`,
      [owner],
    );
    expect(await surname()).toBeNull();
    await pool.query(`UPDATE user_public_profiles SET show_surname=true WHERE user_id=$1`, [owner]);
    expect(await surname()).toBe("Lovelace");
    await pool.query(`UPDATE user_public_profiles SET directory_visible=false WHERE user_id=$1`, [
      owner,
    ]);
    expect(await surname()).toBeNull();
  });
  it("closes editing and submission together at the submission close", async () => {
    await pool.query(
      `UPDATE editions SET project_submissions_close_at=now()-interval '1 second' WHERE is_current`,
    );
    const own = (await get(`/api/me/projects/${id}`, owner)).json();
    expect(own.canEdit).toBe(false);
    expect(own.canSubmit).toBe(false);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/me/projects/${id}/submit`,
          headers: asUser(owner),
        })
      ).statusCode,
    ).toBe(403);
  });
  it("paginates and rejects excessive page size", async () => {
    await pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second',
              project_gallery_audience='public', project_draft_visibility='public'
        WHERE is_current`,
    );
    for (let i = 0; i < 3; i++)
      await app.inject({
        method: "POST",
        url: "/api/me/projects",
        headers: asUser(owner),
        payload: { name: `Project ${i}` },
      });
    const first = (await get("/api/public/projects?pageSize=2")).json();
    const second = (await get("/api/public/projects?pageSize=2&page=2")).json();
    expect(first.total).toBe(4);
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(2);
    expect(first.items.map((p: { id: number }) => p.id)).not.toEqual(
      second.items.map((p: { id: number }) => p.id),
    );
    expect((await get("/api/public/projects?pageSize=10000")).statusCode).toBe(400);
  });
});

it("a project returned to its team can be edited and submitted after the deadline", async () => {
  await setHackingWindow(false);
  await pool.query(`UPDATE repos SET submission_status='draft',submitted_at=now() WHERE id=$1`, [
    id,
  ]);
  const reopened = await get(`/api/me/projects/${id}`, owner);
  expect(reopened.json()).toMatchObject({ canEdit: true, canSubmit: true });
});

it("staff corrections publish a new version without rewriting the participant's submission", async () => {
  const editor = await createUserWithCapabilities([CAPABILITIES.PROJECTS_EDIT]);
  await app.inject({
    method: "PUT",
    url: `/api/me/projects/${id}/draft`,
    headers: asUser(owner),
    payload: { responses: { summary: "Original" }, revision: 0 },
  });
  await app.inject({
    method: "POST",
    url: `/api/me/projects/${id}/submit`,
    headers: asUser(owner),
  });
  await setHackingWindow(false);
  const corrected = await app.inject({
    method: "PUT",
    url: `/api/repos/${id}/draft`,
    headers: asUser(editor),
    payload: { responses: { summary: "Corrected" }, revision: 1 },
  });
  expect(corrected.statusCode, corrected.body).toBe(200);
  await pool.query(
    `UPDATE editions
        SET project_gallery_opens_at=now()-interval '1 second',
            project_gallery_audience='public'
      WHERE is_current`,
  );
  expect((await get(`/api/public/projects/${id}`)).json().responses.summary).toBe("Corrected");
  const versions = await pool.query(
    `SELECT source,snapshot->'project'->'responses'->>'summary' AS summary FROM project_submission_versions WHERE repo_id=$1 ORDER BY id`,
    [id],
  );
  expect(versions.rows).toEqual([
    { source: "native", summary: "Original" },
    { source: "admin", summary: "Corrected" },
  ]);
});

it("keeps hidden challenges from the public and the team while retaining staff inspection (H45)", async () => {
  const { createChallenge } = await import("../queue/fixtures.js");
  const challengeId = await createChallenge({ visibility: "hidden" });
  await pool.query(`INSERT INTO project_challenges(repo_id,challenge_id) VALUES($1,$2)`, [
    id,
    challengeId,
  ]);
  await pool.query(`UPDATE editions SET project_draft_visibility='public' WHERE is_current`);
  expect((await get(`/api/public/projects/${id}`)).json().challenges).toEqual([]);
  expect((await get(`/api/me/projects/${id}`, owner)).json().challenges).toEqual([]);
  expect((await get(`/api/repos/${id}`, staff)).json().challenges[0].id).toBe(challengeId);
});

describe("Shared gallery cache (H18)", () => {
  const openGallery = () =>
    pool.query(
      `UPDATE editions
          SET project_gallery_opens_at=now()-interval '1 second',
              project_gallery_audience='public', project_draft_visibility='public'
        WHERE is_current`,
    );
  const listQueries = async (run: () => Promise<unknown>) => {
    let count = 0;
    const original = pool.query.bind(pool);
    (pool as { query: unknown }).query = (...args: unknown[]) => {
      if (typeof args[0] === "string" && args[0].includes("count(*) OVER()")) count++;
      return (original as (...a: unknown[]) => unknown)(...args);
    };
    try {
      await run();
    } finally {
      (pool as { query: unknown }).query = original;
    }
    return count;
  };

  it("computes the list once for many concurrent phones and again after invalidation", async () => {
    await openGallery();
    await invalidateSharedCache("gallery");
    const queries = await listQueries(async () => {
      const responses = await Promise.all(
        [attendee, outsider, undefined, attendee, outsider].map((viewer) =>
          get("/api/public/projects", viewer),
        ),
      );
      for (const response of responses) expect(response.json().items).toHaveLength(1);
      await get("/api/public/projects", attendee);
    });
    expect(queries).toBe(1);
    await app.inject({
      method: "POST",
      url: "/api/me/projects",
      headers: asUser(owner),
      payload: { name: "Second" },
    });
    expect((await get("/api/public/projects", attendee)).json().items).toHaveLength(2);
  });

  it("serves the viewer's own project live without leaking it to others", async () => {
    await openGallery();
    await get("/api/public/projects", attendee);
    const ownerList = (await get("/api/public/projects", owner)).json();
    expect(ownerList.items[0].canEdit).toBe(true);
    const otherList = (await get("/api/public/projects", attendee)).json();
    expect(otherList.items[0].canEdit).toBe(false);
  });
});
