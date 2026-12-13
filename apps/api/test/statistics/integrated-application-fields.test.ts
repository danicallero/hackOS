import "../applications/env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { accessibleStatisticsScopes } from "../../src/modules/statistics/service.js";
import {
  createApplication,
  createFoodIntolerance,
  createResponse,
} from "../applications/fixtures.js";
import {
  assignRole,
  asUser,
  authorizationContextFor,
  buildTestApp,
  createRole,
  createUser,
  createUserWithCapabilities,
  ensureApplicationFormVersion,
  truncateAll,
} from "../helpers.js";

let app: App;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

describe("application fields integrated into Logistics", () => {
  it("derives age from a birth year using the event year", async () => {
    const viewer = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
    const applicant = await createUser();
    await pool.query(
      `INSERT INTO event_config (id, event_starts_at)
       VALUES (1, '2030-06-01T09:00:00Z')
       ON CONFLICT (id) DO UPDATE SET event_starts_at = EXCLUDED.event_starts_at`,
    );
    const template = [
      {
        key: "birth_year",
        kind: "birth_year",
        label: { en: "Birth year", es: "Año de nacimiento", gl: "Ano de nacemento" },
        statistics: { enabled: true, visualization: "bar", transformation: "age" },
      },
    ];
    const application = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template)
       VALUES ('Participants', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const applicationId = application.rows[0]?.id;
    if (!applicationId) throw new Error("Application fixture was not created");
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses, submitted_at)
       VALUES ($1, $2, $3, 'review', '{"birth_year":2000}'::jsonb, now())`,
      [applicant, applicationId, formVersionId],
    );

    const query = await app.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(viewer),
      payload: {
        scopes: [`application:${applicationId}`],
        participant_filter: "submitted",
      },
    });

    expect(query.statusCode).toBe(200);
    expect(query.json().field_distributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: expect.objectContaining({ key: "birth_year" }),
          buckets: [{ value: "30", n: 1 }],
        }),
      ]),
    );
  });

  it("loads all reportable fields in one query with their original aggregations", async () => {
    const applicant = await createUser();
    await pool.query(`INSERT INTO event_config (id, event_starts_at)
      VALUES (1, '2030-06-01T09:00:00Z')
      ON CONFLICT (id) DO UPDATE SET event_starts_at = EXCLUDED.event_starts_at`);
    const label = { en: "Field", es: "Campo", gl: "Campo" };
    const template = [
      {
        key: "birth_year",
        kind: "birth_year",
        label,
        statistics: { enabled: true, transformation: "age" },
      },
      { key: "score", kind: "number", label, statistics: { enabled: true, aggregation: "sum" } },
      {
        key: "skills",
        kind: "multiselect",
        label,
        options: [
          { value: "a", label },
          { value: "b", label },
        ],
        statistics: { enabled: true },
      },
      { key: "opt_in", kind: "checkbox", label, statistics: { enabled: true } },
    ];
    const inserted = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template) VALUES ($1, $2::jsonb) RETURNING id`,
      ["Batch test", JSON.stringify(template)],
    );
    const applicationId = inserted.rows[0]?.id as number;
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    await pool.query(
      `INSERT INTO application_responses
      (user_id, application_id, application_form_version_id, status, responses, submitted_at)
      VALUES ($1, $2, $3, 'review', $4::jsonb, now())`,
      [
        applicant,
        applicationId,
        formVersionId,
        JSON.stringify({ birth_year: 2000, score: 7, skills: ["a"], opt_in: true }),
      ],
    );
    const { applicationStats } = await import("../../src/modules/applications/stats.js");
    const querySpy = vi.spyOn(pool, "query");
    try {
      const report = await applicationStats(applicationId);
      const fields = report.field_distributions as Array<{
        field: { key: string };
        buckets: Array<{ value: string; n: number }>;
      }>;
      expect(fields.map(({ field, buckets }) => [field.key, buckets])).toEqual([
        ["birth_year", [{ value: "30", n: 1 }]],
        ["score", [{ value: "total", n: 7 }]],
        [
          "skills",
          [
            { value: "a", n: 1 },
            { value: "b", n: 0 },
          ],
        ],
        [
          "opt_in",
          [
            { value: "true", n: 1 },
            { value: "false", n: 0 },
          ],
        ],
      ]);
      expect(
        querySpy.mock.calls.filter(([sql]) => String(sql).includes("AS f(idx, application_id")),
      ).toHaveLength(1);
    } finally {
      querySpy.mockRestore();
    }
  });

  it("aggregates every distribution kind in one statement and matches the single-field histogram", async () => {
    const [u1, u2, u3, u4] = [
      await createUser(),
      await createUser(),
      await createUser(),
      await createUser(),
    ];
    await pool.query(`INSERT INTO event_config (id, event_starts_at)
      VALUES (1, '2030-06-01T09:00:00Z')
      ON CONFLICT (id) DO UPDATE SET event_starts_at = EXCLUDED.event_starts_at`);
    const uni = await pool.query<{ id: number }>(
      `INSERT INTO universities (name) VALUES ('UDC') RETURNING id`,
    );
    const degree = await pool.query<{ id: number }>(
      `INSERT INTO university_degrees (name) VALUES ('Informatics') RETURNING id`,
    );
    const label = { en: "Field", es: "Campo", gl: "Campo" };
    const on = { enabled: true };
    const template = [
      { key: "age", kind: "birth_year", label, statistics: { ...on, transformation: "age" } },
      {
        key: "grad",
        kind: "number",
        label,
        statistics: { ...on, transformation: "study_level", program_years: 4 },
      },
      { key: "score", kind: "number", label, statistics: { ...on, aggregation: "average" } },
      { key: "skills", kind: "multiselect", label, options: [], statistics: on },
      { key: "uni", kind: "university", label, statistics: on },
      { key: "deg", kind: "degree", label, statistics: on },
      { key: "town", kind: "city", label, statistics: on },
      { key: "ok", kind: "checkbox", label, statistics: on },
      { key: "diet", kind: "select", label, options: [], statistics: on },
    ];
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template) VALUES ('Kinds', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const applicationId = rows[0]?.id as number;
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    const insert = (userId: number, status: string, responses: unknown) =>
      pool.query(
        `INSERT INTO application_responses
           (user_id, application_id, application_form_version_id, status, responses, submitted_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, now())`,
        [userId, applicationId, formVersionId, status, JSON.stringify(responses)],
      );
    await insert(u1, "confirmed", {
      age: 2000,
      grad: "2030",
      score: 2,
      skills: ["a", "b"],
      uni: String(uni.rows[0]?.id),
      deg: String(degree.rows[0]?.id),
      town: { city: "Coruna", province: "A Coruna", country: "ES" },
      ok: true,
      diet: "vegan",
    });
    await insert(u2, "review", {
      age: "1999-01-15",
      grad: "2031",
      score: 4,
      skills: ["a"],
      uni: "Other",
      town: { city: "Vigo" },
      ok: false,
      diet: "vegan",
    });
    await insert(u3, "draft", { age: 1990, score: 100, skills: ["z"], diet: "none" });
    await insert(u4, "confirmed", { age: 2001, grad: "oops", skills: "x", diet: "" });

    const { applicationStats } = await import("../../src/modules/applications/stats.js");
    for (const filter of ["submitted", "confirmed"] as const) {
      const report = await applicationStats(applicationId, undefined, undefined, filter);
      const fields = report.field_distributions as Array<{
        field: { key: string };
        buckets: Array<{ value: string; n: number }>;
      }>;
      expect(fields.map(({ field }) => field.key)).toEqual(template.map(({ key }) => key));
      for (const { field, buckets } of fields) {
        const single = await applicationStats(applicationId, field.key, undefined, filter);
        const histogram = single.field_histogram as { buckets: typeof buckets };
        expect(histogram.buckets).toEqual(buckets);
      }
      if (filter === "submitted") {
        const byKey = Object.fromEntries(fields.map((f) => [f.field.key, f.buckets]));
        expect(byKey.age).toEqual([
          { value: "29", n: 1 },
          { value: "30", n: 1 },
          { value: "31", n: 1 },
        ]);
        expect(byKey.grad).toEqual([
          { value: "final_year", n: 1 },
          { value: "year_3", n: 1 },
        ]);
        expect(byKey.score).toEqual([{ value: "average", n: 3 }]);
        expect(byKey.skills).toEqual([
          { value: "a", n: 2 },
          { value: "b", n: 1 },
        ]);
        expect(byKey.uni).toEqual([
          { value: "Other", n: 1 },
          { value: "UDC", n: 1 },
        ]);
        expect(byKey.town).toEqual([
          { value: "Coruna, A Coruna, ES", n: 1 },
          { value: "Vigo", n: 1 },
        ]);
        expect(byKey.diet).toEqual([{ value: "vegan", n: 2 }]);
      }
    }
  });

  it("compares batched snapshots against individual application statistics", async () => {
    const user = await createUser();
    const app1 = await createApplication();
    const app2 = await createApplication();
    await createResponse(user, app1, { status: "confirmed" });
    const { rows } = await pool.query(
      "SELECT * FROM applications WHERE id = ANY($1::int[]) ORDER BY id",
      [[app1, app2]],
    );
    const { applicationStatsMany, applicationStats, statisticsPanelKeys } = await import(
      "../../src/modules/applications/stats.js"
    );
    const scopes = rows.map((application) => ({
      application,
      allowedPanels: statisticsPanelKeys(application.template),
      participantFilter: "submitted" as const,
    }));
    const expected = await Promise.all(
      scopes.map(({ application, allowedPanels }) =>
        applicationStats(application.id, undefined, allowedPanels, "submitted", "submitted"),
      ),
    );
    const querySpy = vi.spyOn(pool, "query");
    try {
      await applicationStatsMany(scopes.slice(0, 1));
      const singleCount = querySpy.mock.calls.length;
      querySpy.mockClear();
      const actual = await applicationStatsMany(scopes);
      expect(actual).toEqual(expected);
      expect(querySpy.mock.calls).toHaveLength(singleCount);
    } finally {
      querySpy.mockRestore();
    }
  });

  it("charts degree answers by catalog name, not the stored id (H13, H54)", async () => {
    const viewer = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
    const applicant = await createUser();
    const degree = await pool.query<{ id: number }>(
      `INSERT INTO university_degrees (name) VALUES ('Computer Engineering') RETURNING id`,
    );
    const degreeId = degree.rows[0]?.id;
    const template = [
      {
        key: "studies",
        kind: "degree",
        label: { en: "Studies", es: "Estudios", gl: "Estudos" },
        statistics: { enabled: true, visualization: "bar" },
      },
    ];
    const application = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template)
       VALUES ('Participants', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const applicationId = application.rows[0]?.id;
    if (!applicationId) throw new Error("Application fixture was not created");
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses, submitted_at)
       VALUES ($1, $2, $3, 'review', $4::jsonb, now())`,
      [applicant, applicationId, formVersionId, JSON.stringify({ studies: degreeId })],
    );

    const query = await app.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(viewer),
      payload: { scopes: [`application:${applicationId}`], participant_filter: "submitted" },
    });

    expect(query.statusCode).toBe(200);
    expect(query.json().field_distributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: expect.objectContaining({ key: "studies" }),
          buckets: [{ value: "Computer Engineering", n: 1 }],
        }),
      ]),
    );
  });

  it("resolves application and role scope ACLs with one bounded set query", async () => {
    const reader = await createUser();
    const readerRole = await createRole();
    await assignRole(reader, readerRole);
    const applicationIds: number[] = [];
    const roleIds: number[] = [];
    for (let index = 0; index < 24; index++) {
      const { rows } = await pool.query<{ id: number }>(
        `INSERT INTO applications (name, template) VALUES ($1, '[]'::jsonb) RETURNING id`,
        [`Scope ${index}`],
      );
      applicationIds.push(rows[0]?.id as number);
      roleIds.push(await createRole([], { name: `scope-role-${index}` }));
    }
    await pool.query(
      `INSERT INTO statistics_scope_panel_role_access (scope_key, panel_key, role_id, state)
       VALUES ($1, 'overview', $2, 'allow'), ($3, 'shirt-sizes', $2, 'allow')`,
      [`application:${applicationIds[0]}`, readerRole, `role:${roleIds[0]}`],
    );

    const context = await authorizationContextFor(reader);
    const querySpy = vi.spyOn(pool, "query");
    const scopes = await accessibleStatisticsScopes(reader, context);
    const aclQueries = querySpy.mock.calls.filter(([query]) => {
      return String(query).includes("statistics_scope_panel_role_access");
    });
    querySpy.mockRestore();

    expect(scopes.map((scope) => scope.key)).toEqual([
      `application:${applicationIds[0]}`,
      `role:${roleIds[0]}`,
    ]);
    expect(scopes[0]?.panelKeys).toEqual(["overview"]);
    expect(scopes[1]?.panelKeys).toEqual(["shirt-sizes"]);
    expect(aclQueries).toHaveLength(1);
  });

  it("filters form and logistics distributions while always excluding drafts", async () => {
    const viewer = await createUserWithCapabilities([CAPABILITIES.LOGISTICS_STATS]);
    const confirmedUser = await createUser();
    const reviewUser = await createUser();
    const draftUser = await createUser();
    const nutFree = await createFoodIntolerance("Nut-free", viewer);
    const glutenFree = await createFoodIntolerance("Gluten-free", viewer);
    const template = [
      {
        key: "experience",
        kind: "select",
        label: { en: "Experience", es: "Experiencia", gl: "Experiencia" },
        options: [{ value: "first", label: { en: "First", es: "Primera", gl: "Primeira" } }],
        statistics: { enabled: true, visualization: "bar", aggregation: "count" },
      },
    ];
    const application = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template)
       VALUES ('Participants', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const applicationId = application.rows[0]?.id;
    if (!applicationId) throw new Error("Application fixture was not created");

    await createResponse(confirmedUser, applicationId, {
      status: "confirmed",
      responses: { experience: "first" },
    });
    await createResponse(reviewUser, applicationId, {
      status: "review",
      responses: { experience: "returning" },
    });
    await createResponse(draftUser, applicationId, {
      status: "draft",
      responses: { experience: "first" },
    });
    await pool.query(`UPDATE users SET shirt_size = $2, food_intolerances = $3 WHERE id = $1`, [
      confirmedUser,
      "M",
      [nutFree],
    ]);
    await pool.query(`UPDATE users SET shirt_size = $2, food_intolerances = $3 WHERE id = $1`, [
      reviewUser,
      "L",
      [glutenFree],
    ]);
    await pool.query(`UPDATE users SET shirt_size = $2, food_intolerances = $3 WHERE id = $1`, [
      draftUser,
      "S",
      [nutFree],
    ]);

    const queryStats = (participant_filter: "confirmed" | "submitted") =>
      app.inject({
        method: "POST",
        url: "/api/statistics/query",
        headers: asUser(viewer),
        payload: {
          scopes: [`application:${applicationId}`],
          panel_keys: ["field:experience", "shirt-sizes", "food-intolerances"],
          participant_filter,
        },
      });

    const confirmedOnly = await queryStats("confirmed");
    const allSubmitted = await queryStats("submitted");
    expect(confirmedOnly.statusCode).toBe(200);
    expect(allSubmitted.statusCode).toBe(200);

    type StatisticsResponse = {
      field_distributions: Array<{ buckets: Array<{ value: string; n: number }> }>;
      shirt_sizes_confirmed: Array<{ value: string; n: number }>;
      food_intolerances_confirmed: Array<{ intolerance_id: number; n: number }>;
    };
    const confirmedBody = confirmedOnly.json() as StatisticsResponse;
    const submittedBody = allSubmitted.json() as StatisticsResponse;
    const bucketsByMode = (body: StatisticsResponse) => {
      const distribution = body.field_distributions[0];
      return Object.fromEntries(
        (distribution?.buckets ?? []).map((bucket) => [bucket.value, bucket.n]),
      );
    };
    const shirtsByMode = (body: StatisticsResponse) =>
      Object.fromEntries(body.shirt_sizes_confirmed.map((row) => [row.value, row.n]));
    const intolerancesByMode = (body: StatisticsResponse) =>
      Object.fromEntries(
        body.food_intolerances_confirmed.map((row) => [row.intolerance_id, row.n]),
      );

    expect(bucketsByMode(confirmedBody)).toMatchObject({ first: 1 });
    expect(bucketsByMode(confirmedBody).returning).toBeUndefined();
    expect(bucketsByMode(submittedBody)).toMatchObject({ first: 1, returning: 1 });
    expect(shirtsByMode(confirmedBody)).toMatchObject({ M: 1 });
    expect(shirtsByMode(confirmedBody).L).toBeUndefined();
    expect(shirtsByMode(submittedBody)).toMatchObject({ M: 1, L: 1 });
    expect(shirtsByMode(submittedBody).S).toBeUndefined();
    expect(intolerancesByMode(confirmedBody)).toMatchObject({ [nutFree]: 1 });
    expect(intolerancesByMode(confirmedBody)[glutenFree]).toBeUndefined();
    expect(intolerancesByMode(submittedBody)).toMatchObject({
      [nutFree]: 1,
      [glutenFree]: 1,
    });
  });

  it("filters each application by multiple participant statuses and excludes drafts in queries and CSV", async () => {
    const viewer = await createUserWithCapabilities([
      CAPABILITIES.LOGISTICS_STATS,
      CAPABILITIES.EXPORTS_RUN,
    ]);
    const template = [
      {
        key: "experience",
        kind: "select" as const,
        label: { en: "Experience", es: "Experiencia", gl: "Experiencia" },
        required: false,
        options: [
          ...["confirmed", "internal", "sent", "review", "draft", "other-review", "other-sent"].map(
            (value) => ({ value, label: { en: value, es: value, gl: value } }),
          ),
        ],
        statistics: {
          enabled: true,
          visualization: "bar",
          aggregation: "count",
          transformation: "none",
        } as const,
      },
    ];
    const firstApplicationId = await createApplication({
      name: "First participant form",
      type: "general",
      template,
    });
    const secondApplicationId = await createApplication({
      name: "Second participant form",
      type: "general",
      template,
    });
    const firstResponses = [
      { status: "confirmed", value: "confirmed", shirt: "M" },
      { status: "accepted_internal", value: "internal", shirt: "L" },
      { status: "accepted", value: "sent", shirt: "S" },
      { status: "review", value: "review", shirt: "XL" },
      { status: "draft", value: "draft", shirt: "XS" },
    ];
    const secondResponses = [
      { status: "review", value: "other-review", shirt: "XXL" },
      { status: "accepted", value: "other-sent", shirt: "XXXL" },
      { status: "draft", value: "draft", shirt: "XXS" },
    ];
    for (const response of firstResponses) {
      const userId = await createUser();
      await createResponse(userId, firstApplicationId, {
        status: response.status,
        responses: { experience: response.value },
      });
      await pool.query("UPDATE users SET shirt_size = $2 WHERE id = $1", [userId, response.shirt]);
    }
    for (const response of secondResponses) {
      const userId = await createUser();
      await createResponse(userId, secondApplicationId, {
        status: response.status,
        responses: { experience: response.value },
      });
      await pool.query("UPDATE users SET shirt_size = $2 WHERE id = $1", [userId, response.shirt]);
    }

    const scopes = [`application:${firstApplicationId}`, `application:${secondApplicationId}`];
    const participantFilters = {
      [`application:${firstApplicationId}`]: ["accepted_internal", "accepted"],
      [`application:${secondApplicationId}`]: [],
    };
    const query = await app.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(viewer),
      payload: {
        scopes,
        panel_keys: ["field:experience", "shirt-sizes"],
        participant_filters: participantFilters,
      },
    });

    expect(query.statusCode).toBe(200);
    const queryBody = query.json() as {
      field_distributions: Array<{ buckets: Array<{ value: string; n: number }> }>;
      shirt_sizes_confirmed: Array<{ value: string; n: number }>;
    };
    const experienceCounts = Object.fromEntries(
      (queryBody.field_distributions[0]?.buckets ?? []).map((bucket) => [bucket.value, bucket.n]),
    );
    const shirtCounts = Object.fromEntries(
      queryBody.shirt_sizes_confirmed.map((shirt) => [shirt.value, shirt.n]),
    );
    expect(experienceCounts).toMatchObject({
      internal: 1,
      sent: 1,
      "other-review": 1,
      "other-sent": 1,
      confirmed: 0,
      review: 0,
    });
    expect(experienceCounts.draft).toBe(0);
    expect(shirtCounts).toMatchObject({ L: 1, S: 1, XXL: 1, XXXL: 1 });
    expect(shirtCounts.M).toBeUndefined();
    expect(shirtCounts.XS).toBeUndefined();
    expect(shirtCounts.XXS).toBeUndefined();
    expect(shirtCounts.XL).toBeUndefined();

    const queryWithUnselectedApplicationFilter = await app.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(viewer),
      payload: {
        scopes: [`application:${firstApplicationId}`],
        participant_filters: { [`application:${secondApplicationId}`]: [] },
      },
    });
    expect(queryWithUnselectedApplicationFilter.statusCode).toBe(403);

    const exportParams = new URLSearchParams({
      scopes: scopes.join(","),
      panels: "field:experience,shirt-sizes",
      participant_filters: JSON.stringify(participantFilters),
    });
    const csv = await app.inject({
      method: "GET",
      url: `/api/exports/statistics.csv?${exportParams.toString()}`,
      headers: asUser(viewer),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain("experience,internal,1,");
    expect(csv.body).toContain("experience,other-review,1,");
    expect(csv.body).toContain("experience,draft,0,");
    expect(csv.body).toContain("shirt-sizes,XXXL,1,");
  });

  it("accepts only the canonical field publication and generic endpoints", async () => {
    const manager = await createUserWithCapabilities([
      CAPABILITIES.STATISTICS_MANAGE,
      CAPABILITIES.APPLICATIONS_MANAGE,
    ]);
    const legacyField = {
      key: "experience",
      kind: "select",
      label: { en: "Experience", es: "Experiencia", gl: "Experiencia" },
      options: [{ value: "first", label: { en: "First", es: "Primera", gl: "Primeira" } }],
      reporting: true,
    };
    const rejected = await app.inject({
      method: "POST",
      url: "/api/applications",
      headers: asUser(manager),
      payload: { name: "Legacy form", template: [legacyField] },
    });
    expect(rejected.statusCode).toBe(400);

    const removedForms = await app.inject({
      method: "GET",
      url: "/api/applications/stats/forms",
      headers: asUser(manager),
    });
    const removedDetail = await app.inject({
      method: "GET",
      url: "/api/applications/1/stats",
      headers: asUser(manager),
    });
    expect(removedForms.statusCode).toBe(404);
    expect(removedDetail.statusCode).toBe(404);
  });

  it("returns an integrated field in the dashboard and aggregate CSV", async () => {
    const viewer = await createUserWithCapabilities([
      CAPABILITIES.LOGISTICS_STATS,
      CAPABILITIES.EXPORTS_RUN,
    ]);
    const applicant = await createUser();
    const template = [
      {
        key: "experience",
        kind: "select",
        label: { en: "Experience", es: "Experiencia", gl: "Experiencia" },
        options: [
          { value: "first", label: { en: "First", es: "Primera", gl: "Primeira" } },
          { value: "returning", label: { en: "Returning", es: "Repite", gl: "Repite" } },
        ],
        statistics: { enabled: true, visualization: "bar", aggregation: "count" },
      },
    ];
    const application = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template)
       VALUES ('Participants', $1::jsonb) RETURNING id`,
      [JSON.stringify(template)],
    );
    const applicationId = application.rows[0]?.id;
    if (!applicationId) throw new Error("Application fixture was not created");
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses, submitted_at)
       VALUES ($1, $2, $3, 'review', '{"experience":"first"}'::jsonb, now())`,
      [applicant, applicationId, formVersionId],
    );

    const query = await app.inject({
      method: "POST",
      url: "/api/statistics/query",
      headers: asUser(viewer),
      payload: {
        scopes: [`application:${applicationId}`],
        participant_filter: "submitted",
      },
    });
    expect(query.statusCode).toBe(200);
    expect(query.json().panel_keys).toContain("field:experience");
    expect(query.json().field_distributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: expect.objectContaining({ key: "experience" }),
          buckets: [
            { value: "first", n: 1 },
            { value: "returning", n: 0 },
          ],
        }),
      ]),
    );

    const csv = await app.inject({
      method: "GET",
      url: `/api/exports/statistics.csv?scopes=application:${applicationId}&participant_filter=submitted`,
      headers: asUser(viewer),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain("experience,first,1,100.0%");
    expect(csv.body).toContain("experience,returning,0,0.0%");
    expect(csv.body).toContain("applications-over-time");
  });
});
