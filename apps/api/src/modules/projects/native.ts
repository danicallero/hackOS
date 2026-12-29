import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { fieldsReferenceKnownSections, projectDescriptionField } from "@hackos/shared/forms";
import type { ProjectForm } from "@hackos/shared/projects";
import { youtubeEmbedUrl } from "@hackos/shared/youtube";
import type { QueryResultRow } from "pg";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { canonicalCityAnswers, validateResponses } from "../../lib/form-validation.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import {
  NAME_SHARED_SQL,
  PHOTO_SHARED_SQL,
  SURNAME_SHARED_SQL,
} from "../../lib/shared-identity.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../runtime/errors.js";
import { hasEventAccess } from "../access/role.js";
import { syncFieldLibraries, validateLibraryAnswers } from "../form-libraries/service.js";
import { assertQueueRepoScope } from "../queue/fixture-scope.js";
import { hidesPlace, readPlaces } from "../queue/places.js";
import { queuePositionsSql } from "../queue/positions.js";
import { revealedToTeamSql } from "../queue/revealed.js";
import { repositoryAccessForUser, repositoryIdsForScope } from "./access.js";
import { readJudgingWishes } from "./judging-wish.js";
import {
  assertProjectWindow,
  assertRepoEditionWritable,
  canViewProject,
  projectPhase,
} from "./policy.js";
import { visibleWinnerRows } from "./winner-publication.js";

type Row = QueryResultRow;

/** H16: a photo list has several keys. */
function responseFileKeys(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  return Array.isArray(value) ? value.filter((key) => typeof key === "string") : [];
}
async function nativeMember(db: Queryable, userId: number, id: number) {
  const result = await db.query(
    `SELECT 1 FROM submissions s JOIN users u ON u.id=s.user_id JOIN repos r ON r.id=s.repo_id AND r.is_test_account=u.is_test_account WHERE repo_id=$1 AND user_id=$2 AND status='active' AND u.account_state='active'`,
    [id, userId],
  );
  if (!result.rowCount) throw new ForbiddenError("Not an active project member");
}
export async function nativeEditable(
  db: Queryable,
  userId: number,
  id: number,
  {
    allowSubmitted = false,
    anyTime = false,
  }: { allowSubmitted?: boolean /** Also outside the project window. */; anyTime?: boolean } = {},
) {
  const result = await db.query(`SELECT * FROM repos WHERE id=$1 FOR UPDATE`, [id]);
  const project = result.rows[0];
  if (!project) throw new NotFoundError("Project not found");
  // docs/features/editions.md §3: the project's edition decides, not the request's.
  await assertRepoEditionWritable(db, id);
  await nativeMember(db, userId, id);
  if (!anyTime && !(project.submitted_at && project.submission_status === "draft"))
    await assertProjectWindow(db);
  // H20/H21: a submitted project is the presented one.
  if (project.submission_status === "submitted" && !allowSubmitted)
    throw new ConflictError("Withdraw the submission to edit the project", {
      code: ERROR_REASONS.PROJECT_FROZEN,
    });
  return project;
}
export async function nativeForm(db: Queryable = pool) {
  const { rows } = await db.query(
    `SELECT id AS version,template,sections FROM project_form_versions ORDER BY id DESC LIMIT 1`,
  );
  return rows[0];
}
/** H20/H21: historical submissions stay immutable. */
export async function snapshotProjectSubmission(
  db: Queryable,
  actorId: number,
  id: number,
  formVersion: number | null,
  source: "native" | "admin",
) {
  await db.query(
    `INSERT INTO project_submission_versions(repo_id,actor_id,source,form_version_id,snapshot)
     SELECT id,$2,$3,$4,jsonb_build_object('project',to_jsonb(r),'members',(SELECT jsonb_agg(to_jsonb(s)) FROM submissions s WHERE s.repo_id=r.id AND s.status='active'),'challenges',(SELECT jsonb_agg(challenge_id) FROM project_challenges c WHERE c.repo_id=r.id)) FROM repos r WHERE id=$1`,
    [id, actorId, source, formVersion],
  );
}
/** Callers hold the project-form advisory lock. */
async function writeNativeForm(db: Queryable, actorId: number, form: ProjectForm) {
  const before = await nativeForm(db);
  const sections = form.sections ?? before?.sections ?? [];
  if (!fieldsReferenceKnownSections(form.template, sections)) {
    throw new BadRequestError("Field sections must reference a defined section");
  }
  const template = await syncFieldLibraries(db, null, form.template, form.library_deletions);
  const { rows } = await db.query(
    `INSERT INTO project_form_versions(template,sections,created_by) VALUES($1,$2,$3) RETURNING id AS version,template,sections`,
    [JSON.stringify(template), JSON.stringify(sections), actorId],
  );
  // H16
  const descriptionField = projectDescriptionField(template);
  if (descriptionField)
    await db.query(
      `UPDATE repos SET description=btrim(responses->>$1) WHERE jsonb_typeof(responses->$1)='string' AND btrim(responses->>$1)<>'' AND description IS DISTINCT FROM btrim(responses->>$1)`,
      [descriptionField.key],
    );
  await audit(db, {
    actorId,
    entityType: "project_form",
    entityId: rows[0].version,
    action: "update",
    before,
    after: rows[0],
  });
  return rows[0];
}
export async function saveNativeForm(actorId: number, form: ProjectForm) {
  return withTransaction(async (db) => {
    await db.query(`SELECT pg_advisory_xact_lock(hashtextextended('project-form',0))`);
    return writeNativeForm(db, actorId, form);
  });
}
async function lockDraftForSave(db: Queryable, userId: number, id: number, staff: boolean) {
  if (!staff) return nativeEditable(db, userId, id);
  const { rows } = await db.query(`SELECT * FROM repos WHERE id=$1 FOR UPDATE`, [id]);
  if (!rows[0]) throw new NotFoundError("Project not found");
  await assertRepoEditionWritable(db, id);
  await assertQueueRepoScope(db, userId, id);
  return rows[0];
}

