import { DISCORD_PROFILE_URL } from "@hackos/shared/discord-link";
import type { I18nText } from "@hackos/shared/questions";
import { ACCOUNT_LINK_KINDS, isAccountLink } from "@hackos/shared/social-links";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { photoUrl, safePdfFilename } from "../../lib/profile-files.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../runtime/errors.js";
import { hasEventAccess, highestVisibleRoleNameSql } from "../access/role.js";
import { ENTERPRISE_HAS_SYNTHETIC } from "../sponsor-access/fixture-scope.js";
import { readPublishedMentor } from "./mentor.js";
import type { PublicProfileInput, SocialLink } from "./schemas.js";

/**
 * #934, #935: `entrySql` is the complete list of fields a reader can see; anything else about a
 * person (email, badge, intolerances, presence, teammates, storage keys) must never leave this
 * module.
 */
export interface DirectoryEntry {
  userId: number;
  displayName: string;
  photoUrl: string | null;
  headline: string | null;
  bio: string | null;
  locationNote: string | null;
  socials: SocialLink[];
  /** H8 */
  roleName: string | null;
  cvUrl: string | null;
  projects: DirectoryProject[];
  /** Deprecated: app builds that predate `projects` read it. */
  project: DirectoryProject | null;
  challenges: { id: number; name: string }[];
  mentor: { expertise: string[] } | null;
  helpTopics: { id: number; name: string }[];
  activities: DirectoryActivity[];
  /** Every visible company the person represents, oldest membership first. */
  enterprises: {
    id: number;
    name: string;
    logoUrl: string | null;
    logoNegativeUrl: string | null;
  }[];
}

export interface DirectoryActivity {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  locationI18n: I18nText | null;
}

export interface DirectoryProject {
  kind: "project";
  id: number;
  name: string;
  challengeIds: number[];
}

interface EntryRow {
  user_id: number;
  display_name: string;
  photo_key: string | null;
  headline: string | null;
  bio: string | null;
  location_note: string | null;
  role_name: string | null;
  socials: SocialLink[];
  has_cv: boolean;
  projects: DirectoryProject[];
  challenges: DirectoryEntry["challenges"];
  help_topics: DirectoryEntry["helpTopics"];
  activities: DirectoryActivity[];
  enterprises: DirectoryEntry["enterprises"];
}

/**
 * #935: canceled and disqualified queue entries do not count, and `show_project` off suppresses
 * projects and challenges alike.
 */
const SHOWN_REPOS_SQL = `
  SELECT r.id, r.name
    FROM submissions s
    JOIN repos r ON r.id = s.repo_id
   WHERE p.show_project
     AND s.user_id = u.id
     AND s.status = 'active'
     AND r.event_key = current_edition()
     AND r.is_test_account = false`;

const CHALLENGE_OF_PROJECTS = `c.visibility='visible' AND c.is_test_account=false
 AND c.event_key = current_edition()
 AND (
   EXISTS(SELECT 1 FROM project_challenges pc WHERE pc.challenge_id=c.id
     AND pc.repo_id IN(SELECT id FROM (${SHOWN_REPOS_SQL}) sr))
   OR EXISTS(SELECT 1 FROM queue_entries qe WHERE qe.challenge_id=c.id AND qe.status NOT IN('cancelled','disqualified')
     AND qe.repo_id IN(SELECT id FROM (${SHOWN_REPOS_SQL}) sr))
 )`;

/**
 * #935: whole words only, with `_` and digits as borders (`cv_file`), so "resumen" does not
 * match.
 */
const CV_NAME_PATTERN =
  "(^|[^[:alpha:]])(cv|curriculum|curr[ií]culum|curr[ií]culo|resume|r[eé]sum[eé])([^[:alpha:]]|$)";

/**
 * #935, H11: other file fields (ID documents, certificates) must never be picked. The
 * `profile_cv` field wins over a CV-named one, and the key must sit under that response's own
 * upload prefix.
 */
function formCvSql(userId: string): string {
  return `
  SELECT r.responses ->> f.key AS key, r.submitted_at
    FROM application_responses r
    JOIN applications a ON a.id = r.application_id
    CROSS JOIN LATERAL ROWS FROM (
      jsonb_to_recordset(
        CASE WHEN jsonb_typeof(a.template) = 'array' THEN a.template ELSE '[]'::jsonb END
      ) AS (key text, kind text, profile_cv boolean, label jsonb)
    ) WITH ORDINALITY AS f
   WHERE r.user_id = ${userId}
     AND r.status <> 'draft'
     AND r.submitted_at IS NOT NULL
     AND f.kind = 'file'
     AND (
       COALESCE(f.profile_cv, false)
       OR f.key ~* '${CV_NAME_PATTERN}'
       OR COALESCE(f.label::text, '') ~* '${CV_NAME_PATTERN}'
     )
     AND r.responses ->> f.key LIKE 'uploads/' || r.application_id || '/' || r.user_id || '/%'
     AND lower(r.responses ->> f.key) LIKE '%.pdf'
   ORDER BY COALESCE(f.profile_cv, false) DESC, r.submitted_at DESC, r.id DESC, f.ordinality
   LIMIT 1`;
}

