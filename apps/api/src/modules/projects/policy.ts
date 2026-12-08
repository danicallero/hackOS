import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Queryable } from "../../db/pool.js";
import { createAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { EditionClosedError, ForbiddenError } from "../../lib/errors.js";
import { getEventTimezone } from "../event/service.js";
import { hasEventAccess } from "../identity/role.js";
import { repositoryAccessForUser, repositoryIdsForScope } from "./access.js";

/** SQL owns clock boundaries for every native project projection (#1008). */
export async function projectPhase(db: Queryable) {
  const { rows } = await db.query<{
    editing: boolean;
    draftsOpen: boolean;
    submitting: boolean;
    galleryOpen: boolean;
    galleryOpensAt: Date | null;
    draftVisibility: "team_only" | "attendees" | "public";
    galleryAudience: "staff" | "attendees" | "public";
  }>(`SELECT
    COALESCE(project_drafts_open_at,hacking_starts_at) IS NOT NULL
      AND now() >= COALESCE(project_drafts_open_at,hacking_starts_at)
      AND COALESCE(project_submissions_close_at,hacking_ends_at) IS NOT NULL
      AND now() <= COALESCE(project_submissions_close_at,hacking_ends_at) AS editing,
    COALESCE(project_drafts_open_at,hacking_starts_at) IS NOT NULL AND now()>=COALESCE(project_drafts_open_at,hacking_starts_at) AND now()<=COALESCE(project_submissions_close_at,hacking_ends_at) AS submitting,
    COALESCE(project_drafts_open_at,hacking_starts_at) IS NOT NULL AND now() >= COALESCE(project_drafts_open_at,hacking_starts_at) AS "draftsOpen",
    project_gallery_opens_at IS NOT NULL AND now() >= project_gallery_opens_at AS "galleryOpen",
    project_gallery_opens_at AS "galleryOpensAt",
    project_draft_visibility AS "draftVisibility",project_gallery_audience AS "galleryAudience"
    FROM event_config WHERE id=1`);
  return (
    rows[0] ?? {
      editing: false,
      draftsOpen: false,
      submitting: false,
      galleryOpen: false,
      galleryOpensAt: null,
      draftVisibility: "team_only" as const,
      galleryAudience: "staff" as const,
    }
  );
}

/**
 * Plan §8.2: the gallery rules in event_config (opening, audience, draft
 * visibility) describe the CURRENT edition. A closed edition that is no longer
 * current is an archive: its submitted projects are public for everyone.
 * `eventKey` defaults to the edition this request is scoped to.
 */
export async function isArchivedEdition(db: Queryable, eventKey?: string): Promise<boolean> {
  const { rows } = await db.query<{ archived: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM editions e
        WHERE e.event_key = COALESCE($1::text, current_edition())
          AND e.status = 'closed'
          AND e.event_key <> COALESCE((SELECT event_key FROM event_config WHERE id = 1), 'default')
     ) AS archived`,
    [eventKey ?? null],
  );
  return rows[0]?.archived === true;
}

/**
 * Closed-edition write guard for by-id project mutations: the project's own
 * edition decides, not the viewed one (the database trigger is the backstop,
 * but earlier phase checks would otherwise answer with a different error).
 * Superadmin writes (`hackos.edition_write_override`) pass.
 */
export async function assertRepoEditionWritable(db: Queryable, repoId: number): Promise<void> {
  const { rows } = await db.query<{ event_key: string }>(
    `SELECT r.event_key FROM repos r JOIN editions e ON e.event_key = r.event_key
      WHERE r.id = $1 AND e.status = 'closed'
        AND COALESCE(current_setting('hackos.edition_write_override', true), '') <> 'on'`,
    [repoId],
  );
  if (rows[0]) throw new EditionClosedError(rows[0].event_key);
}

export async function projectViewer(db: Queryable, userId: number | null) {
  if (userId === null) return { userId, staff: false, attendee: false, fixtureMarker: false };
  const { rows } = await db.query(
    "SELECT id,is_test_account FROM users WHERE id=$1 AND account_state='active' AND anonymized_at IS NULL",
    [userId],
  );
  if (!rows.length) return { userId: null, staff: false, attendee: false, fixtureMarker: false };
  return {
    userId,
    fixtureMarker: rows[0].is_test_account === true,
    staff:
      (await userHasCapability(
        createAuthorizationContext(userId, db),
        CAPABILITIES.PROJECTS_READ,
      )) ||
      (await userHasCapability(createAuthorizationContext(userId, db), CAPABILITIES.PROJECTS_EDIT)),
    attendee: await hasEventAccess(db, userId),
  };
}

/**
 * Gallery and published winners use the same audience decision (#1009,#1010).
 * H18: attendees and visitors browse once the gallery opens; project staff
 * (PROJECTS_READ, who already read every project) browse it at any time.
 */
async function galleryAccess(
  db: Queryable,
  userId: number | null,
  /**
   * Project content only: a synthetic review attendee browses the (fixture-only)
   * gallery whatever the real event's gallery phase is. Published winners are
   * real data and never take this bypass.
   */
  { fixtureBypass = false, eventKey }: { fixtureBypass?: boolean; eventKey?: string } = {},
): Promise<
  { allowed: true } | { allowed: false; reason: "closed" | "audience"; opensAt: string | null }
> {
  if (await isArchivedEdition(db, eventKey)) return { allowed: true };
  const phase = await projectPhase(db);
  const viewer = await projectViewer(db, userId);
  if (viewer.staff) return { allowed: true };
  if (fixtureBypass && viewer.fixtureMarker && viewer.attendee) return { allowed: true };
  if (!audienceAllows(phase.galleryAudience, viewer.attendee))
    return { allowed: false, reason: "audience", opensAt: null };
  if (!phase.galleryOpen)
    return { allowed: false, reason: "closed", opensAt: isoOrNull(phase.galleryOpensAt) };
  return { allowed: true };
}

export async function canViewGallery(
  db: Queryable,
  userId: number | null,
  eventKey?: string,
): Promise<boolean> {
  return (await galleryAccess(db, userId, { eventKey })).allowed;
}

/** H18: a refused gallery read says whether it is not open yet (and when) or not for this audience. */
export async function assertGalleryVisible(db: Queryable, userId: number | null) {
  const access = await galleryAccess(db, userId, { fixtureBypass: true });
  if (!access.allowed)
    throw new ForbiddenError(
      access.reason === "closed"
        ? "The project gallery is not open yet"
        : "The project gallery is not available to this audience",
      {
        reason: access.reason === "closed" ? "gallery_closed" : "gallery_audience",
        opensAt: access.opensAt,
        // Lets server-rendered clients show the opening time in event time.
        timeZone: await getEventTimezone(db),
      },
    );
}

export async function canViewProject(
  db: Queryable,
  userId: number | null,
  projectId: number,
): Promise<boolean> {
  const viewer = await projectViewer(db, userId);
  const { rows } = await db.query(
    `SELECT r.submission_status, r.event_key,
    EXISTS(SELECT 1 FROM submissions s WHERE s.repo_id=r.id AND s.user_id=$2
      AND s.status='active') AS member FROM repos r WHERE r.id=$1 AND r.is_test_account=$3`,
    [projectId, viewer.userId, viewer.fixtureMarker],
  );
  const project = rows[0];
  if (!project) return false;
  if (viewer.staff || project.member) return true;
  if (viewer.userId !== null && (await inRepositoryScope(db, viewer.userId, projectId)))
    return true;
  const phase = await projectPhase(db);
  // The project's own edition decides, so a shared link works from any viewed edition.
  if (project.submission_status === "submitted") {
    return (await galleryAccess(db, userId, { fixtureBypass: true, eventKey: project.event_key }))
      .allowed;
  }
  // Drafts of an archived edition are never public (the close moved them to not_submitted).
  if (await isArchivedEdition(db, project.event_key)) return false;
  return phase.draftsOpen && audienceAllows(phase.draftVisibility, viewer.attendee);
}

const isoOrNull = (at: string | Date | null | undefined) =>
  at ? new Date(at).toISOString() : null;

const audienceAllows = (setting: string, attendee: boolean) =>
  setting === "public" || (setting === "attendees" && attendee);

async function inRepositoryScope(db: Queryable, userId: number, projectId: number) {
  try {
    const scope = await repositoryAccessForUser(userId, createAuthorizationContext(userId, db));
    return (await repositoryIdsForScope(scope)).includes(projectId);
  } catch (error) {
    if (error instanceof ForbiddenError) return false;
    throw error;
  }
}

export async function assertProjectWindow(db: Queryable): Promise<void> {
  if (!(await projectPhase(db)).editing) throw new ForbiddenError("Project editing is closed");
}