function descriptionAnswer(
  template: Parameters<typeof projectDescriptionField>[0],
  responses: Record<string, unknown>,
): string | null {
  const field = projectDescriptionField(template);
  const answer = field ? responses[field.key] : undefined;
  return typeof answer === "string" ? answer.trim() : null;
}

export async function saveNativeDraft(
  userId: number,
  id: number,
  responses: Record<string, unknown>,
  revision: number,
  staff = false,
) {
  return withTransaction(async (db) => {
    const before = await lockDraftForSave(db, userId, id, staff);
    if (before.draft_revision !== revision)
      throw new ConflictError("A newer project draft exists", { revision: before.draft_revision });
    // H16
    const form = await nativeForm(db);
    const draftTemplate = form?.template ?? [];
    await validateLibraryAnswers(db, draftTemplate, responses, userId);
    const { rows } = await db.query(
      `UPDATE repos SET responses=$2,draft_revision=draft_revision+1,description=COALESCE($3,description) WHERE id=$1 RETURNING responses,draft_revision AS revision`,
      [
        id,
        JSON.stringify(canonicalCityAnswers(responses)),
        descriptionAnswer(draftTemplate, responses),
      ],
    );
    if (staff && before.submission_status === "submitted")
      await snapshotProjectSubmission(db, userId, id, form?.version ?? null, "admin");
    // H53: the team's own autosaves are not audit events; submitting is.
    if (staff) {
      await audit(db, {
        actorId: userId,
        entityType: "project",
        entityId: id,
        action: "save_draft",
        source: "admin",
        before: { revision },
        after: { revision: rows[0].revision },
      });
    }
    return rows[0];
  });
}
export async function createNativeDraft(
  userId: number,
  input: {
    name: string;
    description?: string;
    githubUrl?: string | null;
    demoUrl?: string | null;
    challengeIds?: number[];
  },
) {
  return withTransaction(async (db) => {
    await assertProjectWindow(db);
    if (!(await hasEventAccess(db, userId))) throw new ForbiddenError("Event access required");
    const selected = input.challengeIds ?? [];
    if (selected.length) {
      const visible = await db.query(
        `SELECT c.id FROM challenges c JOIN users u ON u.id=$2 WHERE c.id=ANY($1::int[]) AND c.visibility='visible' AND c.is_test_account=u.is_test_account AND c.event_key=current_edition()`,
        [selected, userId],
      );
      if (new Set(visible.rows.map((row) => row.id)).size !== new Set(selected).size)
        throw new NotFoundError("Challenge not found");
    }
    const { rows } = await db.query(
      `INSERT INTO repos(name,description,github_url,demo_url,created_by,submission_status,is_test_account) SELECT $1,$2,$3,$4,id,'draft',is_test_account FROM users WHERE id=$5 RETURNING id`,
      [input.name, input.description ?? "", input.githubUrl ?? null, input.demoUrl ?? null, userId],
    );
    const id = rows[0].id;
    await db.query(`INSERT INTO submissions(repo_id,user_id,status) VALUES($1,$2,'active')`, [
      id,
      userId,
    ]);
    await db.query(
      `INSERT INTO project_challenges(repo_id,challenge_id) SELECT $1,id FROM challenges WHERE (id=ANY($2::int[]) OR mandatory) AND event_key=current_edition() AND is_test_account=(SELECT is_test_account FROM repos WHERE id=$1) ON CONFLICT DO NOTHING`,
      [id, input.challengeIds ?? []],
    );
    await audit(db, {
      actorId: userId,
      entityType: "project",
      entityId: id,
      action: "create",
      source: "participant",
      after: input,
    });
    return { id };
  });
}
async function assertGithubLinked(db: Queryable, id: number, githubUrl: string | null) {
  const github = await db.query(
    `SELECT (SELECT e.project_github_required FROM editions e JOIN repos r ON r.event_key=e.event_key WHERE r.id=$1) AS required,
            (EXISTS (SELECT 1 FROM github_repo_links WHERE repo_id=$1) OR COALESCE(trim($2),'')<>'') AS linked`,
    [id, githubUrl],
  );
  if (github.rows[0].required && !github.rows[0].linked)
    throw new BadRequestError("A GitHub repository is required to submit", {
      code: ERROR_REASONS.PROJECT_GITHUB_REQUIRED,
    });
}

