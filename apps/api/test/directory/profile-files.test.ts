import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { admitParticipant } from "../projects/fixtures.js";

/**
 * #934/#935: account photo and CV in private object storage, plus the bio and
 * social links of the public profile. Runs against the real object store.
 */

const VISIBLE = {
  directoryVisible: true,
  showSurname: false,
  showPhoto: false,
  showProject: true,
  headline: null,
  locationNote: null,
};

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png-body"),
]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("WEBPVP8 body"),
]);
const PDF = Buffer.from("%PDF-1.7\n% test cv\n%%EOF\n");

let app: App;
let reader: number;
let keySeq = 0;

const getApp = useTestApp();
beforeEach(async () => {
  app = await getApp();
  reader = await person("Reader", "Zed");
});

async function person(name = "Ana", surname = "Pérez") {
  const { rows } = await pool.query(
    `INSERT INTO users (email, name, surname, email_verified)
     VALUES ($1, $2, $3, true) RETURNING id`,
    [`${crypto.randomUUID()}@files.test`, name, surname],
  );
  const id = rows[0].id as number;
  await admitParticipant(id);
  return id;
}

/** The reader saved `target` in their diary, as a badge scan would (#935). */
async function savedByReader(target: number) {
  await pool.query(`INSERT INTO diary_entries (owner_id, target_user_id) VALUES ($1, $2)`, [
    reader,
    target,
  ]);
}

function multipart(bytes: Buffer, filename: string, contentType: string) {
  const boundary = `----hackos-${crypto.randomUUID()}`;
  return {
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
      ),
      bytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

function upload(
  url: string,
  userId: number,
  bytes: Buffer,
  filename: string,
  contentType: string,
  key = `u-${++keySeq}`,
) {
  const body = multipart(bytes, filename, contentType);
  return app.inject({
    method: "POST",
    url,
    headers: { ...asUser(userId), ...body.headers, "idempotency-key": key },
    payload: body.payload,
  });
}

function remove(url: string, userId: number, key = `d-${++keySeq}`) {
  return app.inject({
    method: "DELETE",
    url,
    headers: { ...asUser(userId), "idempotency-key": key },
  });
}

function putProfile(userId: number, payload: Record<string, unknown>, key = `p-${++keySeq}`) {
  return app.inject({
    method: "PUT",
    url: "/api/me/public-profile",
    headers: { ...asUser(userId), "idempotency-key": key },
    payload,
  });
}

function get(url: string, userId?: number) {
  return app.inject({ method: "GET", url, headers: userId ? asUser(userId) : {} });
}

async function stored(key: string | null | undefined): Promise<boolean> {
  const { objectExists } = await import("../../src/lib/storage.js");
  return Boolean(key) && objectExists(key as string);
}

async function photoKey(userId: number): Promise<string | null> {
  const { rows } = await pool.query(`SELECT photo_key FROM users WHERE id = $1`, [userId]);
  return rows[0]?.photo_key ?? null;
}

async function cvKey(userId: number): Promise<string | null> {
  const { rows } = await pool.query(`SELECT cv_key FROM user_public_profiles WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0]?.cv_key ?? null;
}

describe("bio and social links (#935)", () => {
  it("normalizes links, shows them to readers and audits only field names", async () => {
    const me = await person();
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 41, 'ana')`,
      [me],
    );
    const res = await putProfile(me, {
      ...VISIBLE,
      bio: "  Line one\r\nLine two  ",
      // A typed GitHub address is dropped: that link comes from the linked account.
      socials: [
        { kind: "github", url: "github.com/someone-else" },
        { kind: "linkedin", url: "https://WWW.LinkedIn.com/in/ana" },
      ],
    });
    expect(res.statusCode).toBe(200);
    const typed = [{ kind: "linkedin", url: "https://www.linkedin.com/in/ana" }];
    const shown = [...typed, { kind: "github", url: "https://github.com/ana" }];
    expect(res.json()).toMatchObject({
      bio: "Line one\nLine two",
      socials: typed,
      shareCv: false,
      cv: null,
      preview: { bio: "Line one\nLine two", socials: shown, cvUrl: null },
    });
    await savedByReader(me);
    const entry = await get(`/api/directory/${me}`, reader);
    expect(entry.json()).toMatchObject({ bio: "Line one\nLine two", socials: shown, cvUrl: null });

    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE action = 'public_profile.updated'`,
    );
    expect(rows[0].after.changedFields).toEqual(["directoryVisible", "bio", "socials"]);
    expect(JSON.stringify(rows)).not.toMatch(/github|linkedin|Line one/);
  });

  it("shows no GitHub link without a linked account or while the profile is hidden", async () => {
    const me = await person();
    await putProfile(me, { ...VISIBLE, socials: [] });
    await savedByReader(me);
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([]);
    await pool.query(
      `INSERT INTO github_accounts (user_id, github_id, login) VALUES ($1, 42, 'ana')`,
      [me],
    );
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([
      { kind: "github", url: "https://github.com/ana" },
    ]);

    const hiddenGithub = await putProfile(me, { ...VISIBLE, showGithub: false });
    expect(hiddenGithub.json()).toMatchObject({
      showGithub: false,
      preview: { socials: [] },
    });
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([]);
    await pool.query(`UPDATE github_accounts SET login = 'new-ana' WHERE user_id = $1`, [me]);
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([]);

    const shownGithub = await putProfile(me, { ...VISIBLE, showGithub: true });
    expect(shownGithub.json().preview.socials).toEqual([
      { kind: "github", url: "https://github.com/new-ana" },
    ]);
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([
      { kind: "github", url: "https://github.com/new-ana" },
    ]);
    await pool.query(`DELETE FROM github_accounts WHERE user_id = $1`, [me]);
    expect((await get(`/api/directory/${me}`, reader)).json().socials).toEqual([]);
  });

  it("keeps omitted fields and clears explicit nulls", async () => {
    const me = await person();
    await putProfile(me, {
      ...VISIBLE,
      showGithub: false,
      bio: "Kept",
      socials: [{ kind: "website", url: "https://ana.dev" }],
    });
    const kept = await putProfile(me, { ...VISIBLE, headline: "New" });
    expect(kept.json()).toMatchObject({
      headline: "New",
      showGithub: false,
      bio: "Kept",
      socials: [{ kind: "website", url: "https://ana.dev/" }],
    });
    const cleared = await putProfile(me, { ...VISIBLE, bio: null, socials: [] });
    expect(cleared.json()).toMatchObject({ bio: null, socials: [] });
  });

  it("rejects invalid links, too many or repeated links and invalid bios", async () => {
    const me = await person();
    const invalid = [
      { socials: [{ kind: "github", url: "http://github.com/ana" }] },
      { socials: [{ kind: "other", url: "javascript:alert(1)" }] },
      { socials: [{ kind: "other", url: "https://user:pass@example.com" }] },
      { socials: [{ kind: "other", url: "localhost" }] },
      { socials: [{ kind: "mastodon", url: "https://example.com" }] },
      {
        socials: Array.from({ length: 7 }, (_, i) => ({
          kind: "other",
          url: `https://example.com/${i}`,
        })),
      },
      {
        socials: [
          { kind: "github", url: "github.com/ana" },
          { kind: "other", url: "https://github.com/ana" },
        ],
      },
      { bio: "x".repeat(501) },
      { bio: "a\u0007b" },
    ];
    for (const fields of invalid) {
      const res = await putProfile(me, { ...VISIBLE, ...fields });
      expect(res.statusCode, JSON.stringify(fields)).toBe(400);
    }
    const max = await putProfile(me, {
      ...VISIBLE,
      socials: Array.from({ length: 6 }, (_, i) => ({
        kind: "other",
        url: `https://example.com/${i}`,
      })),
    });
    expect(max.statusCode).toBe(200);
  });

  it("refuses to share a CV before one is uploaded", async () => {
    const me = await person();
    const res = await putProfile(me, { ...VISIBLE, shareCv: true });
    expect(res.statusCode).toBe(400);
  });

  it("moderation clears the bio and links and stops sharing the CV", async () => {
    const me = await person();
    expect(
      (await upload("/api/me/public-profile/cv", me, PDF, "cv.pdf", "application/pdf")).statusCode,
    ).toBe(200);
    await putProfile(me, {
      ...VISIBLE,
      bio: "Rude",
      socials: [{ kind: "x", url: "https://x.com/ana" }],
      shareCv: true,
    });
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const res = await app.inject({
      method: "DELETE",
      url: `/api/users/${me}/public-profile`,
      headers: { ...asUser(staff), "idempotency-key": "moderate" },
      payload: { reason: "Offensive bio" },
    });
    expect(res.statusCode).toBe(204);
    const { rows } = await pool.query(
      `SELECT bio, socials, share_cv FROM user_public_profiles WHERE user_id = $1`,
      [me],
    );
    expect(rows[0]).toEqual({ bio: null, socials: [], share_cv: false });
  });
});