interface FormCv {
  key: string;
  filename: string;
  submittedAt: Date;
}

async function readFormCv(db: Queryable, userId: number): Promise<FormCv | null> {
  const { rows } = await db.query<{ key: string; submitted_at: Date }>(formCvSql("$1"), [userId]);
  if (!rows[0]) return null;
  return {
    key: rows[0].key,
    filename: safePdfFilename(rows[0].key.split("/").pop()),
    submittedAt: rows[0].submitted_at,
  };
}

const DISPLAY_NAME_JOIN = `
  CROSS JOIN LATERAL (
    SELECT btrim(
             u.name || CASE
               WHEN NULLIF(btrim(u.surname), '') IS NULL THEN ''
               WHEN p.show_surname THEN ' ' || btrim(u.surname)
               ELSE ' ' || left(btrim(u.surname), 1) || '.'
             END
           ) AS display_name
  ) e`;

const ACCOUNT_KINDS_SQL = ACCOUNT_LINK_KINDS.map((kind) => `'${kind}'`).join(", ");

/**
 * The GitHub and Discord links are the linked accounts, never typed text. `profiles` is the stored
 * table or the owner's unsaved preview.
 */
function entrySql(profiles: string, mentorOnly = false): string {
  return `
  SELECT u.id AS user_id,
         e.display_name,
         CASE WHEN p.show_photo THEN u.photo_key END AS photo_key,
         p.headline,
         p.bio,
         p.location_note,
         ${highestVisibleRoleNameSql("u.id")} AS role_name,
         COALESCE((SELECT jsonb_agg(s) FROM jsonb_array_elements(p.socials) s
                    WHERE s->>'kind' NOT IN (${ACCOUNT_KINDS_SQL})), '[]'::jsonb)
         || COALESCE((SELECT jsonb_build_array(
                        jsonb_build_object('kind', 'github', 'url', 'https://github.com/' || ga.login))
                        FROM github_accounts ga
                       WHERE ga.user_id = u.id AND p.show_github AND ${!mentorOnly}), '[]'::jsonb)
         || COALESCE((SELECT jsonb_build_array(
                        jsonb_build_object('kind', 'discord', 'name', '@' || da.username,
                                           'url', '${DISCORD_PROFILE_URL}' || da.discord_user_id))
                        FROM discord_accounts da
                       WHERE da.user_id = u.id AND p.show_discord AND ${!mentorOnly}), '[]'::jsonb) AS socials,
         (p.share_cv AND COALESCE(fcv.key, p.cv_key) IS NOT NULL) AS has_cv,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('kind', 'project', 'id', sr.id, 'name', sr.name, 'challengeIds',
                    COALESCE((
                      SELECT jsonb_agg(c.id ORDER BY c.title, c.id)
                        FROM challenges c
                       WHERE c.visibility = 'visible' AND c.is_test_account = false
                         AND c.event_key = current_edition()
                         AND (EXISTS (SELECT 1 FROM project_challenges pc
                                       WHERE pc.challenge_id = c.id AND pc.repo_id = sr.id)
                           OR EXISTS (SELECT 1 FROM queue_entries qe
                                       WHERE qe.challenge_id = c.id AND qe.repo_id = sr.id
                                         AND qe.status NOT IN ('cancelled', 'disqualified')))
                    ), '[]'::jsonb)) ORDER BY sr.id)
             FROM (${SHOWN_REPOS_SQL}) sr
         ), '[]'::jsonb) AS projects,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.title) ORDER BY c.title, c.id)
             FROM challenges c
            WHERE ${CHALLENGE_OF_PROJECTS}
         ), '[]'::jsonb) AS challenges,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) ORDER BY lower(t.name), t.id)
             FROM helper_profiles hp
             JOIN helper_topics ht ON ht.user_id = hp.user_id AND ht.event_key = hp.event_key
             JOIN help_topics t ON t.id = ht.topic_id
            WHERE hp.user_id = u.id AND hp.published AND hp.event_key = current_edition()
         ), '[]'::jsonb) AS help_topics,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'startsAt', s.starts_at,
                                               'endsAt', s.ends_at, 'location', s.location,
                                               'locationI18n', s.location_i18n)
                            ORDER BY s.starts_at, s.id)
             FROM schedule_speakers ss
             JOIN schedule s ON s.id = ss.schedule_id
            WHERE ss.user_id = u.id AND ${!mentorOnly} AND s.event_key = current_edition()
              AND s.visibility = 'shown'
              AND (s.publish_at IS NULL OR s.publish_at <= now())
              AND cardinality(s.audiences) = 0
         ), '[]'::jsonb) AS activities,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'logoUrl', m.logo_url, 'logoNegativeUrl', m.logo_negative_url) ORDER BY m.sp_id)
             FROM (SELECT e.id, e.name, e.logo_url, e.logo_negative_url, min(sp.id) AS sp_id
                     FROM sponsors sp
                     JOIN enterprises e ON e.id = sp.enterprise_id
                    WHERE sp.user_id = u.id AND ${!mentorOnly} AND e.event_key = current_edition() AND e.visibility = 'visible' AND NOT ${ENTERPRISE_HAS_SYNTHETIC}
                    GROUP BY e.id, e.name, e.logo_url, e.logo_negative_url) m
         ), '[]'::jsonb) AS enterprises
    FROM ${profiles}
    JOIN users u ON u.id = p.user_id
    ${DISPLAY_NAME_JOIN}
    LEFT JOIN LATERAL (${formCvSql("u.id")}) fcv ON true`;
}

