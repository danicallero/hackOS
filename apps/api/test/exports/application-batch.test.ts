import "./env.js";
import { sponsorShareKey } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { parse } from "csv-parse/sync";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import yauzl from "yauzl";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { createApplication, createResponse } from "../applications/fixtures.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  truncateAll,
} from "../helpers.js";
import { readZipMethods } from "../zip-methods.js";

function readZipEntries(buf: Buffer): Promise<Record<string, Buffer>> {
  return new Promise((resolve, reject) => {
    const entries: Record<string, Buffer> = {};
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      zip.readEntry();
      zip.on("entry", (entry) => {
        zip.openReadStream(entry, (streamErr, stream) => {
          if (streamErr || !stream) return reject(streamErr);
          const chunks: Buffer[] = [];
          stream.on("data", (chunk) => chunks.push(chunk));
          stream.on("end", () => {
            entries[entry.fileName] = Buffer.concat(chunks);
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(entries));
      zip.on("error", reject);
    });
  });
}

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

const fileTemplate = [
  {
    key: "cv",
    label: { en: "CV", es: "CV", gl: "CV" },
    kind: "file" as const,
    required: false,
    shareable_with_sponsors: true,
  },
  {
    key: "private_doc",
    label: { en: "Private document", es: "Documento privado", gl: "Documento privado" },
    kind: "file" as const,
    required: false,
  },
];

async function putUpload(
  applicationId: number,
  userId: number,
  fieldKey: string,
  filename: string,
): Promise<string> {
  const { putObject } = await import("../../src/lib/storage.js");
  const key = `uploads/${applicationId}/${userId}/${fieldKey}/${Date.now()}-${userId}/${filename}`;
  await putObject(key, Buffer.from(`content for ${filename}`), "application/octet-stream");
  return key;
}

describe("batch application export (H56)", () => {
  it("requires exports:run for both the catalog and the ZIP", async () => {
    const user = await createUser();
    const catalog = await app.inject({
      method: "GET",
      url: "/api/exports/applications/catalog",
      headers: asUser(user),
    });
    expect(catalog.statusCode).toBe(403);

    const exportResponse = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(user), "content-type": "application/json" },
      payload: {
        statuses: ["accepted"],
        fields: [{ source: "profile", key: "email" }],
        documents: "none",
      },
    });
    expect(exportResponse.statusCode).toBe(403);
  });

  it("filters by multiple statuses and emits only the selected profile, metadata, and answer fields", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({ name: "Main form" });
    const accepted = await createUser({ name: "Accepted", email: "accepted@test.local" });
    const confirmed = await createUser({ name: "Confirmed", email: "confirmed@test.local" });
    const rejected = await createUser({ name: "Rejected Person", email: "rejected@test.local" });

    await createResponse(accepted, applicationId, {
      status: "accepted",
      responses: { motivation: "accepted answer", credits: "yes" },
    });
    await createResponse(confirmed, applicationId, {
      status: "confirmed",
      responses: { motivation: "confirmed answer", credits: "no" },
    });
    await createResponse(rejected, applicationId, {
      status: "rejected",
      responses: { motivation: "rejected answer", credits: "no" },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["accepted", "confirmed"],
        fields: [
          { source: "profile", key: "name" },
          { source: "profile", key: "surname" },
          { source: "profile", key: "email" },
          { source: "metadata", key: "status" },
          { source: "answer", application_id: applicationId, key: "motivation" },
        ],
        documents: "none",
        language: "es",
      },
    });
    expect(response.statusCode).toBe(200);
    const entries = await readZipEntries(response.rawPayload);
    const csv = entries["applications.csv"]?.toString();
    expect(csv?.split("\r\n")[0]).toBe("\uFEFFname,surname,email,status,motivation");
    expect(csv).toContain("Accepted,,accepted@test.local,accepted,accepted answer");
    expect(csv).toContain("Confirmed,,confirmed@test.local,confirmed,confirmed answer");
    expect(csv).not.toContain("rejected@test.local");
    expect(Object.keys(entries)).toEqual(["applications.csv"]);
  });

  it("exports the average review grade, blank when unreviewed (H56)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({ name: "Main form" });
    const graded = await createUser({ email: "graded@test.local" });
    const ungraded = await createUser({ email: "ungraded@test.local" });
    const reviewerA = await createUser();
    const reviewerB = await createUser();
    const gradedId = await createResponse(graded, applicationId, { status: "accepted" });
    await createResponse(ungraded, applicationId, { status: "accepted" });
    await pool.query(
      `INSERT INTO applicant_reviews (response_id, author_id, score) VALUES ($1, $2, 4), ($1, $3, 5)`,
      [gradedId, reviewerA, reviewerB],
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["accepted"],
        fields: [
          { source: "profile", key: "email" },
          { source: "metadata", key: "review_avg_score" },
        ],
        documents: "none",
        language: "es",
      },
    });
    expect(response.statusCode).toBe(200);
    const csv = (await readZipEntries(response.rawPayload))["applications.csv"]?.toString();
    expect(csv).toContain("graded@test.local,4.5");
    expect(csv).toMatch(/ungraded@test.local,(\r?\n|$)/);
  });

  it("uses escaped field keys regardless of labels or language and disambiguates repeated keys", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const key = 'consent,"mlh"';
    const template = [
      {
        key,
        label: {
          en: "Consent, terms",
          es: "Consentimiento, términos",
          gl: "Consentimento, termos",
        },
        kind: "text" as const,
        required: false,
      },
    ];
    const first = await createApplication({ name: "First, form", template });
    const second = await createApplication({ name: "Second form", template });
    const applicant = await createUser();
    await createResponse(applicant, first, {
      status: "accepted",
      responses: { [key]: "value, with commas" },
    });
    for (const language of ["es", "gl", "en"]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/exports/applications.zip",
        headers: asUser(staff),
        payload: {
          statuses: ["accepted"],
          fields: [
            { source: "profile", key: "email" },
            { source: "answer", application_id: first, key },
            { source: "answer", application_id: second, key },
          ],
          language,
          documents: "none",
        },
      });
      expect(response.statusCode).toBe(200);
      const entries = await readZipEntries(response.rawPayload);
      const rows = parse(entries["applications.csv"]!, { bom: true });
      expect(rows[0]).toEqual(["email", key, `${key} (2)`]);
      expect(rows[1]).toHaveLength(rows[0]!.length);
      expect(rows[1]![1]).toBe("value, with commas");
    }
  });

  it("combines recorded field renames without losing snapshot answers", async () => {
    const staff = await createUserWithCapabilities([
      CAPABILITIES.EXPORTS_RUN,
      CAPABILITIES.APPLICATIONS_MANAGE,
    ]);
    const field = {
      key: "old_studies",
      kind: "text" as const,
      label: { en: "Studies", es: "Estudios", gl: "Estudos" },
      required: false,
    };
    const applicationId = await createApplication({ template: [field] });
    const oldApplicant = await createUser();
    const oldResponse = await createResponse(oldApplicant, applicationId, {
      status: "confirmed",
      responses: { old_studies: "Historical answer" },
    });

    for (const [from, to] of [
      ["old_studies", "studies"],
      ["studies", "degree_name"],
    ] as const) {
      const renamed = await app.inject({
        method: "PATCH",
        url: `/api/applications/${applicationId}`,
        headers: asUser(staff),
        payload: { template: [{ ...field, key: to }], field_renames: [{ from, to }] },
      });
      expect(renamed.statusCode, renamed.body).toBe(200);
    }

    // Exercise the fallback for a response that has only the snapshot key.
    await pool.query(
      "UPDATE application_responses SET responses = responses - 'studies' - 'degree_name' WHERE id = $1",
      [oldResponse],
    );
    const newApplicant = await createUser();
    await createResponse(newApplicant, applicationId, {
      status: "confirmed",
      responses: { degree_name: "Current answer" },
    });

    const catalog = await app.inject({
      method: "GET",
      url: `/api/exports/applications/catalog?application_id=${applicationId}`,
      headers: asUser(staff),
    });
    expect(catalog.statusCode, catalog.body).toBe(200);
    expect(
      catalog.json().applications[0].fields.map((option: { key: string }) => option.key),
    ).toEqual(["degree_name"]);

    const exported = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: asUser(staff),
      payload: {
        statuses: ["confirmed"],
        application_ids: [applicationId],
        fields: [{ source: "answer", application_id: applicationId, key: "degree_name" }],
        documents: "none",
      },
    });
    expect(exported.statusCode).toBe(200);
    const entries = await readZipEntries(exported.rawPayload);
    const [header, ...rows] = parse(entries["applications.csv"]!, { bom: true });
    expect(header).toEqual(["degree_name"]);
    expect(rows).toEqual(expect.arrayContaining([["Historical answer"], ["Current answer"]]));
  });

  it("omits university_id from profile export fields and rejects it when requested", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const catalog = await app.inject({
      method: "GET",
      url: "/api/exports/applications/catalog",
      headers: asUser(staff),
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json().profile).not.toContainEqual(
      expect.objectContaining({ key: "university_id" }),
    );
    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: asUser(staff),
      payload: {
        statuses: ["accepted"],
        fields: [{ source: "profile", key: "university_id" }],
        documents: "none",
      },
    });
    expect(response.statusCode).toBe(400);
  });

  it("exports names rather than IDs for university and degree library answers", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const { rows: universities } = await pool.query<{ id: number }>(
      `INSERT INTO universities (name, proposed_by) VALUES ('Universidade de Exportación', $1)
       RETURNING id`,
      [staff],
    );
    const { rows: degrees } = await pool.query<{ id: number }>(
      `INSERT INTO university_degrees (name, proposed_by) VALUES ('Enxeñaría de Exportación', $1)
       RETURNING id`,
      [staff],
    );
    const { rows: intolerances } = await pool.query<{ id: number }>(
      `INSERT INTO food_intolerances (label, proposed_by)
       VALUES ('{"en":"Nuts","es":"Frutos secos","gl":"Froitos secos"}'::jsonb, $1)
       RETURNING id`,
      [staff],
    );
    const universityId = universities[0]?.id;
    const degreeId = degrees[0]?.id;
    const intoleranceId = intolerances[0]?.id;
    if (!universityId || !degreeId || !intoleranceId) {
      throw new Error("Failed to seed export library values");
    }
    const applicationId = await createApplication({
      name: "Library form",
      template: [
        {
          key: "university",
          label: { en: "University", es: "Universidad", gl: "Universidade" },
          kind: "university",
          required: false,
        },
        {
          key: "degree",
          label: { en: "Degree", es: "Titulación", gl: "Titulación" },
          kind: "degree",
          required: false,
        },
      ],
    });
    const applicant = await createUser({ email: "library-answer@test.local" });
    await pool.query(
      `UPDATE users
          SET food_intolerances = ARRAY[$2]::integer[], food_intolerance_notes = 'No marisco'
        WHERE id = $1`,
      [applicant, intoleranceId],
    );
    await createResponse(applicant, applicationId, {
      status: "accepted",
      // Numeric strings are accepted for legacy rows as well as numeric picker values.
      responses: { university: String(universityId), degree: degreeId },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["accepted"],
        fields: [
          { source: "answer", application_id: applicationId, key: "university" },
          { source: "answer", application_id: applicationId, key: "degree" },
          { source: "profile", key: "food_intolerances" },
        ],
        documents: "none",
        language: "gl",
      },
    });

    expect(response.statusCode).toBe(200);
    const entries = await readZipEntries(response.rawPayload);
    const csv = entries["applications.csv"]?.toString();
    expect(csv).toContain(
      'Universidade de Exportación,Enxeñaría de Exportación,"Froitos secos, No marisco"',
    );
    expect(csv).not.toContain(`${universityId},${degreeId},${intoleranceId}`);
  });

  it("scopes a form export's catalog and rows to its application", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const selectedApplicationId = await createApplication({ name: "Selected form" });
    const otherApplicationId = await createApplication({ name: "Other form" });
    const selectedApplicant = await createUser({ email: "selected-form@test.local" });
    const otherApplicant = await createUser({ email: "other-form@test.local" });
    await createResponse(selectedApplicant, selectedApplicationId, {
      status: "confirmed",
      responses: { motivation: "selected answer" },
    });
    await createResponse(otherApplicant, otherApplicationId, {
      status: "confirmed",
      responses: { motivation: "other answer" },
    });

    const catalog = await app.inject({
      method: "GET",
      url: `/api/exports/applications/catalog?application_id=${selectedApplicationId}`,
      headers: asUser(staff),
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json().applications).toEqual([
      expect.objectContaining({ id: selectedApplicationId, name: "Selected form" }),
    ]);

    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["confirmed"],
        application_ids: [selectedApplicationId],
        fields: [{ source: "answer", application_id: selectedApplicationId, key: "motivation" }],
        documents: "none",
      },
    });
    expect(response.statusCode).toBe(200);
    const entries = await readZipEntries(response.rawPayload);
    const csv = entries["applications.csv"]?.toString();
    expect(csv).toContain("selected answer");
    expect(csv).not.toContain("other answer");
  });

  it("exports every saved file or only shareable files with explicit applicant consent", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({
      name: "Documents form",
      template: fileTemplate,
    });
    const consenting = await createUser({ email: "consenting@test.local" });
    const declining = await createUser({ email: "declining@test.local" });
    const consentingKey = await putUpload(applicationId, consenting, "cv", "resume.pdf");
    const decliningKey = await putUpload(applicationId, declining, "cv", "resume.txt");
    const privateKey = await putUpload(applicationId, declining, "private_doc", "id.pdf");

    const consentingResponseId = await createResponse(consenting, applicationId, {
      status: "accepted",
      responses: { cv: consentingKey, [sponsorShareKey("cv")]: true },
    });
    const decliningResponseId = await createResponse(declining, applicationId, {
      status: "accepted",
      responses: {
        cv: decliningKey,
        private_doc: privateKey,
        [sponsorShareKey("cv")]: false,
      },
    });

    const request = (documents: "all" | "shared") =>
      app.inject({
        method: "POST",
        url: "/api/exports/applications.zip",
        headers: { ...asUser(staff), "content-type": "application/json" },
        payload: {
          statuses: ["accepted"],
          fields: [{ source: "profile", key: "email" }],
          documents,
        },
      });

    const all = await request("all");
    expect(all.statusCode).toBe(200);
    const allEntries = await readZipEntries(all.rawPayload);
    expect(Object.keys(allEntries).sort()).toEqual(
      [
        "applications.csv",
        `documents/application-${applicationId}/${consentingResponseId}-consenting@test.local/cv-resume.pdf`,
        `documents/application-${applicationId}/${decliningResponseId}-declining@test.local/cv-resume.txt`,
        `documents/application-${applicationId}/${decliningResponseId}-declining@test.local/private_doc-id.pdf`,
      ].sort(),
    );

    // The CSV is deflated; uploads are stored instead of re-compressed.
    const methods = await readZipMethods(all.rawPayload);
    for (const [name, method] of Object.entries(methods)) {
      expect(method, name).toBe(name === "applications.csv" ? 8 : 0);
    }

    const shared = await request("shared");
    expect(shared.statusCode).toBe(200);
    const sharedEntries = await readZipEntries(shared.rawPayload);
    expect(Object.keys(sharedEntries).sort()).toEqual([
      "applications.csv",
      `documents/application-${applicationId}/${consentingResponseId}-consenting@test.local/cv-resume.pdf`,
    ]);
  });

  it("narrows the export to the given response ids and exports waitlisted responses (H56)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({ name: "Main form" });
    const first = await createUser({ email: "first@test.local" });
    const second = await createUser({ email: "second@test.local" });
    const firstId = await createResponse(first, applicationId, { status: "waitlist" });
    await createResponse(second, applicationId, { status: "waitlist" });

    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["waitlist"],
        fields: [{ source: "profile", key: "email" }],
        response_ids: [firstId],
      },
    });
    expect(response.statusCode).toBe(200);
    const csv = (await readZipEntries(response.rawPayload))["applications.csv"]?.toString();
    expect(csv).toContain("first@test.local");
    expect(csv).not.toContain("second@test.local");
  });

  it("refuses personal columns and anonymizes archived file names without personal data (H56)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({
      name: "Documents form",
      template: fileTemplate,
    });
    const applicant = await createUser({ email: "someone@test.local" });
    const key = await putUpload(applicationId, applicant, "cv", "Jane_Doe_CV.pdf");
    const responseId = await createResponse(applicant, applicationId, {
      status: "accepted",
      responses: { cv: key },
    });
    const post = (fields: unknown[]) =>
      app.inject({
        method: "POST",
        url: "/api/exports/applications.zip",
        headers: { ...asUser(staff), "content-type": "application/json" },
        payload: {
          statuses: ["accepted"],
          fields,
          documents: "all",
          exclude_personal_data: true,
        },
      });

    const refused = await post([{ source: "profile", key: "email" }]);
    expect(refused.statusCode).toBe(400);

    const ok = await post([{ source: "metadata", key: "status" }]);
    expect(ok.statusCode).toBe(200);
    const entries = await readZipEntries(ok.rawPayload);
    expect(Object.keys(entries).sort()).toEqual([
      "applications.csv",
      `documents/application-${applicationId}/${responseId}/cv.pdf`,
    ]);
    expect(Object.keys(entries).join()).not.toContain("someone@test.local");
  });

  it("leaves intolerance notes out of an export without personal data (H54, H56)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({ name: "Dietary form" });
    const applicant = await createUser();
    await pool.query(`UPDATE users SET food_intolerance_notes = 'private note' WHERE id = $1`, [
      applicant,
    ]);
    await createResponse(applicant, applicationId, { status: "accepted" });

    const res = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: asUser(staff),
      payload: {
        statuses: ["accepted"],
        fields: [{ source: "profile", key: "food_intolerances" }],
        exclude_personal_data: true,
      },
    });
    expect(res.statusCode).toBe(200);
    const entries = await readZipEntries(res.rawPayload);
    expect(entries["applications.csv"]?.toString()).not.toContain("private note");
  });

  it("exports every profile and metadata column and formats structured answers (H56)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const applicationId = await createApplication({
      name: "Columns form",
      template: [
        {
          key: "home",
          label: { en: "Home", es: "Casa", gl: "Casa" },
          kind: "city",
          required: false,
        },
        { key: "ok", label: { en: "OK", es: "OK", gl: "OK" }, kind: "checkbox", required: false },
        {
          key: "blob",
          label: { en: "Blob", es: "Blob", gl: "Blob" },
          kind: "text",
          required: false,
        },
      ],
    });
    const applicant = await createUser({ email: "cols@test.local", name: "Ada" });
    await pool.query(
      `UPDATE users SET surname = 'Lovelace', dni = '12345678Z', shirt_size = 'M', language = 'gl', notes = 'staff note'
        WHERE id = $1`,
      [applicant],
    );
    const responseId = await createResponse(applicant, applicationId, {
      status: "accepted",
      responses: {
        home: { city: "A Coruña", province: "A Coruña", country: "España" },
        ok: true,
        blob: { a: 1 },
      },
    });

    const profileKeys = ["name", "surname", "email", "dni", "shirt_size", "language", "notes"];
    const metadataKeys = [
      "response_id",
      "user_id",
      "application_id",
      "application_name",
      "status",
      "staff_notes",
      "review_avg_score",
    ];
    const res = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: asUser(staff),
      payload: {
        statuses: ["accepted"],
        fields: [
          ...profileKeys.map((key) => ({ source: "profile", key })),
          ...metadataKeys.map((key) => ({ source: "metadata", key })),
          { source: "answer", application_id: applicationId, key: "home" },
          { source: "answer", application_id: applicationId, key: "ok" },
          { source: "answer", application_id: applicationId, key: "blob" },
        ],
        language: "en",
      },
    });
    expect(res.statusCode).toBe(200);
    const entries = await readZipEntries(res.rawPayload);
    const [row] = parse(entries["applications.csv"]?.toString() ?? "", {
      columns: true,
      bom: true,
    }) as Record<string, string>[];
    expect(row).toMatchObject({
      name: "Ada",
      surname: "Lovelace",
      email: "cols@test.local",
      dni: "12345678Z",
      shirt_size: "M",
      language: "gl",
      notes: "staff note",
      response_id: String(responseId),
      user_id: String(applicant),
      application_id: String(applicationId),
      application_name: "Columns form",
      status: "accepted",
      staff_notes: "staff note",
      review_avg_score: "",
      home: "A Coruña, A Coruña, España",
      ok: "Yes",
      blob: '{"a":1}',
    });
  });

  it("formats choice, boolean, unmatched library and consent-gated file answers (H56, H13)", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const label = (en: string) => ({ en, es: en, gl: en });
    const applicationId = await createApplication({
      name: "Formats form",
      template: [
        {
          key: "pick",
          label: label("Pick"),
          kind: "select",
          required: false,
          options: [{ value: "a", label: { en: "Alpha", es: "Alfa", gl: "Alfa" } }],
        },
        {
          key: "many",
          label: label("Many"),
          kind: "multiselect",
          required: false,
          options: [
            { value: "a", label: { en: "Alpha", es: "Alfa", gl: "Alfa" } },
            { value: "b", label: { en: "Beta", es: "Beta", gl: "Beta" } },
          ],
        },
        { key: "agree", label: label("Agree"), kind: "checkbox", required: false },
        { key: "uni", label: label("Uni"), kind: "university", required: false },
        {
          key: "cv",
          label: label("CV"),
          kind: "file",
          required: false,
          shareable_with_sponsors: true,
        },
        { key: "extra", label: label("Extra"), kind: "file", required: false },
      ],
    });
    const applicant = await createUser({ email: "formats@test.local" });
    await createResponse(applicant, applicationId, {
      status: "accepted",
      responses: {
        pick: "a",
        many: ["a", "b", "zzz"],
        agree: false,
        uni: "not-a-number",
        cv: "uploads/1/2/cv/9/cv.pdf",
        [sponsorShareKey("cv")]: true,
        extra: "uploads/1/2/extra/9/extra.pdf",
      },
    });

    const post = async (documents: "none" | "shared", language: "es" | "gl") => {
      const res = await app.inject({
        method: "POST",
        url: "/api/exports/applications.zip",
        headers: asUser(staff),
        payload: {
          statuses: ["accepted"],
          documents,
          language,
          fields: ["pick", "many", "agree", "uni", "cv", "extra"].map((key) => ({
            source: "answer",
            application_id: applicationId,
            key,
          })),
        },
      });
      expect(res.statusCode).toBe(200);
      const entries = await readZipEntries(res.rawPayload);
      return parse(entries["applications.csv"]?.toString() ?? "", {
        columns: true,
        bom: true,
      })[0] as Record<string, string>;
    };

    expect(await post("none", "gl")).toMatchObject({
      pick: "Alfa",
      many: "Alfa, Beta, zzz",
      agree: "Non",
      uni: "not-a-number",
      cv: "cv.pdf",
      extra: "extra.pdf",
    });
    expect(await post("shared", "es")).toMatchObject({ agree: "No", cv: "cv.pdf", extra: "" });
  });

  it("rejects an answer field that does not belong to the selected application", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EXPORTS_RUN]);
    const response = await app.inject({
      method: "POST",
      url: "/api/exports/applications.zip",
      headers: { ...asUser(staff), "content-type": "application/json" },
      payload: {
        statuses: ["accepted"],
        fields: [{ source: "answer", application_id: 999999, key: "not_a_field" }],
        documents: "none",
      },
    });
    expect(response.statusCode).toBe(400);
  });
});