describe("profile CV (#935)", () => {
  it("is downloadable by readers only while shared and visible", async () => {
    const me = await person();
    const up = await upload(
      "/api/me/public-profile/cv",
      me,
      PDF,
      "Ana Pérez CV.pdf",
      "application/pdf",
    );
    expect(up.statusCode).toBe(200);
    expect(up.json().cv).toMatchObject({ filename: "Ana Pérez CV.pdf" });
    const key = await cvKey(me);
    expect(key).toMatch(new RegExp(`^profiles/${me}/cv/[0-9a-f]{32}\\.pdf$`));
    expect(await stored(key)).toBe(true);

    // Not shared yet: hidden from readers, still downloadable by the owner.
    await putProfile(me, VISIBLE);
    await savedByReader(me);
    expect((await get(`/api/directory/${me}`, reader)).json().cvUrl).toBeNull();
    expect((await get(`/api/directory/${me}/cv`, reader)).statusCode).toBe(404);
    const own = await get("/api/me/public-profile/cv", me);
    expect(own.statusCode).toBe(200);
    expect(own.headers["content-type"]).toBe("application/pdf");
    expect(own.rawPayload.equals(PDF)).toBe(true);

    const shared = await putProfile(me, { ...VISIBLE, shareCv: true });
    expect(shared.json().preview.cvUrl).toBe("/api/me/public-profile/cv");
    expect((await get(`/api/directory/${me}`, reader)).json().cvUrl).toBe(
      `/api/directory/${me}/cv`,
    );
    const download = await get(`/api/directory/${me}/cv`, reader);
    expect(download.statusCode).toBe(200);
    expect(download.headers["cache-control"]).toBe("private, no-store");
    expect(download.headers["content-disposition"]).toContain(
      "filename*=UTF-8''Ana%20P%C3%A9rez%20CV.pdf",
    );
    expect(download.rawPayload.equals(PDF)).toBe(true);
    // The web viewer reads the file name from a cross-origin blob fetch.
    const crossOrigin = await app.inject({
      method: "GET",
      url: `/api/directory/${me}/cv`,
      headers: { ...asUser(reader), origin: "http://localhost:3001" },
    });
    expect(crossOrigin.headers["access-control-expose-headers"]).toContain("content-disposition");

    // Readers who did not save the person (#935: the same 404 as a hidden
    // profile), anonymous readers, or readers of a hidden profile.
    const participant = await person("Other", "Participant");
    expect((await get(`/api/directory/${me}/cv`, participant)).statusCode).toBe(404);
    expect((await get(`/api/directory/${me}/cv`)).statusCode).toBe(401);
    await putProfile(me, { ...VISIBLE, directoryVisible: false, shareCv: true });
    expect((await get(`/api/directory/${me}/cv`, reader)).statusCode).toBe(404);
  });

  it("rejects non-PDF, oversize and empty uploads and non-attendees", async () => {
    const me = await person();
    const url = "/api/me/public-profile/cv";
    expect((await upload(url, me, PNG, "cv.pdf", "application/pdf")).statusCode).toBe(400);
    const oversize = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload(url, me, oversize, "cv.pdf", "application/pdf")).statusCode).toBe(400);
    expect((await upload(url, me, Buffer.alloc(0), "cv.pdf", "application/pdf")).statusCode).toBe(
      400,
    );
    const outsider = await createUser();
    expect((await upload(url, outsider, PDF, "cv.pdf", "application/pdf")).statusCode).toBe(403);
    expect(await cvKey(me)).toBeNull();
  });

  it("replaces the previous object, replays a retried upload and removes the CV", async () => {
    const me = await person();
    const url = "/api/me/public-profile/cv";
    await upload(url, me, PDF, "first.pdf", "application/pdf");
    const first = await cvKey(me);
    const second = await upload(url, me, PDF, "second.pdf", "application/pdf", "same-cv");
    const replay = await upload(url, me, PDF, "second.pdf", "application/pdf", "same-cv");
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(second.json());
    const current = await cvKey(me);
    expect(current).not.toBe(first);
    expect(await stored(first)).toBe(false);
    expect(await stored(current)).toBe(true);
    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE action = 'public_profile.updated' ORDER BY id`,
    );
    expect(rows.map((row) => row.after.changedFields)).toEqual([["cv"], ["cv"]]);

    await putProfile(me, { ...VISIBLE, shareCv: true });
    const removed = await remove(url, me);
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({ cv: null, shareCv: false });
    expect(await stored(current)).toBe(false);
    expect((await get("/api/me/public-profile/cv", me)).statusCode).toBe(404);
    expect((await remove(url, me)).statusCode).toBe(200);
  });
});

describe("application CV (#935, H11)", () => {
  const CV_FIELD = {
    key: "cv",
    label: { en: "CV", es: "CV", gl: "CV" },
    kind: "file",
    profile_cv: true,
  };

  /** A form whose `cv` field is the profile CV, with one response per call. */
  async function applicationCv(
    userId: number,
    options: {
      status?: string;
      filename?: string;
      template?: Record<string, unknown>[];
      submittedAt?: string;
      field?: string;
    } = {},
  ) {
    const { ensureApplicationFormVersion } = await import("../helpers.js");
    const { putObject } = await import("../../src/lib/storage.js");
    const { rows } = await pool.query(
      `INSERT INTO applications (name, template) VALUES ($1, $2::jsonb) RETURNING id`,
      [`Form ${++keySeq}`, JSON.stringify(options.template ?? [CV_FIELD])],
    );
    const applicationId = rows[0].id as number;
    const key = `uploads/${applicationId}/${userId}/${options.field ?? "cv"}/${crypto.randomUUID()}/${options.filename ?? "Ana CV.pdf"}`;
    await putObject(key, PDF, "application/pdf");
    const status = options.status ?? "confirmed";
    await pool.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses, submitted_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        userId,
        applicationId,
        await ensureApplicationFormVersion(applicationId),
        status,
        JSON.stringify({ [options.field ?? "cv"]: key }),
        status === "draft" ? null : (options.submittedAt ?? new Date().toISOString()),
      ],
    );
    return key;
  }

  it("uses the application PDF, shares it on consent and locks the profile CV", async () => {
    const me = await person();
    // An earlier upload is superseded by the application's CV.
    expect(
      (await upload("/api/me/public-profile/cv", me, PDF, "old.pdf", "application/pdf")).statusCode,
    ).toBe(200);
    await applicationCv(me);

    const profile = (await get("/api/me/public-profile", me)).json();
    expect(profile.cv).toMatchObject({ filename: "Ana CV.pdf", source: "application" });
    expect(profile.shareCv).toBe(false);

    const own = await get("/api/me/public-profile/cv", me);
    expect(own.statusCode).toBe(200);
    expect(own.rawPayload.equals(PDF)).toBe(true);

    // Sharing needs no upload; it remains the person's own choice.
    const shared = await putProfile(me, { ...VISIBLE, shareCv: true });
    expect(shared.statusCode).toBe(200);
    expect(shared.json().preview.cvUrl).toBe("/api/me/public-profile/cv");
    await savedByReader(me);
    expect((await get(`/api/directory/${me}`, reader)).json().cvUrl).toBe(
      `/api/directory/${me}/cv`,
    );
    const download = await get(`/api/directory/${me}/cv`, reader);
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-disposition"]).toContain("Ana%20CV.pdf");
    expect(download.rawPayload.equals(PDF)).toBe(true);

    const replace = await upload(
      "/api/me/public-profile/cv",
      me,
      PDF,
      "new.pdf",
      "application/pdf",
    );
    expect(replace.statusCode).toBe(409);
    expect((await remove("/api/me/public-profile/cv", me)).statusCode).toBe(409);
    expect((await get("/api/me/public-profile", me)).json().cv.source).toBe("application");

    await putProfile(me, { ...VISIBLE, shareCv: false });
    expect((await get(`/api/directory/${me}/cv`, reader)).statusCode).toBe(404);
  });

  it("ignores drafts, non-PDF files and fields not marked as the profile CV", async () => {
    const me = await person();
    await applicationCv(me, { status: "draft" });
    await applicationCv(me, { filename: "cv.docx" });
    // A file question that does not name a CV is never taken as one.
    await applicationCv(me, {
      template: [
        {
          key: "passport",
          label: { en: "ID document", es: "DNI", gl: "DNI" },
          kind: "file",
        },
      ],
      field: "passport",
    });
    expect((await get("/api/me/public-profile", me)).json().cv).toBeNull();
    expect((await putProfile(me, { ...VISIBLE, shareCv: true })).statusCode).toBe(400);
    const up = await upload("/api/me/public-profile/cv", me, PDF, "mine.pdf", "application/pdf");
    expect(up.statusCode).toBe(200);
    expect(up.json().cv).toMatchObject({ filename: "mine.pdf", source: "upload" });
  });

  it("picks up a CV file question without the organizer marking it (#935)", async () => {
    const me = await person();
    await applicationCv(me, {
      template: [
        {
          key: "dni_photo",
          label: { en: "ID photo", es: "Foto DNI", gl: "Foto DNI" },
          kind: "file",
        },
        {
          key: "doc_2",
          label: { en: "Your résumé", es: "Tu currículum", gl: "O teu currículo" },
          kind: "file",
        },
      ],
      field: "doc_2",
      filename: "Mi cv.pdf",
    });
    const profile = (await get("/api/me/public-profile", me)).json();
    expect(profile.cv).toMatchObject({ filename: "Mi cv.pdf", source: "application" });
    // Read-only on the profile.
    const up = await upload("/api/me/public-profile/cv", me, PDF, "x.pdf", "application/pdf");
    expect(up.statusCode).toBe(409);
    expect((await remove("/api/me/public-profile/cv", me)).statusCode).toBe(409);
    // A field keyed `cv_upload` matches too, and the marked field wins over a CV-named one.
    const other = await person("Eva", "Ruiz");
    await applicationCv(other, {
      template: [
        { key: "cv_upload", label: { en: "Upload", es: "Sube", gl: "Sube" }, kind: "file" },
      ],
      field: "cv_upload",
    });
    expect((await get("/api/me/public-profile", other)).json().cv.source).toBe("application");
  });

  it("takes the most recently submitted application", async () => {
    const me = await person();
    await applicationCv(me, { filename: "older.pdf", submittedAt: "2026-01-01T00:00:00Z" });
    await applicationCv(me, { filename: "newer.pdf", submittedAt: "2026-02-01T00:00:00Z" });
    expect((await get("/api/me/public-profile", me)).json().cv.filename).toBe("newer.pdf");
  });

  it("allows the flag on one file field per form only", async () => {
    const { templateSchema } = await import("../../src/modules/applications/schemas.js");
    expect(templateSchema.safeParse([CV_FIELD]).success).toBe(true);
    expect(
      templateSchema.safeParse([{ ...CV_FIELD, kind: "text", profile_cv: true }]).success,
    ).toBe(false);
    expect(templateSchema.safeParse([CV_FIELD, { ...CV_FIELD, key: "cv2" }]).success).toBe(false);
  });
});

describe("account photo (#934)", () => {
  it("is stored privately and served only to permitted readers", async () => {
    const me = await person();
    const up = await upload("/api/me/photo", me, PNG, "me.gif", "image/gif");
    expect(up.statusCode).toBe(200);
    const key = await photoKey(me);
    expect(key).toMatch(new RegExp(`^profiles/${me}/photo/[0-9a-f]{32}\\.png$`));
    const image = `/api/users/${me}/photo?v=${key?.split("/").pop()?.slice(0, 12)}`;
    expect(up.json()).toEqual({ image });
    expect((await get("/api/me", me)).json().image).toBe(image);

    const own = await get(image, me);
    expect(own.statusCode).toBe(200);
    expect(own.headers["content-type"]).toBe("image/png");
    expect(own.headers["x-content-type-options"]).toBe("nosniff");
    expect(own.headers["cache-control"]).toBe("private, max-age=300");
    expect(own.rawPayload.equals(PNG)).toBe(true);

    // A reader who saved the person sees it only while the profile is visible
    // with the photo on (#935).
    expect((await get(image)).statusCode).toBe(401);
    await savedByReader(me);
    expect((await get(image, reader)).statusCode).toBe(404);
    await putProfile(me, VISIBLE);
    expect((await get(image, reader)).statusCode).toBe(404);
    expect((await get(`/api/directory/${me}`, reader)).json().photoUrl).toBeNull();
    await putProfile(me, { ...VISIBLE, showPhoto: true });
    expect((await get(`/api/directory/${me}`, reader)).json().photoUrl).toBe(image);
    expect((await get(image, reader)).statusCode).toBe(200);
    const participant = await person("Other", "Participant");
    expect((await get(image, participant)).statusCode).toBe(404);

    // Staff who read users see it regardless of the public profile.
    await putProfile(me, VISIBLE);
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    expect((await get(image, staff)).statusCode).toBe(200);
    expect((await get(`/api/users/${me}`, staff)).json().image).toBe(image);
  });

  it("turns on the profile's photo switch only when the profile editor asks for it", async () => {
    const me = await person();
    const profile = async () => (await get("/api/me/public-profile", me)).json();
    const shown = "/api/me/photo?showOnProfile=true";
    const profileAudits = async () =>
      (
        await pool.query(
          `SELECT after FROM audit_log
            WHERE entity_type = 'user_public_profile' AND entity_id = $1 ORDER BY id`,
          [String(me)],
        )
      ).rows.map((row) => row.after);

    await upload("/api/me/photo", me, PNG, "a.png", "image/png");
    expect((await profile()).showPhoto).toBe(false);

    expect((await upload(shown, me, PDF, "a.png", "image/png")).statusCode).toBe(400);
    expect((await profile()).showPhoto).toBe(false);
    expect(await profileAudits()).toEqual([]);

    expect((await upload(shown, me, WEBP, "b.webp", "image/webp")).statusCode).toBe(200);
    expect(await profile()).toMatchObject({
      showPhoto: true,
      directoryVisible: false,
      consentedAt: null,
      showProject: true,
    });
    expect(await profileAudits()).toEqual([
      { directoryVisible: false, changedFields: ["showPhoto"] },
    ]);

    await upload(shown, me, PNG, "c.png", "image/png");
    expect(await profileAudits()).toHaveLength(1);
  });

  it("keeps the rest of the profile, and removing the photo never turns the switch on", async () => {
    const me = await person();
    await putProfile(me, { ...VISIBLE, headline: "Robots", showSurname: true });
    await upload("/api/me/photo", me, PNG, "a.png", "image/png");
    await remove("/api/me/photo", me);
    const read = async () => (await get("/api/me/public-profile", me)).json();
    expect((await read()).showPhoto).toBe(false);

    await upload("/api/me/photo?showOnProfile=true", me, PNG, "a.png", "image/png");
    expect(await read()).toMatchObject({
      directoryVisible: true,
      showSurname: true,
      showPhoto: true,
      headline: "Robots",
    });
  });

  it("stores nothing when the caller cannot have a public profile", async () => {
    const outsider = await createUser({ email: "outsider@files.test" });
    const refused = await upload(
      "/api/me/photo?showOnProfile=true",
      outsider,
      PNG,
      "a.png",
      "image/png",
    );
    expect(refused.statusCode).toBe(403);
    expect(await photoKey(outsider)).toBeNull();
  });

  it("shows scanner operators every roster photo, shared publicly or not", async () => {
    const me = await person();
    const image = (await upload("/api/me/photo", me, PNG, "me.png", "image/png")).json().image;
    const operator = await createUserWithCapabilities([CAPABILITIES.ACCREDIT_SCAN]);
    const rosterPhoto = async () =>
      (await get("/api/scanner/snapshot", operator))
        .json()
        .people.find((entry: { userId: number }) => entry.userId === me).photoUrl;

    // No public profile at all: staff still identify the person.
    expect(await rosterPhoto()).toBe(image);
    expect((await get(image, operator)).statusCode).toBe(200);

    await putProfile(me, VISIBLE);
    expect(await rosterPhoto()).toBe(image);
    expect((await get(image, operator)).statusCode).toBe(200);

    await putProfile(me, { ...VISIBLE, directoryVisible: false, showPhoto: true });
    expect(await rosterPhoto()).toBe(image);
    expect((await get(image, operator)).statusCode).toBe(200);

    // The switch still hides it from attendees without a staff capability.
    const attendee = await person();
    expect((await get(image, attendee)).statusCode).toBe(404);
  });

  it("rejects unsupported, oversize and empty images and the old URL field", async () => {
    const me = await person();
    const url = "/api/me/photo";
    expect(
      (await upload(url, me, Buffer.from("GIF89a...."), "a.gif", "image/gif")).statusCode,
    ).toBe(400);
    expect((await upload(url, me, PDF, "a.png", "image/png")).statusCode).toBe(400);
    const oversize = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload(url, me, oversize, "a.png", "image/png")).statusCode).toBe(400);
    expect((await upload(url, me, Buffer.alloc(0), "a.png", "image/png")).statusCode).toBe(400);
    const patch = await app.inject({
      method: "PATCH",
      url: "/api/me",
      headers: asUser(me),
      payload: { image: "https://tracker.example/pixel.png" },
    });
    expect(patch.statusCode).toBe(400);
    expect(await photoKey(me)).toBeNull();
  });

  it("deletes the replaced object, replays a retried upload and removes the photo", async () => {
    const me = await person();
    await upload("/api/me/photo", me, PNG, "a.png", "image/png");
    const first = await photoKey(me);
    const second = await upload("/api/me/photo", me, WEBP, "b.webp", "image/webp", "same-photo");
    const replay = await upload("/api/me/photo", me, WEBP, "b.webp", "image/webp", "same-photo");
    expect(replay.json()).toEqual(second.json());
    const current = await photoKey(me);
    expect(current).toMatch(/\.webp$/);
    expect(await stored(first)).toBe(false);
    expect(await stored(current)).toBe(true);
    expect((await get(second.json().image, me)).headers["content-type"]).toBe("image/webp");

    const removed = await remove("/api/me/photo", me);
    expect(removed.json()).toEqual({ image: null });
    expect(await stored(current)).toBe(false);
    expect((await get(second.json().image, me)).statusCode).toBe(404);
    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'user' AND entity_id = $1 ORDER BY id`,
      [String(me)],
    );
    expect(rows.map((row) => row.action)).toEqual([
      "user.photo_updated",
      "user.photo_updated",
      "user.photo_removed",
    ]);
  });
});