const VISIBLE_WHERE = `
  p.directory_visible
  AND u.is_test_account = false
  AND EXISTS (SELECT 1 FROM user_event_access a WHERE a.user_id = u.id)`;

function toEntry(row: EntryRow, cvPath = `/api/directory/${row.user_id}/cv`): DirectoryEntry {
  const userId = Number(row.user_id);
  const projects = row.projects.map(({ kind, id, name, challengeIds }) => ({
    kind,
    id: Number(id),
    name,
    challengeIds: challengeIds.map(Number),
  }));
  return {
    userId,
    displayName: row.display_name,
    photoUrl: photoUrl(userId, row.photo_key),
    headline: row.headline,
    bio: row.bio,
    locationNote: row.location_note,
    roleName: row.role_name,
    socials: row.socials.map(({ kind, url, name }) => ({ kind, url, ...(name && { name }) })),
    cvUrl: row.has_cv ? cvPath : null,
    projects,
    project: projects[0] ?? null,
    challenges: row.challenges.map((c) => ({ id: Number(c.id), name: c.name })),
    mentor: null,
    helpTopics: (row.help_topics ?? []).map((t) => ({ id: Number(t.id), name: t.name })),
    activities: (row.activities ?? []).map((a) => ({
      id: Number(a.id),
      title: a.title,
      startsAt: new Date(a.startsAt).toISOString(),
      endsAt: new Date(a.endsAt).toISOString(),
      location: a.location ?? null,
      locationI18n: a.locationI18n ?? null,
    })),
    enterprises: (row.enterprises ?? []).map((e) => ({
      id: Number(e.id),
      name: e.name,
      logoUrl: e.logoUrl ?? null,
      logoNegativeUrl: e.logoNegativeUrl ?? null,
    })),
  };
}

/**
 * A published mentor without the networking opt-in exposes only the default display name
 * (surname initial) and expertise.
 */
const MENTOR_ONLY_PROFILE = `(SELECT user_id, false AS directory_visible, false AS show_surname,
    false AS show_photo, false AS show_project, false AS show_github,
    false AS show_discord, NULL::text AS headline, NULL::text AS bio,
    NULL::text AS location_note, '[]'::jsonb AS socials, false AS share_cv, NULL::text AS cv_key
    FROM mentor_profiles WHERE published) p`;

export async function photoPublishedInDirectory(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM user_public_profiles p JOIN users u ON u.id = p.user_id
      WHERE ${VISIBLE_WHERE} AND p.show_photo AND u.id = $1`,
    [userId],
  );
  return rows.length > 0;
}

/**
 * H44, H48: these people are already listed publicly to attendees, so their profile card is too.
 */
async function sharedOnPublicSurface(
  db: Queryable,
  userIds: number[],
  requirePhoto: boolean,
): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT u.id FROM user_public_profiles p JOIN users u ON u.id = p.user_id
      WHERE ${VISIBLE_WHERE} ${requirePhoto ? "AND p.show_photo" : ""} AND u.id = ANY($1::int[])
        AND (EXISTS (
         SELECT 1 FROM schedule_speakers ss JOIN schedule s ON s.id = ss.schedule_id
          WHERE ss.user_id = u.id AND s.visibility = 'shown'
            AND s.event_key = current_edition()
            AND (s.publish_at IS NULL OR s.publish_at <= now())
            AND cardinality(s.audiences) = 0)
       OR EXISTS (
         SELECT 1 FROM sponsors sp JOIN enterprises e ON e.id = sp.enterprise_id
          WHERE sp.user_id = u.id AND e.visibility = 'visible' AND e.event_key = current_edition()
            AND NOT ${ENTERPRISE_HAS_SYNTHETIC}))`,
    [userIds],
  );
  return rows.map((row) => row.id);
}