async function assertTeamSizeAllowed(db: Queryable, id: number) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS count,(SELECT e.project_max_team_size FROM editions e JOIN repos r ON r.event_key=e.event_key WHERE r.id=$1) AS maximum FROM submissions WHERE repo_id=$1 AND status='active'`,
    [id],
  );
  if (rows[0].maximum && rows[0].count > rows[0].maximum)
    throw new BadRequestError("Project exceeds maximum team size");
}

/** Every referenced file must have been uploaded to this project for that field. */
async function assertAnsweredFilesOwned(
  db: Queryable,
  id: number,
  template: { key: string; kind: string }[],
  responses: Record<string, unknown>,
) {
  const expectedKeys = new Map<string, Set<string>>();
  for (const field of template) {
    if (field.kind !== "file" && field.kind !== "images") continue;
    const keys = responseFileKeys(responses[field.key]);
    if (keys.length) expectedKeys.set(field.key, new Set(keys));
  }
  if (expectedKeys.size === 0) return;
  const pairs = [...expectedKeys].flatMap(([fieldKey, keys]) =>
    [...keys].map((objectKey) => ({ fieldKey, objectKey })),
  );
  const owned = await db.query(
    `SELECT p.field_key, count(DISTINCT pf.object_key)::int AS count
       FROM unnest($2::text[], $3::text[]) AS p(field_key, object_key)
       JOIN project_files pf
         ON pf.repo_id=$1 AND pf.field_key=p.field_key AND pf.object_key=p.object_key
      GROUP BY p.field_key`,
    [id, pairs.map((pair) => pair.fieldKey), pairs.map((pair) => pair.objectKey)],
  );
  const ownedCounts = new Map<string, number>(
    owned.rows.map((row: { field_key: string; count: number }) => [row.field_key, row.count]),
  );
  for (const [fieldKey, keys] of expectedKeys)
    if ((ownedCounts.get(fieldKey) ?? 0) !== keys.size)
      throw new BadRequestError("File does not belong to this project");
}

function assertVideoLinksValid(
  template: { key: string; project_video?: boolean }[],
  responses: Record<string, string>,
) {
  for (const field of template)
    if (field.project_video && responses[field.key] && !youtubeEmbedUrl(responses[field.key]))
      throw new BadRequestError("Invalid YouTube video URL");
}

export async function submitNativeProject(userId: number, id: number) {
  return withTransaction(async (db) => {
    const project = await nativeEditable(db, userId, id, { allowSubmitted: true });
    const reopened = project.submitted_at && project.submission_status === "draft";
    if (!reopened && !(await projectPhase(db)).submitting)
      throw new ForbiddenError("Project submissions are closed", {
        code: ERROR_REASONS.PROJECT_WINDOW_CLOSED,
      });
    const form = await nativeForm(db);
    validateResponses(form.template, project.responses);
    await validateLibraryAnswers(db, form.template, project.responses, userId);
    await assertGithubLinked(db, id, project.github_url);
    assertVideoLinksValid(form.template, project.responses);
    await assertTeamSizeAllowed(db, id);
    await assertAnsweredFilesOwned(db, id, form.template, project.responses);
    await db.query(
      `UPDATE repos SET submission_status='submitted',submitted_at=now() WHERE id=$1`,
      [id],
    );
    await snapshotProjectSubmission(db, userId, id, form.version, "native");
    await audit(db, {
      actorId: userId,
      entityType: "project",
      entityId: id,
      action: "submit",
      source: "participant",
      after: { formVersion: form.version },
    });
    return { id, submissionStatus: "submitted" };
  });
}
/** H20/H21 */
export async function withdrawNativeSubmission(userId: number, id: number) {
  return withTransaction(async (db) => {
    const project = await nativeEditable(db, userId, id, { allowSubmitted: true });
    if (project.submission_status !== "submitted")
      throw new ConflictError("Project is not submitted");
    if (!(await projectPhase(db)).submitting)
      throw new ForbiddenError("Project submissions are closed", {
        code: ERROR_REASONS.PROJECT_WINDOW_CLOSED,
      });
    // Clearing submitted_at keeps the deadline binding (no approved reopening).
    await db.query(`UPDATE repos SET submission_status='draft',submitted_at=NULL WHERE id=$1`, [
      id,
    ]);
    await audit(db, {
      actorId: userId,
      entityType: "project",
      entityId: id,
      action: "withdraw_submission",
      source: "participant",
      before: { submissionStatus: "submitted" },
    });
    return { id, submissionStatus: "draft" };
  });
}
export async function nativeProject(
  userId: number | null,
  id: number,
  options: { gallery?: boolean } = {},
) {
  if (!(await canViewProject(pool, userId, id))) throw new NotFoundError("Project not found");
  return (await nativeProjects(userId, [id], options))[0];
}
/** #1009: list size never multiplies SQL queries. */
export async function nativeProjects(
  userId: number | null,
  ids: number[],
  {
    staff = false,
    gallery = false,
    /** H18: gallery access was already verified for every viewer of this shared projection. */
    galleryChecked = false,
    /** H21, H35: the caller already checked that these projects are in the reader's work scope. */
    inScope = false,
  }: { staff?: boolean; gallery?: boolean; galleryChecked?: boolean; inScope?: boolean } = {},
) {
  if (!ids.length) return [];
  let inspectable = new Set<number>();
  let judged = new Set<number>();
  if (userId !== null) {
    try {
      const scope = await repositoryAccessForUser(userId);
      inspectable = new Set(scope.fullAccess ? ids : await repositoryIdsForScope(scope));
      judged = new Set(scope.challengeIds);
      if (scope.fullAccess && !gallery) staff = true;
    } catch (error) {
      if (!(error instanceof ForbiddenError)) throw error;
    }
  }
  const [projects, members, challenges, files, phase, currentForm, winnerRows, wishOf, places] =
    await Promise.all([
      pool.query(
        `SELECT r.id,r.name,r.description,r.github_url AS "githubUrl",r.demo_url AS "demoUrl",r.submission_status AS "submissionStatus",r.presentation_timing_preference AS "presentationTimingPreference",r.responses,r.submitted_at AS "submittedAt",r.draft_revision AS revision,r.event_key AS "eventKey",ed.name AS "editionName",ed.status AS "editionStatus",v.snapshot,v.form_version_id AS "snapshotFormVersion",f.template AS "snapshotTemplate",f.sections AS "snapshotSections",
 EXISTS(SELECT 1 FROM submissions s WHERE s.repo_id=r.id AND s.user_id=$2 AND s.status='active') AS member
 FROM repos r JOIN editions ed ON ed.event_key=r.event_key LEFT JOIN LATERAL(SELECT * FROM project_submission_versions v WHERE v.repo_id=r.id ORDER BY v.id DESC LIMIT 1) v ON true LEFT JOIN project_form_versions f ON f.id=v.form_version_id WHERE r.id=ANY($1::int[])`,
        [ids, userId],
      ),
      pool.query(
        `SELECT s.repo_id,s.user_id AS "userId",u.name,u.surname,s.status,${NAME_SHARED_SQL} AS "nameShared",${SURNAME_SHARED_SQL} AS "surnameShared",${PHOTO_SHARED_SQL} AS "photoShared",u.photo_key FROM submissions s JOIN users u ON u.id=s.user_id LEFT JOIN user_public_profiles p ON p.user_id=u.id WHERE s.repo_id=ANY($1::int[]) AND u.account_state='active' ORDER BY s.created_at`,
        [ids],
      ),
      pool.query(
        `SELECT pc.repo_id,c.id,c.title,c.mandatory,c.visibility,${revealedToTeamSql("c", "qe")} AS revealed,qe.status,c.is_test_account AS synthetic,CASE WHEN qe.status IN ('waiting','called') THEN turn.position END AS position,qe.assigned_room_id AS "assignedRoomId",room.name AS "assignedRoomName",room.name_i18n AS "assignedRoomNameI18n" FROM project_challenges pc JOIN challenges c ON c.id=pc.challenge_id LEFT JOIN queue_entries qe ON qe.repo_id=pc.repo_id AND qe.challenge_id=c.id LEFT JOIN rooms room ON room.id=qe.assigned_room_id LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id=qe.challenge_id LEFT JOIN (${queuePositionsSql("SELECT own.queue_group_id FROM queue_entries mine JOIN queue_group_challenges own ON own.challenge_id=mine.challenge_id WHERE mine.repo_id=ANY($1::int[])")}) turn ON turn.queue_group_id=qgc.queue_group_id AND turn.repo_id=qe.repo_id WHERE pc.repo_id=ANY($1::int[]) ORDER BY c.id`,
        [ids],
      ),
      pool.query(
        `SELECT repo_id,object_key,field_key,filename,mime_type,size_bytes,thumbnail_key FROM project_files WHERE repo_id=ANY($1::int[])`,
        [ids],
      ),
      projectPhase(pool),
      nativeForm(),
      visibleWinnerRows(pool, userId, ids, galleryChecked),
      readJudgingWishes(pool, ids),
      readPlaces(pool),
    ]);
  return ids.map((id) => {
    const row = projects.rows.find((project) => project.id === id);
    if (!row) throw new NotFoundError("Project not found");
    const {
      member: ownMember,
      snapshot,
      snapshotFormVersion,
      snapshotTemplate,
      snapshotSections,
      eventKey,
      editionName,
      editionStatus,
      ...project
    } = row;
    const member = ownMember || staff;
    const privateView = member && !gallery;
    const ownChallenges = challenges.rows
      .filter(
        (challenge) =>
          challenge.repo_id === id && (staff || challenge.revealed || judged.has(challenge.id)),
      )
      .map(({ synthetic, revealed: _revealed, ...challenge }) =>
        !staff &&
        !inspectable.has(id) &&
        hidesPlace(places, { status: challenge.status, eventKey, synthetic })
          ? { ...challenge, position: null }
          : challenge,
      );
    const view = projectView(
      { ...project, snapshot, snapshotFormVersion, snapshotTemplate, snapshotSections },
      currentForm,
      gallery || !member,
    );
    return {
      ...project,
      // docs/features/editions.md §4: a shared link keeps pointing at the project's own edition.
      edition: { eventKey, name: editionName },
      isMember: ownMember,
      canInspect: inspectable.has(id),
      ...view,
      ...projectActions(project, ownMember, editionStatus !== "closed", phase),
      ...(privateView
        ? {
            judgingWish: wishOf(id, {
              eventKey,
              editionOpen: editionStatus !== "closed",
              ownMember,
            }),
          }
        : {}),
      ...winnersFor(winnerRows, id),
      members: visibleMembers(members.rows, id, {
        privateView,
        named: privateView || (!gallery && (inScope || inspectable.has(id))),
      }),
      challenges: visibleChallenges(ownChallenges, id, {
        open: privateView || (!gallery && inspectable.has(id)),
      }),
      presentations: ownChallenges.filter(
        (challenge) => challenge.status !== null && (member || inspectable.has(id)),
      ),
      files: projectFiles(files.rows, id, view.responses),
    };
  });
}

/** Outsiders see the frozen snapshot of a submitted project, not the live draft. */
function projectView(
  row: Row,
  currentForm: Awaited<ReturnType<typeof nativeForm>>,
  frozenViewer: boolean,
) {
  const frozen =
    frozenViewer && row.submissionStatus === "submitted" ? row.snapshot?.project : null;
  const content = frozen ? snapshotContent(frozen, row.githubUrl) : null;
  const form = viewForm(row, Boolean(frozen), currentForm);
  const { responses, description } = resolveDescription(
    form.template,
    content?.responses ?? row.responses,
    content?.description ?? row.description,
  );
  return {
    ...content,
    ...(description ? { description } : {}),
    responses,
    formVersion: form.version,
    template: form.template,
    sections: form.sections,
  };
}

function viewForm(row: Row, frozen: boolean, currentForm: Awaited<ReturnType<typeof nativeForm>>) {
  if (frozen && row.snapshotTemplate)
    return {
      version: row.snapshotFormVersion,
      template: row.snapshotTemplate,
      sections: row.snapshotSections,
    };
  return {
    version: currentForm?.version ?? null,
    template: currentForm?.template ?? [],
    sections: currentForm?.sections ?? [],
  };
}

/** The repo link is verified metadata, so a later change wins over the snapshot. */
function snapshotContent(frozen: Row, liveGithubUrl: string | null) {
  return {
    name: frozen.name,
    description: frozen.description,
    githubUrl: liveGithubUrl ?? frozen.github_url,
    demoUrl: frozen.demo_url,
    responses: frozen.responses,
  };
}

/**
 * H16: projects described before the field existed, or imported, show that text as the field's
 * answer.
 */
function resolveDescription(
  template: Parameters<typeof projectDescriptionField>[0],
  answers: Row | undefined,
  current: string | null,
) {
  const field = projectDescriptionField(template);
  if (!field) return { responses: answers, description: null };
  const own = answers?.[field.key];
  const answered = typeof own === "string" && own.trim();
  const responses = !answered && current ? { ...answers, [field.key]: current } : answers;
  const answer = responses?.[field.key];
  return {
    responses,
    description: typeof answer === "string" && answer.trim() ? answer.trim() : null,
  };
}

function isReopened(project: Row) {
  return Boolean(project.submittedAt && project.submissionStatus === "draft");
}

function projectActions(
  project: Row,
  isMember: boolean,
  editionOpen: boolean,
  phase: { editing: boolean; submitting: boolean },
) {
  const reopened = isReopened(project);
  const active = isMember && editionOpen;
  const canEdit = active && project.submissionStatus !== "submitted" && (phase.editing || reopened);
  return {
    canEdit,
    canSubmit: active && (phase.submitting || reopened),
    canInvite: canEdit,
    canWithdraw: active && project.submissionStatus === "submitted" && phase.submitting,
  };
}

function winnersFor(winnerRows: Row[], id: number) {
  const winners = winnerRows
    .filter((w) => w.repoId === id)
    .map(({ repoId: _repoId, repoName: _repoName, ...winner }) => winner);
  return winners.length ? { winners } : {};
}

function visibleMembers(
  rows: Row[],
  id: number,
  { privateView, named }: { privateView: boolean; named: boolean },
) {
  return rows
    .filter((m) => m.repo_id === id && (privateView || m.status === "active"))
    .map((m) => ({
      userId: m.userId,
      // H18: the public profile decides the name, the surname and the photo.
      name: named || m.nameShared ? m.name : null,
      surname: privateView || m.surnameShared ? m.surname : null,
      status: m.status,
      photoUrl:
        m.photoShared && m.photo_key
          ? `/api/public/projects/${id}/members/${m.userId}/photo`
          : null,
    }));
}

function visibleChallenges(rows: Row[], id: number, { open }: { open: boolean }) {
  return rows
    .filter((c) => c.repo_id === id && (open || c.visibility === "visible"))
    .map(({ repo_id: _repoId, visibility: _visibility, ...challenge }) => challenge);
}

function projectFiles(rows: Row[], id: number, responses: Row | undefined) {
  const answered = new Set(Object.values(responses ?? {}).flatMap(responseFileKeys));
  return rows
    .filter((f) => f.repo_id === id && answered.has(f.object_key))
    .map((f) => {
      const url = `/api/public/projects/${id}/files?key=${encodeURIComponent(f.object_key)}`;
      return {
        objectKey: f.object_key,
        fieldKey: f.field_key,
        fileName: f.filename,
        mimeType: f.mime_type,
        size: f.size_bytes,
        url,
        thumbnailUrl: f.thumbnail_key ? `${url}&thumbnail=true` : null,
      };
    });
}

/** H20, H21: returns the project to its team, who edit it and submit it again. */
export async function unlockNativeProject(actorId: number, id: number, reason: string) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(`SELECT * FROM repos WHERE id=$1 FOR UPDATE`, [id]);
    if (!rows[0]) throw new NotFoundError("Project not found");
    await db.query(`UPDATE repos SET submission_status='draft' WHERE id=$1`, [id]);
    await audit(db, {
      actorId,
      entityType: "project",
      entityId: id,
      action: "decide_edits",
      reason,
      before: { submissionStatus: rows[0].submission_status },
      after: { decision: "unlock" },
    });
    return { id, decision: "unlock" };
  });
}

export async function projectEstimates(challengeIds: number[] | "all", fixtureMarker = false) {
  const { rows } = await pool.query(
    `SELECT c.id AS "challengeId",c.title,c.mandatory,
 (SELECT count(DISTINCT r.id)::int FROM repos r JOIN project_challenges pc ON pc.repo_id=r.id WHERE pc.challenge_id=c.id AND r.is_test_account=$2) AS "expectedCount",
 (SELECT count(DISTINCT r.id)::int FROM repos r JOIN project_challenges pc ON pc.repo_id=r.id WHERE pc.challenge_id=c.id AND r.submission_status='submitted' AND r.is_test_account=$2) AS "projectCount",
 (SELECT count(DISTINCT s.user_id)::int FROM project_challenges pc JOIN submissions s ON s.repo_id=pc.repo_id AND s.status='active' JOIN repos r ON r.id=pc.repo_id WHERE pc.challenge_id=c.id AND r.is_test_account=$2) AS "memberCount"
 FROM challenges c WHERE c.is_test_account=$2 AND c.event_key=current_edition() AND ($1::int[] IS NULL OR c.id=ANY($1)) ORDER BY c.id`,
    [challengeIds === "all" ? null : challengeIds, fixtureMarker],
  );
  return rows;
}

export const projectFormTexts: LocalizedContentSource = {
  type: "project_form",
  async list(db) {
    const form = await nativeForm(db);
    if (!form) return [];
    const { template, sections } = form;
    return [{ id: "1", label: "", content: { template, sections } }];
  },
  async edit(actorId, _id, change) {
    await withTransaction(async (db) => {
      await db.query(`SELECT pg_advisory_xact_lock(hashtextextended('project-form',0))`);
      const { template, sections } = (await nativeForm(db)) ?? {};
      const next = change({ template, sections });
      await writeNativeForm(db, actorId, next as ProjectForm);
    });
  },
};