describe("staff photo management (#934, H8)", () => {
  it("lets user staff replace and remove someone's photo, audited as an admin change", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const subject = await person();
    await upload("/api/me/photo", subject, PNG, "own.png", "image/png");
    const own = await photoKey(subject);

    const url = `/api/users/${subject}/photo`;
    const first = await upload(url, staff, WEBP, "b.webp", "image/webp", "staff-photo");
    expect(first.statusCode).toBe(200);
    const replay = await upload(url, staff, WEBP, "b.webp", "image/webp", "staff-photo");
    expect(replay.json()).toEqual(first.json());
    const current = await photoKey(subject);
    expect(current).toMatch(new RegExp(`^profiles/${subject}/photo/.+\\.webp$`));
    expect(first.json().image).toMatch(new RegExp(`^/api/users/${subject}/photo\\?v=`));
    expect(await stored(own)).toBe(false);
    expect(await stored(current)).toBe(true);

    const removed = await remove(url, staff);
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toEqual({ image: null });
    expect(await photoKey(subject)).toBeNull();
    expect(await stored(current)).toBe(false);
    expect((await remove(url, staff)).json()).toEqual({ image: null });

    const { rows } = await pool.query(
      `SELECT action, actor_id, source FROM audit_log
        WHERE entity_type = 'user' AND entity_id = $1 ORDER BY id`,
      [String(subject)],
    );
    expect(rows).toEqual([
      { action: "user.photo_updated", actor_id: subject, source: "participant" },
      { action: "user.photo_updated", actor_id: staff, source: "admin" },
      { action: "user.photo_removed", actor_id: staff, source: "admin" },
    ]);
  });

  it("refuses readers without users:write, unknown and out-of-scope accounts, and removals", async () => {
    const subject = await person();
    const url = `/api/users/${subject}/photo`;
    const readOnly = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    expect((await upload(url, readOnly, PNG, "a.png", "image/png")).statusCode).toBe(403);
    expect((await remove(url, subject)).statusCode).toBe(403);

    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    expect((await upload(url, staff, Buffer.from("nope"), "a.gif", "image/gif")).statusCode).toBe(
      400,
    );
    expect(
      (await upload("/api/users/999999/photo", staff, PNG, "a.png", "image/png")).statusCode,
    ).toBe(404);

    // An ordinary operator cannot see synthetic review accounts (H8 fixture scope).
    const fixture = await person("Test", "Account");
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixture]);
    expect(
      (await upload(`/api/users/${fixture}/photo`, staff, PNG, "a.png", "image/png")).statusCode,
    ).toBe(404);
    expect(await photoKey(fixture)).toBeNull();

    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [subject]);
    expect((await upload(url, staff, PNG, "a.png", "image/png")).statusCode).toBe(409);
    expect((await remove(url, staff)).statusCode).toBe(409);
    expect(await photoKey(subject)).toBeNull();
  });
});