export function usersWithPhotoOnPublicSurface(db: Queryable, userIds: number[]): Promise<number[]> {
  return sharedOnPublicSurface(db, userIds, true);
}

export async function photoPublishedOnPublicSurface(
  db: Queryable,
  userId: number,
): Promise<boolean> {
  return (await sharedOnPublicSurface(db, [userId], true)).length > 0;
}

export async function profilePublishedOnPublicSurface(
  db: Queryable,
  userId: number,
): Promise<boolean> {
  return (await sharedOnPublicSurface(db, [userId], false)).length > 0;
}

async function assertReaderAdmitted(userId: number): Promise<void> {
  if (!(await hasEventAccess(pool, userId))) {
    throw new ForbiddenError("Public profiles are only available to event attendees");
  }
}

/** #935: there is no browsable directory. Visibility is still enforced by the caller's query. */
export async function savedByReader(
  db: Queryable,
  readerId: number,
  userId: number,
): Promise<boolean> {
  const { rowCount } = await db.query(
    "SELECT 1 FROM diary_entries WHERE owner_id = $1 AND target_user_id = $2 AND event_key = current_edition()",
    [readerId, userId],
  );
  return (rowCount ?? 0) > 0;
}

/** #934, #935: hidden, missing and unreadable people are deliberately indistinguishable. */
async function assertMayReadPerson(readerId: number, userId: number): Promise<boolean> {
  await assertReaderAdmitted(readerId);
  const saved = await savedByReader(pool, readerId, userId);
  if (!saved && !(await profilePublishedOnPublicSurface(pool, userId))) {
    throw new NotFoundError("Person not found");
  }
  return saved;
}

export async function getDirectoryEntry(readerId: number, userId: number): Promise<DirectoryEntry> {
  const saved = await assertMayReadPerson(readerId, userId);
  const { rows } = await pool.query<EntryRow>(
    `${entrySql("user_public_profiles p")} WHERE ${VISIBLE_WHERE} AND u.id = $1`,
    [userId],
  );
  const mentor = await readPublishedMentor(pool, userId);
  if (!rows[0]) {
    if (!mentor) throw new NotFoundError("Person not found");
    const { rows: only } = await pool.query<EntryRow>(
      `${entrySql(MENTOR_ONLY_PROFILE, true)}
        WHERE u.is_test_account = false AND u.id = $1
          AND EXISTS (SELECT 1 FROM user_event_access a WHERE a.user_id = u.id)`,
      [userId],
    );
    if (!only[0]) throw new NotFoundError("Person not found");
    return { ...toEntry(only[0]), mentor };
  }
  // A CV requires a scan, so speakers and representatives opened from public pages expose none.
  const entry = toEntry(rows[0]);
  return { ...entry, cvUrl: saved ? entry.cvUrl : null, mentor };
}

/**
 * The CV a person shares (#935): their application CV when there is one,
 * otherwise their upload. `scope` is the visibility predicate over `p`/`u`;
 * a hidden profile, an unshared CV and a missing CV all answer the same 404.
 */