describe("account removal and export (H54)", () => {
  it("exports photo and profile metadata, then removal deletes every profile object", async () => {
    const admin = await createUserWithCapabilities(["*"]);
    const me = await person();
    await upload("/api/me/photo", me, PNG, "a.png", "image/png");
    await upload("/api/me/public-profile/cv", me, PDF, "cv.pdf", "application/pdf");
    await putProfile(me, {
      ...VISIBLE,
      bio: "Exported",
      socials: [{ kind: "linkedin", url: "linkedin.com/in/ana" }],
      shareCv: true,
    });
    const photo = await photoKey(me);
    const cv = await cvKey(me);

    const { buildExportBundle } = await import("../../src/modules/exports/bundle.js");
    const bundle = await buildExportBundle(me);
    expect((bundle.subject as Record<string, unknown>).photo).toMatchObject({
      contentType: "image/png",
      uploadedAt: expect.any(Date),
    });
    expect(bundle.publicProfile).toMatchObject({
      bio: "Exported",
      socials: [{ kind: "linkedin", url: "https://linkedin.com/in/ana" }],
      share_cv: true,
      cv_filename: "cv.pdf",
    });

    // Operational history forces anonymization, which keeps no users row identity.
    await pool.query(`UPDATE users SET badge_id = 'B-FILES-ANON' WHERE id = $1`, [me]);
    await pool.query(
      `INSERT INTO check_in_logs (user_id, badge_id, staff_id) VALUES ($1, 'B-FILES-ANON', $2)`,
      [me, admin],
    );
    const created = await app.inject({
      method: "POST",
      url: "/api/exports/requests",
      headers: asUser(admin),
      payload: { subjectUserId: me, type: "deletion" },
    });
    expect(created.statusCode).toBe(201);
    const { processDataSubjectRequest } = await import("../../src/modules/exports/worker.js");
    await processDataSubjectRequest(created.json().id);
    expect(await stored(photo)).toBe(false);
    expect(await stored(cv)).toBe(false);
    const { rows } = await pool.query(`SELECT photo_key FROM users WHERE id = $1`, [me]);
    expect(rows[0]?.photo_key ?? null).toBeNull();
  });
});

describe("user-management moderation (#935)", () => {
  function staffPut(
    staff: number,
    userId: number,
    payload: Record<string, unknown>,
    key = `sp-${++keySeq}`,
  ) {
    return app.inject({
      method: "PUT",
      url: `/api/users/${userId}/public-profile`,
      headers: { ...asUser(staff), "idempotency-key": key },
      payload,
    });
  }

  it("reads anyone's profile with users:read, shared or not", async () => {
    const me = await person();
    await putProfile(me, { ...VISIBLE, directoryVisible: false, headline: "Hidden headline" });
    const staffReader = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    const res = await get(`/api/users/${me}/public-profile`, staffReader);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      directoryVisible: false,
      headline: "Hidden headline",
      preview: { displayName: "Ana P.", headline: "Hidden headline" },
    });

    const participant = await person("Other", "Participant");
    expect((await get(`/api/users/${me}/public-profile`, participant)).statusCode).toBe(403);
    expect((await get("/api/users/999999/public-profile", staffReader)).statusCode).toBe(404);
  });

  it("refuses staff turning on any sharing switch but lets them turn switches off", async () => {
    const me = await person();
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    expect(
      (await upload("/api/me/public-profile/cv", me, PDF, "cv.pdf", "application/pdf")).statusCode,
    ).toBe(200);
    const owned = { ...VISIBLE, showProject: false, showGithub: false };
    await putProfile(me, owned);

    for (const field of ["showSurname", "showPhoto", "showProject", "showGithub", "shareCv"]) {
      const res = await staffPut(staff, me, { ...owned, [field]: true });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("profile_consent_required");
    }
    const { rows } = await pool.query(
      `SELECT show_surname, show_photo, show_project, show_github, share_cv
         FROM user_public_profiles WHERE user_id = $1`,
      [me],
    );
    expect(Object.values(rows[0])).toEqual([false, false, false, false, false]);

    await putProfile(me, { ...owned, showSurname: true, shareCv: true });
    const off = await staffPut(staff, me, { ...owned, shareCv: false });
    expect(off.statusCode).toBe(200);
    expect(off.json()).toMatchObject({ showSurname: false, shareCv: false });
  });

  it("edits with the owner's validation, stops sharing, and audits as admin", async () => {
    const me = await person();
    await putProfile(me, { ...VISIBLE, headline: "Rude", bio: "Rude bio" });
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const staffReader = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);

    expect((await staffPut(staffReader, me, { ...VISIBLE, headline: null })).statusCode).toBe(403);
    expect((await staffPut(staff, 999_999, VISIBLE)).statusCode).toBe(404);
    const invalid = await staffPut(staff, me, {
      ...VISIBLE,
      socials: [{ kind: "x", url: "http://x.com/a" }],
    });
    expect(invalid.statusCode).toBe(400);

    const body = { ...VISIBLE, directoryVisible: false, headline: null, bio: null };
    const edited = await staffPut(staff, me, body, "moderate-1");
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ directoryVisible: false, headline: null, bio: null });
    // A retry with the same key replays the response and writes nothing new.
    const replay = await staffPut(staff, me, body, "moderate-1");
    expect(replay.json()).toEqual(edited.json());
    const { rows } = await pool.query(
      `SELECT actor_id, source, before, after FROM audit_log
        WHERE action = 'public_profile.updated' AND actor_id = $1`,
      [staff],
    );
    expect(rows).toEqual([
      {
        actor_id: staff,
        source: "admin",
        before: { directoryVisible: true },
        after: { directoryVisible: false, changedFields: ["directoryVisible", "headline", "bio"] },
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Rude");

    // Sharing is the person's own consent: staff can never turn it on.
    const optIn = await staffPut(staff, me, VISIBLE);
    expect(optIn.statusCode).toBe(409);
    expect(optIn.json().error.code).toBe("profile_consent_required");
  });

  it("reads an unshared CV and removes it, audited", async () => {
    const me = await person();
    await upload("/api/me/public-profile/cv", me, PDF, "cv.pdf", "application/pdf");
    const key = await cvKey(me);
    await putProfile(me, { ...VISIBLE, shareCv: true });
    const staff = await createUserWithCapabilities([
      CAPABILITIES.USERS_READ,
      CAPABILITIES.USERS_WRITE,
    ]);
    const profile = (await get(`/api/users/${me}/public-profile`, staff)).json();
    expect(profile.preview.cvUrl).toBe(`/api/users/${me}/public-profile/cv`);
    const download = await get(`/api/users/${me}/public-profile/cv`, staff);
    expect(download.statusCode).toBe(200);
    expect(download.rawPayload.equals(PDF)).toBe(true);

    const staffReader = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    expect((await remove(`/api/users/${me}/public-profile/cv`, staffReader)).statusCode).toBe(403);
    expect((await remove("/api/users/999999/public-profile/cv", staff)).statusCode).toBe(404);
    const removed = await remove(`/api/users/${me}/public-profile/cv`, staff);
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({ cv: null, shareCv: false });
    expect(await stored(key)).toBe(false);
    expect((await get(`/api/users/${me}/public-profile/cv`, staff)).statusCode).toBe(404);
    const { rows } = await pool.query(
      `SELECT source, after FROM audit_log WHERE action = 'public_profile.updated' AND actor_id = $1`,
      [staff],
    );
    expect(rows).toEqual([
      { source: "admin", after: { directoryVisible: true, changedFields: ["cv", "shareCv"] } },
    ]);
  });

  it("allows staff to edit hidden fields after event access ends, but refuses account removal", async () => {
    const me = await person();
    await putProfile(me, { ...VISIBLE, directoryVisible: false });
    await pool.query("DELETE FROM user_roles WHERE user_id = $1", [me]);
    const staff = await createUserWithCapabilities([
      CAPABILITIES.USERS_READ,
      CAPABILITIES.USERS_WRITE,
    ]);
    expect(
      (await staffPut(staff, me, { ...VISIBLE, directoryVisible: false, bio: "Corrected" }))
        .statusCode,
    ).toBe(200);
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [me]);
    expect((await staffPut(staff, me, { ...VISIBLE, directoryVisible: false })).statusCode).toBe(
      409,
    );
    expect((await remove(`/api/users/${me}/public-profile/cv`, staff)).statusCode).toBe(409);
  });

  it("enforces synthetic subject boundaries for profile and CV reads and writes", async () => {
    const real = await person();
    const fixture = await person("Synthetic", "Participant");
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [fixture]);
    const staff = await createUserWithCapabilities([
      CAPABILITIES.USERS_READ,
      CAPABILITIES.USERS_WRITE,
    ]);
    const syntheticStaff = await createUserWithCapabilities([
      CAPABILITIES.USERS_READ,
      CAPABILITIES.USERS_WRITE,
    ]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [syntheticStaff]);
    for (const path of [
      `/api/users/${fixture}/public-profile`,
      `/api/users/${fixture}/public-profile/cv`,
    ]) {
      expect((await get(path, staff)).statusCode).toBe(404);
    }
    expect((await staffPut(staff, fixture, VISIBLE)).statusCode).toBe(404);
    expect((await get(`/api/users/${real}/public-profile`, syntheticStaff)).statusCode).toBe(403);
    expect((await staffPut(syntheticStaff, real, VISIBLE)).statusCode).toBe(403);
    const legacy = await app.inject({
      method: "DELETE",
      url: `/api/users/${fixture}/public-profile`,
      headers: { ...asUser(staff), "idempotency-key": "legacy-fixture" },
      payload: { reason: "Moderation" },
    });
    expect(legacy.statusCode).toBe(404);
  });
});