async function readSharedCv(
  userId: number,
  scope: string,
): Promise<{ key: string; filename: string }> {
  const { rows } = await pool.query<{ cv_key: string | null; cv_filename: string | null }>(
    `SELECT p.cv_key, p.cv_filename
       FROM user_public_profiles p JOIN users u ON u.id = p.user_id
      WHERE ${scope} AND p.share_cv AND u.id = $1`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("Person not found");
  const cv = await readFormCv(pool, userId);
  if (cv) return { key: cv.key, filename: cv.filename };
  if (!rows[0].cv_key || !rows[0].cv_filename) throw new NotFoundError("Person not found");
  return { key: rows[0].cv_key, filename: rows[0].cv_filename };
}

export async function getDirectoryCv(
  readerId: number,
  userId: number,
): Promise<{ key: string; filename: string }> {
  await assertReaderAdmitted(readerId);
  if (!(await savedByReader(pool, readerId, userId))) throw new NotFoundError("Person not found");
  return readSharedCv(userId, VISIBLE_WHERE);
}

/**
 * H61, H63: publishing the helper profile is the consent, so `directory_visible` is not
 * required. The caller must have checked that the helper is listed and the reader may browse
 * helpers.
 */
export async function getHelperCv(userId: number): Promise<{ key: string; filename: string }> {
  return readSharedCv(userId, "u.is_test_account = false");
}

/** H64, H66: the caller checks access. */
export async function getRequesterCv(userId: number): Promise<{ key: string; filename: string }> {
  return readSharedCv(userId, VISIBLE_WHERE);
}

/**
 * H61, H63: ignores `directory_visible` and diary saves; the caller must have checked that the
 * helper is listed.
 */
export async function helperProfileEntry(
  db: Queryable,
  userId: number,
  cvPath = `/api/directory/${userId}/cv`,
): Promise<DirectoryEntry> {
  return preview(db, userId, await readProfile(db, userId), cvPath);
}

/** #935: no reader gate is applied here; the caller owns it. */
export async function visibleDirectoryEntries(
  db: Queryable,
  userIds: number[],
): Promise<Map<number, DirectoryEntry>> {
  if (userIds.length === 0) return new Map();
  const { rows } = await db.query<EntryRow>(
    `${entrySql("user_public_profiles p")} WHERE ${VISIBLE_WHERE} AND u.id = ANY($1::int[])`,
    [userIds],
  );
  return new Map(rows.map((row) => [Number(row.user_id), toEntry(row)]));
}

interface ProfileRow {
  directory_visible: boolean;
  show_surname: boolean;
  show_photo: boolean;
  show_project: boolean;
  show_github: boolean;
  show_discord: boolean;
  headline: string | null;
  bio: string | null;
  location_note: string | null;
  socials: SocialLink[];
  share_cv: boolean;
  cv_key: string | null;
  cv_filename: string | null;
  cv_uploaded_at: Date | null;
  consented_at: Date | null;
  onboarding_completed_at: Date | null;
}

const DEFAULT_PROFILE: ProfileRow = {
  directory_visible: false,
  show_surname: false,
  show_photo: false,
  show_project: true,
  show_github: true,
  show_discord: false,
  headline: null,
  bio: null,
  location_note: null,
  socials: [],
  share_cv: false,
  cv_key: null,
  cv_filename: null,
  cv_uploaded_at: null,
  consented_at: null,
  onboarding_completed_at: null,
};

export const OWN_CV_PATH = "/api/me/public-profile/cv";

export function staffCvPath(userId: number): string {
  return `/api/users/${userId}/public-profile/cv`;
}

async function preview(db: Queryable, userId: number, profile: ProfileRow, cvPath: string) {
  const { rows } = await db.query<EntryRow>(
    `WITH p AS (
       SELECT $1::int AS user_id, $2::boolean AS show_surname, $3::boolean AS show_photo,
              $4::boolean AS show_project, $5::boolean AS show_github,
              $6::boolean AS show_discord, $7::text AS headline, $8::text AS location_note,
              $9::text AS bio, $10::jsonb AS socials, $11::boolean AS share_cv, $12::text AS cv_key
     )
     ${entrySql("p")} WHERE u.id = $1`,
    [
      userId,
      profile.show_surname,
      profile.show_photo,
      profile.show_project,
      profile.show_github,
      profile.show_discord,
      profile.headline,
      profile.location_note,
      profile.bio,
      JSON.stringify(profile.socials),
      profile.share_cv,
      profile.cv_key,
    ],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  return toEntry(rows[0], cvPath);
}

async function presentProfile(
  db: Queryable,
  userId: number,
  profile: ProfileRow,
  cvPath = OWN_CV_PATH,
) {
  const formCv = await readFormCv(db, userId);
  return {
    directoryVisible: profile.directory_visible,
    showSurname: profile.show_surname,
    showPhoto: profile.show_photo,
    showProject: profile.show_project,
    showGithub: profile.show_github,
    showDiscord: profile.show_discord,
    headline: profile.headline,
    bio: profile.bio,
    locationNote: profile.location_note,
    socials: profile.socials
      .filter(({ kind }) => !isAccountLink(kind))
      .map(({ kind, url }) => ({ kind, url })),
    shareCv: profile.share_cv,
    cv: formCv
      ? {
          filename: formCv.filename,
          uploadedAt: formCv.submittedAt.toISOString(),
          source: "application" as const,
        }
      : profile.cv_filename && profile.cv_uploaded_at
        ? {
            filename: profile.cv_filename,
            uploadedAt: profile.cv_uploaded_at.toISOString(),
            source: "upload" as const,
          }
        : null,
    onboardingCompletedAt: profile.onboarding_completed_at?.toISOString() ?? null,
    consentedAt: profile.consented_at ? profile.consented_at.toISOString() : null,
    preview: await preview(db, userId, profile, cvPath),
  };
}

const PROFILE_COLUMNS = `directory_visible, show_surname, show_photo, show_project, show_github, show_discord,
  headline, bio, location_note, socials, share_cv, cv_key, cv_filename, cv_uploaded_at, consented_at, onboarding_completed_at`;

async function readProfile(db: Queryable, userId: number, lock = false): Promise<ProfileRow> {
  const { rows } = await db.query<ProfileRow>(
    `SELECT ${PROFILE_COLUMNS} FROM user_public_profiles WHERE user_id = $1${lock ? " FOR UPDATE" : ""}`,
    [userId],
  );
  return rows[0] ?? DEFAULT_PROFILE;
}

export async function getMyPublicProfile(userId: number) {
  await assertReaderAdmitted(userId);
  return presentProfile(pool, userId, await readProfile(pool, userId));
}

/**
 * #935: staff writes are audited as `admin`, skip the event-access gate (a profile can outlive
 * the person's access) and can never turn sharing on: opting in is the person's own consent.
 */
export interface ProfileActor {
  actorId: number;
  source: "participant" | "admin";
}

function ownActor(userId: number): ProfileActor {
  return { actorId: userId, source: "participant" };
}

function cvPathFor(userId: number, actor: ProfileActor): string {
  return actor.source === "admin" ? staffCvPath(userId) : OWN_CV_PATH;
}

export async function getStaffPublicProfile(userId: number) {
  const { rows } = await pool.query(`SELECT 1 FROM users WHERE id = $1`, [userId]);
  if (!rows[0]) throw new NotFoundError("User not found");
  return presentProfile(pool, userId, await readProfile(pool, userId), staffCvPath(userId));
}

type ProfileSettings = Required<PublicProfileInput>;

const FIELD_COLUMNS = {
  directoryVisible: "directory_visible",
  showSurname: "show_surname",
  showPhoto: "show_photo",
  showProject: "show_project",
  showGithub: "show_github",
  showDiscord: "show_discord",
  headline: "headline",
  bio: "bio",
  locationNote: "location_note",
  socials: "socials",
  shareCv: "share_cv",
} as const satisfies Record<keyof ProfileSettings, keyof ProfileRow>;

const SETTINGS_FIELDS = Object.keys(FIELD_COLUMNS) as (keyof ProfileSettings)[];

// H53: a person's own edit is audited only when it grants or withdraws consent to share their
// data.
const CONSENT_FIELDS: ReadonlySet<keyof ProfileSettings> = new Set(["directoryVisible", "shareCv"]);

const SHARING_FIELDS = [
  "directoryVisible",
  "showSurname",
  "showPhoto",
  "showProject",
  "showGithub",
  "showDiscord",
  "shareCv",
] as const;

function sameValue(a: unknown, b: unknown): boolean {
  return typeof a === "object" && a !== null ? JSON.stringify(a) === JSON.stringify(b) : a === b;
}

/**
 * The user-row lock also serializes concurrent first writes, which have no profile row to lock.
 * NO KEY UPDATE lets unrelated FK checks through. H54.
 */
async function lockProfileOwner(db: Queryable, userId: number): Promise<void> {
  const { rows: users } = await db.query<{ account_state: string }>(
    `SELECT account_state FROM users WHERE id = $1 FOR NO KEY UPDATE`,
    [userId],
  );
  if (users[0]?.account_state === "removal_pending") {
    throw new ConflictError("This account is being removed");
  }
  if (!users[0] || !(await hasEventAccess(db, userId))) {
    throw new ForbiddenError("Only event attendees can publish a directory profile");
  }
}

/** #935: no event-access gate, so staff can moderate profiles that outlived it. */
async function lockProfileSubject(db: Queryable, userId: number): Promise<void> {
  const { rows } = await db.query<{ account_state: string }>(
    `SELECT account_state FROM users WHERE id = $1 FOR NO KEY UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  if (rows[0].account_state === "removal_pending") {
    throw new ConflictError("This account is being removed");
  }
}

async function lockFor(db: Queryable, userId: number, actor: ProfileActor): Promise<void> {
  if (actor.source === "admin") await lockProfileSubject(db, userId);
  else await lockProfileOwner(db, userId);
}

export async function updateMyPublicProfile(
  userId: number,
  input: PublicProfileInput & { completeOnboarding?: boolean },
) {
  return updatePublicProfile(userId, input, ownActor(userId), input.completeOnboarding === true);
}

export async function updatePublicProfile(
  userId: number,
  input: PublicProfileInput,
  actor: ProfileActor,
  completeOnboarding = false,
) {
  return withTransaction(async (db) => {
    await lockFor(db, userId, actor);
    const before = await readProfile(db, userId);
    const next = Object.fromEntries(
      SETTINGS_FIELDS.map((field) => [
        field,
        input[field] === undefined ? before[FIELD_COLUMNS[field]] : input[field],
      ]),
    ) as ProfileSettings;
    const finishOnboarding = completeOnboarding && !before.onboarding_completed_at;
    if (
      !finishOnboarding &&
      SETTINGS_FIELDS.every((field) => sameValue(before[FIELD_COLUMNS[field]], next[field]))
    ) {
      return {
        changed: false,
        profile: await presentProfile(db, userId, before, cvPathFor(userId, actor)),
      };
    }
    if (
      actor.source === "admin" &&
      SHARING_FIELDS.some((field) => next[field] && !before[FIELD_COLUMNS[field]])
    ) {
      throw new AppError(
        409,
        "profile_consent_required",
        "Only the person can start sharing their profile",
      );
    }
    if (next.shareCv && !before.cv_key && !(await readFormCv(db, userId))) {
      throw new BadRequestError("Upload a CV before sharing it");
    }
    const { rows } = await db.query<ProfileRow>(
      `INSERT INTO user_public_profiles
         (user_id, directory_visible, show_surname, show_photo, show_project, show_github,
          show_discord, headline, location_note, bio, socials, share_cv, consented_at, onboarding_completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, CASE WHEN $2 THEN now() END, CASE WHEN $13 THEN now() END)
       ON CONFLICT (user_id) DO UPDATE SET
         directory_visible = EXCLUDED.directory_visible,
         show_surname = EXCLUDED.show_surname,
         show_photo = EXCLUDED.show_photo,
         show_project = EXCLUDED.show_project,
         show_github = EXCLUDED.show_github,
         show_discord = EXCLUDED.show_discord,
         headline = EXCLUDED.headline,
         location_note = EXCLUDED.location_note,
         bio = EXCLUDED.bio,
         socials = EXCLUDED.socials,
         share_cv = EXCLUDED.share_cv,
         onboarding_completed_at = COALESCE(user_public_profiles.onboarding_completed_at, EXCLUDED.onboarding_completed_at),
         consented_at = CASE
           WHEN EXCLUDED.directory_visible AND NOT user_public_profiles.directory_visible THEN now()
           ELSE user_public_profiles.consented_at
         END
       RETURNING ${PROFILE_COLUMNS}`,
      [
        userId,
        next.directoryVisible,
        next.showSurname,
        next.showPhoto,
        next.showProject,
        next.showGithub,
        next.showDiscord,
        next.headline,
        next.locationNote,
        next.bio,
        JSON.stringify(next.socials),
        next.shareCv,
        completeOnboarding,
      ],
    );
    const after = rows[0] as ProfileRow;
    const changedFields = SETTINGS_FIELDS.filter(
      (field) => !sameValue(before[FIELD_COLUMNS[field]], after[FIELD_COLUMNS[field]]),
    );
    // Free text and links stay out of the audit log; only which fields changed.
    if (actor.actorId !== userId || changedFields.some((field) => CONSENT_FIELDS.has(field))) {
      await audit(db, {
        actorId: actor.actorId,
        entityType: "user_public_profile",
        entityId: userId,
        action: "public_profile.updated",
        before: { directoryVisible: before.directory_visible },
        after: {
          directoryVisible: after.directory_visible,
          changedFields,
          ...(finishOnboarding ? { onboardingCompleted: true } : {}),
        },
        source: actor.source,
      });
    }
    return {
      changed: true,
      profile: await presentProfile(db, userId, after, cvPathFor(userId, actor)),
    };
  });
}

/**
 * `store` runs while the owner row is locked so H54 removal cannot run between the check and the
 * write. The caller deletes the returned old key after commit.
 */
export async function setMyCv(
  userId: number,
  cv: { key: string; filename: string },
  store: () => Promise<void>,
) {
  return withTransaction(async (db) => {
    await lockProfileOwner(db, userId);
    await assertNoFormCv(db, userId);
    const before = await readProfile(db, userId);
    await store();
    const { rows } = await db.query<ProfileRow>(
      `INSERT INTO user_public_profiles (user_id, cv_key, cv_filename, cv_uploaded_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id) DO UPDATE SET
         cv_key = EXCLUDED.cv_key,
         cv_filename = EXCLUDED.cv_filename,
         cv_uploaded_at = EXCLUDED.cv_uploaded_at
       RETURNING ${PROFILE_COLUMNS}`,
      [userId, cv.key, cv.filename],
    );
    return {
      replacedKey: before.cv_key && before.cv_key !== cv.key ? before.cv_key : null,
      profile: await presentProfile(db, userId, rows[0] as ProfileRow),
    };
  });
}

/**
 * #934: runs in the photo upload's transaction. Never touches `directory_visible`: sharing is a
 * separate consent.
 */
export async function showPhotoOnMyProfile(db: Queryable, userId: number): Promise<void> {
  await lockProfileOwner(db, userId);
  const before = await readProfile(db, userId);
  if (before.show_photo) return;
  await db.query(
    `INSERT INTO user_public_profiles (user_id, show_photo) VALUES ($1, true)
     ON CONFLICT (user_id) DO UPDATE SET show_photo = true`,
    [userId],
  );
}

async function assertNoFormCv(db: Queryable, userId: number): Promise<void> {
  if (await readFormCv(db, userId)) {
    throw new ConflictError("Your CV comes from your application and cannot be changed here");
  }
}

export async function removeMyCv(userId: number) {
  return removeCv(userId, ownActor(userId));
}

export async function removeCv(userId: number, actor: ProfileActor) {
  return withTransaction(async (db) => {
    await lockFor(db, userId, actor);
    await assertNoFormCv(db, userId);
    const before = await readProfile(db, userId, true);
    if (!before.cv_key) {
      return {
        changed: false,
        removedKey: null,
        profile: await presentProfile(db, userId, before, cvPathFor(userId, actor)),
      };
    }
    const { rows } = await db.query<ProfileRow>(
      `UPDATE user_public_profiles
          SET cv_key = NULL, cv_filename = NULL, cv_uploaded_at = NULL, share_cv = false
        WHERE user_id = $1
        RETURNING ${PROFILE_COLUMNS}`,
      [userId],
    );
    if (actor.actorId !== userId || before.share_cv) {
      await audit(db, {
        actorId: actor.actorId,
        entityType: "user_public_profile",
        entityId: userId,
        action: "public_profile.updated",
        before: { directoryVisible: before.directory_visible },
        after: {
          directoryVisible: before.directory_visible,
          changedFields: before.share_cv ? ["cv", "shareCv"] : ["cv"],
        },
        source: actor.source,
      });
    }
    return {
      changed: true,
      removedKey: before.cv_key,
      profile: await presentProfile(db, userId, rows[0] as ProfileRow, cvPathFor(userId, actor)),
    };
  });
}

export async function getMyCv(userId: number): Promise<{ key: string; filename: string }> {
  const formCv = await readFormCv(pool, userId);
  if (formCv) return { key: formCv.key, filename: formCv.filename };
  const profile = await readProfile(pool, userId);
  if (!profile.cv_key || !profile.cv_filename) throw new NotFoundError("No CV uploaded");
  return { key: profile.cv_key, filename: profile.cv_filename };
}

export async function moderatePublicProfile(actorId: number, userId: number, reason: string) {
  await withTransaction(async (db) => {
    // The H54 trigger would refuse the write with a 500.
    const { rows: users } = await db.query<{ account_state: string }>(
      `SELECT account_state FROM users WHERE id = $1 FOR NO KEY UPDATE`,
      [userId],
    );
    if (users[0]?.account_state === "removal_pending") {
      throw new ConflictError("This account is being removed");
    }
    const { rows } = await db.query<ProfileRow>(
      `SELECT ${PROFILE_COLUMNS} FROM user_public_profiles WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    if (!rows[0]) throw new NotFoundError("Public profile not found");
    await db.query(
      `UPDATE user_public_profiles
          SET directory_visible = false, headline = NULL, location_note = NULL, bio = NULL,
              socials = '[]'::jsonb, share_cv = false, show_discord = false
        WHERE user_id = $1`,
      [userId],
    );
    await audit(db, {
      actorId,
      entityType: "user_public_profile",
      entityId: userId,
      action: "public_profile.moderated",
      before: {
        directoryVisible: rows[0].directory_visible,
        hadHeadline: rows[0].headline !== null,
        hadLocationNote: rows[0].location_note !== null,
        hadBio: rows[0].bio !== null,
        socialCount: rows[0].socials.length,
        sharedCv: rows[0].share_cv,
      },
      after: { directoryVisible: false },
      reason,
      source: "admin",
    });
  });
}