describe("helper profile files for help desk readers (H61, H63)", () => {
  async function publishedHelper(shareCv: boolean) {
    const me = await person("Hana", "Helper");
    await pool.query(`UPDATE users SET account_state = 'active' WHERE id = $1`, [me]);
    const role = await createRole([CAPABILITIES.HELPDESK_OFFER]);
    await pool.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [me, role]);
    expect(
      (await upload("/api/me/public-profile/cv", me, PDF, "cv.pdf", "application/pdf")).statusCode,
    ).toBe(200);
    expect((await upload("/api/me/photo", me, PNG, "me.png", "image/png")).statusCode).toBe(200);
    // Hidden from badge scans: helper publication alone is the consent.
    const saved = await putProfile(me, {
      ...VISIBLE,
      directoryVisible: false,
      showPhoto: true,
      shareCv,
    });
    expect(saved.statusCode).toBe(200);
    const t = await pool.query(
      `INSERT INTO help_topics (name, name_key) VALUES ('Go', 'go') RETURNING id`,
    );
    await pool.query(
      `INSERT INTO helper_profiles (user_id, published, published_at) VALUES ($1, true, now())`,
      [me],
    );
    await pool.query(`INSERT INTO helper_topics (user_id, topic_id) VALUES ($1, $2)`, [
      me,
      t.rows[0].id,
    ]);
    return me;
  }

  it("serves a published helper's shared CV and photo to help desk readers without a scan", async () => {
    const me = await publishedHelper(true);
    const desk = await createUserWithCapabilities([CAPABILITIES.HELPDESK_REQUEST]);
    const cv = await get(`/api/directory/${me}/cv`, desk);
    expect(cv.statusCode).toBe(200);
    expect(cv.rawPayload.equals(PDF)).toBe(true);
    expect((await get(`/api/users/${me}/photo`, desk)).statusCode).toBe(200);
  });

  it("keeps everything else scan-gated", async () => {
    const me = await publishedHelper(true);
    const noCap = await createUserWithCapabilities([]);
    expect((await get(`/api/directory/${me}/cv`, noCap)).statusCode).toBe(404);
    expect((await get(`/api/users/${me}/photo`, noCap)).statusCode).toBe(404);

    const desk = await createUserWithCapabilities([CAPABILITIES.HELPDESK_REQUEST]);
    await pool.query(`UPDATE helper_profiles SET published = false WHERE user_id = $1`, [me]);
    expect((await get(`/api/directory/${me}/cv`, desk)).statusCode).toBe(404);
    expect((await get(`/api/users/${me}/photo`, desk)).statusCode).toBe(404);
  });

  it("honors the helper's own CV switch", async () => {
    const me = await publishedHelper(false);
    const desk = await createUserWithCapabilities([CAPABILITIES.HELPDESK_REQUEST]);
    expect((await get(`/api/directory/${me}/cv`, desk)).statusCode).toBe(404);
  });
});
