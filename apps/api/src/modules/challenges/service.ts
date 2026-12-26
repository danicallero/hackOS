import { isDeepStrictEqual } from "node:util";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import type { I18nText, Question } from "@hackos/shared/questions";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import {
  assertFixtureEnterpriseScope,
  assertFixtureQueueScope,
  assertFixtureQueueScopes,
} from "../../lib/fixture-queue-scope.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { mirrorTranslations } from "../../lib/i18n-text.js";
import type { LocalizedContent, LocalizedContentSource } from "../../lib/localized-content.js";
import { translationsOf } from "../../lib/translations.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { notifyMany } from "../notifications/service.js";
import { announceQueueOutcomes, enrollReposInMandatoryChallenges } from "../projects/service.js";
import { broadcastQueueEvent } from "../queue/broadcast.js";
import {
  challengePanelLocked,
  evaluationStarted,
  lockEvaluationEntriesForChallenges,
  lockEvaluationEntriesForGroup,
} from "../queue/evaluation-lock.js";
import { challengeQueueGroupId } from "../queue/groups.js";
import {
  DEFAULT_WAITING_CAPACITY,
  QUEUE_WAITING_CAPACITY_SQL,
  setQueueWaitingCapacity,
} from "../queue/waiting-capacity.js";
import type { ChallengeAccess } from "./access.js";
import { type ChallengePatch, type ChallengeQueue, restorePatch } from "./restore.js";
import {
  CHALLENGE_GENERAL_FIELDS,
  type ChallengeAlertBody,
  type CreateChallengeBody,
  type PublishChallengeBody,
  type UpdateChallengeBody,
} from "./schemas.js";

/** The plain columns serve consumers without languages: English, or whichever was written. */
const plainMirror = (text: I18nText | null | undefined): string =>
  (text && mirrorTranslations(text).text) || "";

/** Sponsor owners cannot edit these on a publicly visible challenge; admins can. */
function isFrozenForOwner(visibility: string): boolean {
  return visibility === "visible";
}

function snapshotOf(row: Record<string, unknown>) {
  return {
    title: row.title,
    title_i18n: row.title_i18n,
    description: row.description,
    description_i18n: row.description_i18n,
    criteria: row.criteria,
    criteria_i18n: row.criteria_i18n,
    prizes: row.prizes,
    observations: row.observations,
    judging_panel_criteria: row.judging_panel_criteria,
    target_seconds_per_team: row.target_seconds_per_team,
    max_in_waiting_area: row.max_in_waiting_area,
    mandatory: row.mandatory,
    visibility: row.visibility,
    available_from: row.available_from,
  };
}

/** The waiting room capacity, and the presentation time without a target, are the queue's (H46). */
const editableColumns = (challenge: string) =>
  `${[
    "id",
    "title",
    "title_i18n",
    "description",
    "description_i18n",
    "criteria",
    "criteria_i18n",
    "prizes",
    "observations",
    "judging_panel_criteria",
    "target_seconds_per_team",
    "mandatory",
    "visibility",
    "available_from",
    "created_at",
    "updated_at",
  ]
    .map((column) => `${challenge}.${column}`)
    .join(", ")},
  (SELECT ${QUEUE_WAITING_CAPACITY_SQL}
     FROM queue_group_challenges qgc
     JOIN queue_groups qg ON qg.id = qgc.queue_group_id
    WHERE qgc.challenge_id = ${challenge}.id) AS max_in_waiting_area,
  ${challenge}.preparation_seconds,
  COALESCE(${challenge}.target_seconds_per_team,
    (SELECT round(timing.target_minutes * 60)::int
       FROM queue_group_challenges qgc
      CROSS JOIN LATERAL queue_group_timing(qgc.queue_group_id) timing
      WHERE qgc.challenge_id = ${challenge}.id)) AS presentation_seconds,
  (SELECT jsonb_build_object('id', qg.id, 'name', qg.display_name, 'shared',
            (SELECT count(*) > 1 FROM queue_group_challenges member
              WHERE member.queue_group_id = qg.id))
     FROM queue_group_challenges qgc
     JOIN queue_groups qg ON qg.id = qgc.queue_group_id
    WHERE qgc.challenge_id = ${challenge}.id) AS queue`;

const EDITABLE_COLUMNS = editableColumns("challenges");
const EDITABLE_COLUMNS_FROM_CHALLENGE = editableColumns("c");

function challengeReadModel(row: Record<string, unknown>) {
  return {
    ...row,
    id: Number(row.id),
    title: translationsOf(row.title_i18n, String(row.title ?? "")),
    description: translationsOf(row.description_i18n, String(row.description ?? "")),
    criteria: translationsOf(row.criteria_i18n, (row.criteria as string | null) ?? null),
  };
}

/** The scheduled start does not lock the panel. */
export async function judgingStartsAt(): Promise<Date | null> {
  const { rows } = await pool.query(`SELECT schedule_start_at FROM queue_settings WHERE id = 1`);
  const raw = rows[0]?.schedule_start_at;
  return raw ? new Date(raw) : null;
}

/**
 * H44/H46: group lock then entry locks, the order evaluation submission uses, so the answer holds
 * until commit.
 */
async function lockPanel(db: Queryable, challengeId: number): Promise<void> {
  const queueGroupId = await lockQueue(db, challengeId);
  if (queueGroupId !== null) await lockEvaluationEntriesForGroup(db, queueGroupId);
  else await lockEvaluationEntriesForChallenges(db, [challengeId]);
}

async function lockQueue(db: Queryable, challengeId: number): Promise<number | null> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT qg.id
       FROM queue_group_challenges qgc
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      WHERE qgc.challenge_id = $1
      FOR UPDATE OF qg`,
    [challengeId],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

/** Only meaningful after `lockPanel` in the same transaction. */
async function assertPanelUnlocked(db: Queryable, challengeId: number): Promise<void> {
  if (await evaluationStarted(db, challengeId)) {
    throw new ConflictError("Judging panel is locked: a team has already been evaluated", {
      code: "panel_locked",
    });
  }
}

export async function getChallenge(challengeId: number, fixtureMarker = false) {
  const { rows } = await pool.query(
    `SELECT ${EDITABLE_COLUMNS_FROM_CHALLENGE},
            jsonb_build_object('id', ent.id, 'name', ent.name, 'logoUrl', ent.logo_url,
              'logoNegativeUrl', COALESCE(ent.logo_negative_url, ent.logo_url)) AS enterprise
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprises ent ON ent.id = author.enterprise_id
      WHERE c.id = $1 AND c.is_test_account = $2`,
    [challengeId, fixtureMarker],
  );
  if (!rows[0]) throw new NotFoundError("Challenge not found", { challengeId });
  return challengeReadModel(rows[0]);
}

/** #856: UNION (not UNION ALL) so someone both planning and entered gets one alert per channel. */
async function alertRecipients(
  db: Queryable,
  challengeId: number,
  target: ChallengeAlertBody["target"],
  fixtureMarker: boolean,
): Promise<Array<{ id: number; language: string | null }>> {
  const sql =
    target === "participants"
      ? `SELECT u.id, u.language
           FROM users u
          WHERE u.is_test_account = $1
            AND EXISTS (SELECT 1 FROM user_event_access event_access WHERE event_access.user_id = u.id)
          ORDER BY u.id
          FOR SHARE`
      : `WITH recipients AS (
           SELECT m.user_id
             FROM queue_entries qe
             JOIN submissions m ON m.repo_id = qe.repo_id AND m.status = 'active'
            WHERE qe.challenge_id = $2
           UNION
           SELECT m.user_id FROM project_challenges pc JOIN submissions m ON m.repo_id=pc.repo_id AND m.status='active' WHERE pc.challenge_id=$2
         )
         SELECT u.id, u.language
           FROM users u JOIN recipients r ON r.user_id = u.id
          WHERE u.account_state = 'active' AND u.anonymized_at IS NULL AND u.is_test_account = $1
          ORDER BY u.id
          FOR SHARE`;
  const { rows } = await db.query<{ id: number; language: string | null }>(
    sql,
    target === "participants" ? [fixtureMarker] : [fixtureMarker, challengeId],
  );
  return rows;
}

/** #856, H51 */
export async function sendChallengeAlert(
  challengeId: number,
  actorId: number,
  input: ChallengeAlertBody,
  access: ChallengeAccess,
): Promise<{ recipients: number }> {
  if (input.target === "participants" && access !== "admin") {
    throw new ForbiddenError("Only staff can alert all event participants");
  }
  return withTransaction(async (db) => {
    const fixtureMarker = await isSyntheticOperator(db, actorId);
    const { rows: challengeRows } = await db.query<{ id: number }>(
      `SELECT id FROM challenges WHERE id = $1 AND is_test_account = $2 FOR SHARE`,
      [challengeId, fixtureMarker],
    );
    if (!challengeRows[0]) throw new NotFoundError("Challenge not found", { challengeId });
    const recipients = await alertRecipients(db, challengeId, input.target, fixtureMarker);
    await notifyMany(
      db,
      recipients.map((recipient) => {
        const language =
          recipient.language === "es" || recipient.language === "gl" ? recipient.language : "en";
        return {
          userId: recipient.id,
          actorId,
          fixtureMarker,
          category: "challenge",
          payload: {
            subject: input.title[language],
            body: input.body[language],
            vars: { challengeId, target: input.target },
          },
        };
      }),
    );
    await audit(db, {
      actorId,
      entityType: "challenge",
      entityId: challengeId,
      action: "alert.send",
      after: { target: input.target, recipientCount: recipients.length },
      source: access === "owner" ? "sponsor" : "staff",
    });
    return { recipients: recipients.length };
  });
}

export async function listOwnedChallenges(userId: number) {
  const fixtureMarker = await isSyntheticOperator(pool, userId);
  const { rows } = await pool.query(
    `SELECT ${EDITABLE_COLUMNS_FROM_CHALLENGE}, ent.name AS enterprise_name, ent.id AS enterprise_id
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprises ent ON ent.id = author.enterprise_id
       JOIN sponsors mine ON mine.enterprise_id = author.enterprise_id
      WHERE mine.user_id = $1 AND c.is_test_account = $2 AND c.event_key = current_edition()
      ORDER BY c.id`,
    [userId, fixtureMarker],
  );
  return rows.map(challengeReadModel);
}

/** H46 */
export async function listAssignedJudgeChallenges(userId: number) {
  const fixtureMarker = await isSyntheticOperator(pool, userId);
  const { rows } = await pool.query(
    `SELECT DISTINCT ${EDITABLE_COLUMNS_FROM_CHALLENGE}, ent.name AS enterprise_name, ent.id AS enterprise_id
       FROM enterprise_judge_links j
       JOIN sponsors author ON author.enterprise_id = j.enterprise_id
       JOIN challenges c ON c.author = author.id
       JOIN enterprises ent ON ent.id = author.enterprise_id
      WHERE j.user_id = $1 AND c.is_test_account = $2 AND c.event_key = current_edition()
      ORDER BY c.id`,
    [userId, fixtureMarker],
  );
  return rows.map(challengeReadModel);
}

export async function listAllChallenges(fixtureMarker = false) {
  const { rows } = await pool.query(
    `SELECT ${EDITABLE_COLUMNS_FROM_CHALLENGE}, ent.name AS enterprise_name, ent.id AS enterprise_id
       FROM challenges c
       JOIN sponsors author ON author.id = c.author
       JOIN enterprises ent ON ent.id = author.enterprise_id
      WHERE c.is_test_account = $1 AND c.event_key = current_edition()
      ORDER BY c.id`,
    [fixtureMarker],
  );
  return rows.map(challengeReadModel);
}

async function ensureEnterpriseSponsorAnchor(db: Queryable, enterpriseId: number): Promise<number> {
  const enterprise = await db.query(
    `SELECT id FROM enterprises WHERE id = $1 AND event_key = current_edition()`,
    [enterpriseId],
  );
  if (!enterprise.rows[0]) throw new NotFoundError("Company not found", { enterpriseId });

  const existing = await db.query(
    `SELECT id
       FROM sponsors
      WHERE enterprise_id = $1
      ORDER BY (user_id IS NOT NULL), id
      LIMIT 1`,
    [enterpriseId],
  );
  if (existing.rows[0]) return Number(existing.rows[0].id);

  const created = await db.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, NULL) RETURNING id`,
    [enterpriseId],
  );
  return Number(created.rows[0].id);
}

/**
 * Plain-string consumers (queue, projects, exports) read title/criteria, which must mirror
 * their first written language, English first.
 */
async function newChallengeTitle(client: Queryable, input: CreateChallengeBody) {
  const titleI18n = input.titleI18n;
  const title = plainMirror(titleI18n) || input.title;
  if (title) return { title, titleI18n };
  const { rows } = await client.query<{ name: string }>(
    `SELECT name FROM enterprises WHERE id = $1`,
    [input.enterpriseId],
  );
  const name = rows[0]!.name;
  const named = { en: `${name} challenge`, es: `Reto de ${name}`, gl: `Reto de ${name}` };
  return { title: named.en, titleI18n: named };
}

function newChallengeValues(input: CreateChallengeBody) {
  const translated = (value: unknown) => (value ? JSON.stringify(value) : null);
  const optional = (value: unknown) => (value === undefined ? null : JSON.stringify(value));
  return [
    input.descriptionI18n ? plainMirror(input.descriptionI18n) : (input.description ?? ""),
    translated(input.descriptionI18n),
    criteriaText(input),
    translated(input.criteriaI18n),
    optional(input.prizes),
    optional(input.judgingPanelCriteria),
    input.targetSeconds ?? null,
    input.mandatory ?? false,
    input.availableFrom ?? null,
    input.observations ?? "",
  ];
}

function criteriaText(input: CreateChallengeBody): string | null {
  return input.criteriaI18n ? plainMirror(input.criteriaI18n) || null : (input.criteria ?? null);
}

async function editionRepoIds(client: Queryable, fixtureMarker: boolean, challengeId: number) {
  const { rows } = await client.query(
    `SELECT id FROM repos
      WHERE is_test_account = $1
        AND event_key = (SELECT event_key FROM challenges WHERE id = $2)
      ORDER BY id`,
    [fixtureMarker, challengeId],
  );
  return rows.map((row: { id: number }) => Number(row.id));
}

/** H43/H44 */
export async function createChallenge(input: CreateChallengeBody, actorId: number) {
  const result = await withTransaction(async (client) => {
    await assertFixtureEnterpriseScope(client, actorId, input.enterpriseId);
    const fixtureMarker = await isSyntheticOperator(client, actorId);
    const authorId = await ensureEnterpriseSponsorAnchor(client, input.enterpriseId);
    const { title, titleI18n } = await newChallengeTitle(client, input);
    const { rows: inserted } = await client.query<{ id: number }>(
      `INSERT INTO challenges
         (author, title, title_i18n, description, description_i18n, criteria, criteria_i18n,
          prizes, judging_panel_criteria, target_seconds_per_team,
          mandatory, visibility, available_from, observations,
          is_test_account)
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
               $11, 'hidden', $12, $13, $14)
       RETURNING id`,
      [
        authorId,
        title,
        titleI18n ? JSON.stringify(titleI18n) : null,
        ...newChallengeValues(input),
        fixtureMarker,
      ],
    );
    const challengeId = Number(inserted[0]?.id);
    if (input.maxInWaitingArea != null) {
      const queueGroupId = await challengeQueueGroupId(client, challengeId);
      if (queueGroupId === null) throw new Error("The new challenge has no queue");
      await setQueueWaitingCapacity(client, queueGroupId, input.maxInWaitingArea);
    }
    const { rows } = await client.query(
      `SELECT author, ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1`,
      [challengeId],
    );
    const created = rows[0];

    await client.query(
      `INSERT INTO challenge_versions (challenge_id, editor_id, snapshot)
       VALUES ($1, $2, $3::jsonb)`,
      [created.id, actorId, JSON.stringify(snapshotOf(created))],
    );

    await audit(client, {
      actorId,
      entityType: "challenge",
      entityId: created.id,
      action: "created",
      after: {
        enterpriseId: input.enterpriseId,
        title: created.title,
        visibility: created.visibility,
      },
    });

    const repoIds = input.mandatory ? await editionRepoIds(client, fixtureMarker, created.id) : [];
    const outcomes = await enrollReposInMandatoryChallenges(client, actorId, repoIds, [created.id]);
    return { created, outcomes };
  });
  await announceQueueOutcomes(result.outcomes);
  return result.created;
}

/**
 * H45: `availableFrom` is only the scheduler trigger; it does not hide an already-visible
 * challenge.
 */
export async function publishChallenge(
  challengeId: number,
  actorId: number,
  input: PublishChallengeBody,
) {
  return withTransaction(async (client) => {
    await assertFixtureQueueScope(client, actorId, "challenge", challengeId);
    const beforeRes = await client.query(
      `SELECT ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1 FOR UPDATE`,
      [challengeId],
    );
    const before = beforeRes.rows[0];
    if (!before) throw new NotFoundError("Challenge not found", { challengeId });

    const availableFrom = input.availableFrom ?? null;
    const updated = await client.query(
      `UPDATE challenges
          SET visibility = 'visible',
              available_from = $2,
              updated_at = now()
        WHERE id = $1
        RETURNING ${EDITABLE_COLUMNS}`,
      [challengeId, availableFrom],
    );
    const after = updated.rows[0];

    await client.query(
      `INSERT INTO challenge_versions (challenge_id, editor_id, snapshot)
       VALUES ($1, $2, $3::jsonb)`,
      [challengeId, actorId, JSON.stringify(snapshotOf(after))],
    );

    await audit(client, {
      actorId,
      entityType: "challenge",
      entityId: challengeId,
      action: "published",
      before: { visibility: before.visibility, available_from: before.available_from },
      after: { visibility: after.visibility, available_from: after.available_from },
    });

    return after;
  });
}

/** H45: also clears a pending reveal, so a hidden challenge never carries a stale schedule. */
export async function unpublishChallenge(challengeId: number, actorId: number) {
  return withTransaction(async (client) => {
    await assertFixtureQueueScope(client, actorId, "challenge", challengeId);
    const beforeRes = await client.query(
      `SELECT ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1 FOR UPDATE`,
      [challengeId],
    );
    const before = beforeRes.rows[0];
    if (!before) throw new NotFoundError("Challenge not found", { challengeId });

    const updated = await client.query(
      `UPDATE challenges
          SET visibility = 'hidden',
              available_from = NULL,
              updated_at = now()
        WHERE id = $1
        RETURNING ${EDITABLE_COLUMNS}`,
      [challengeId],
    );
    const after = updated.rows[0];

    await client.query(
      `INSERT INTO challenge_versions (challenge_id, editor_id, snapshot)
       VALUES ($1, $2, $3::jsonb)`,
      [challengeId, actorId, JSON.stringify(snapshotOf(after))],
    );

    await audit(client, {
      actorId,
      entityType: "challenge",
      entityId: challengeId,
      action: "unpublished",
      before: { visibility: before.visibility },
      after: { visibility: after.visibility },
    });

    return after;
  });
}

/** H45: clears any pending `available_from` so the scheduled publisher cannot undo the choice. */
export async function setChallengesVisibility(
  challengeIds: number[],
  visible: boolean,
  actorId: number,
) {
  if (challengeIds.length === 0) return { updated: [] as number[] };
  return withTransaction(async (client) => {
    await assertFixtureQueueScopes(
      client,
      actorId,
      challengeIds.map((id) => ({ resource: "challenge" as const, id })),
    );
    const visibility = visible ? "visible" : "hidden";
    const { rows } = await client.query(
      `UPDATE challenges
          SET visibility = $2,
              available_from = NULL,
              updated_at = now()
        WHERE id = ANY($1::int[])
        RETURNING id`,
      [challengeIds, visibility],
    );
    await auditMany(
      client,
      rows.map((row) => ({
        actorId,
        entityType: "challenge",
        entityId: Number(row.id),
        action: visible ? "published" : "unpublished",
        after: { visibility },
      })),
    );
    return { updated: rows.map((r) => Number(r.id)) };
  });
}

type Column = [column: string, value: unknown, cast?: string];

/** Listed in the order refusals are reported. */
const STAFF_ONLY_FIELDS = [
  ["availableFrom", "Challenge reveal scheduling can only be edited by admins"],
  ["mandatory", "Only staff can make a challenge mandatory"],
  ["visibility", "Challenge visibility can only be edited by admins"],
] as const;

function assertOwnerMayEdit(
  access: ChallengeAccess,
  before: { visibility: string },
  patch: ChallengePatch,
  challengeId: number,
) {
  if (access !== "owner") return;
  const touchesGeneralField = CHALLENGE_GENERAL_FIELDS.some((field) => patch[field] !== undefined);
  if (isFrozenForOwner(before.visibility) && touchesGeneralField)
    throw new ForbiddenError("Visible challenges can only be edited by admins", {
      challengeId,
      visibility: before.visibility,
      code: ERROR_REASONS.CHALLENGE_VISIBLE_LOCKED,
    });
  const staffOnly = STAFF_ONLY_FIELDS.find(([field]) => patch[field] !== undefined);
  if (staffOnly) throw new ForbiddenError(staffOnly[1], { challengeId });
}

const jsonOrNull = (value: unknown) => (value === null ? null : JSON.stringify(value));

function titleColumns(patch: ChallengePatch, before: { title: string }): Column[] {
  if (patch.titleI18n !== undefined)
    return [
      ["title_i18n", jsonOrNull(patch.titleI18n), "::jsonb"],
      ["title", plainMirror(patch.titleI18n) || patch.title || before.title],
    ];
  return patch.title === undefined ? [] : [["title", patch.title]];
}

function descriptionColumns(patch: ChallengePatch): Column[] {
  if (patch.descriptionI18n !== undefined)
    return [
      ["description_i18n", jsonOrNull(patch.descriptionI18n), "::jsonb"],
      [
        "description",
        patch.descriptionI18n ? plainMirror(patch.descriptionI18n) : (patch.description ?? ""),
      ],
    ];
  return patch.description === undefined ? [] : [["description", patch.description]];
}

function criteriaColumns(patch: ChallengePatch): Column[] {
  if (patch.criteriaI18n !== undefined)
    return [
      ["criteria_i18n", jsonOrNull(patch.criteriaI18n), "::jsonb"],
      [
        "criteria",
        patch.criteriaI18n ? plainMirror(patch.criteriaI18n) || null : (patch.criteria ?? null),
      ],
    ];
  return patch.criteria === undefined ? [] : [["criteria", patch.criteria]];
}

function challengeColumns(patch: ChallengePatch, before: { title: string }): Column[] {
  const plain: Column[] = [
    ["observations", patch.observations],
    ["target_seconds_per_team", patch.targetSeconds],
    ["mandatory", patch.mandatory],
    ["visibility", patch.visibility],
    ["available_from", patch.availableFrom ?? null],
  ];
  const present = plain.filter(([column, value]) =>
    column === "available_from" ? patch.availableFrom !== undefined : value !== undefined,
  );
  return [
    ...titleColumns(patch, before),
    ...descriptionColumns(patch),
    ...criteriaColumns(patch),
    ...(patch.prizes === undefined
      ? []
      : [["prizes", jsonOrNull(patch.prizes), "::jsonb"] as Column]),
    ...(patch.judgingPanelCriteria === undefined
      ? []
      : [["judging_panel_criteria", jsonOrNull(patch.judgingPanelCriteria), "::jsonb"] as Column]),
    ...present,
  ];
}

/** H46: in a shared queue the value is every member challenge's, so it only changes on the queue. */
async function saveWaitingCapacity(
  client: Queryable,
  challengeId: number,
  queue: ChallengeQueue | null,
  capacity: number,
): Promise<void> {
  if (!queue) throw new NotFoundError("Challenge has no queue group", { challengeId });
  if (queue.shared) {
    throw new ConflictError("The waiting room capacity of a shared queue is edited on the queue", {
      challengeId,
      queueGroupId: queue.id,
      code: ERROR_REASONS.QUEUE_CAPACITY_SHARED,
    });
  }
  await setQueueWaitingCapacity(client, queue.id, capacity);
}

async function newlyMandatoryRepoIds(
  client: Queryable,
  patch: ChallengePatch,
  before: { mandatory: boolean | null },
  editorId: number,
  challengeId: number,
): Promise<number[]> {
  if (patch.mandatory !== true || before.mandatory === true) return [];
  return editionRepoIds(client, await isSyntheticOperator(client, editorId), challengeId);
}

interface ChallengeEdit {
  action: "updated" | "restored";
  locksPanel: boolean;
  changesCapacity?: boolean;
  /** Runs under the challenge row lock, for patches that depend on the current values. */
  patchFor: (db: Queryable, current: Record<string, unknown>) => Promise<ChallengePatch>;
}

/** H44: the version snapshot and audit row are written in the same transaction as the edit. */
async function editChallenge(
  challengeId: number,
  editorId: number,
  access: ChallengeAccess,
  edit: ChallengeEdit,
) {
  await assertFixtureQueueScope(pool, editorId, "challenge", challengeId);

  const result = await withTransaction(async (client) => {
    await assertFixtureQueueScope(client, editorId, "challenge", challengeId);
    // Lock order: group and entry locks before the challenge row lock.
    if (edit.locksPanel) await lockPanel(client, challengeId);
    else if (edit.changesCapacity) await lockQueue(client, challengeId);
    const { rows: currentRows } = await client.query(
      `SELECT ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1 FOR UPDATE`,
      [challengeId],
    );
    const before = currentRows[0];
    if (!before) throw new NotFoundError("Challenge not found", { challengeId });

    const patch = await edit.patchFor(client, before);
    if (patch.judgingPanelCriteria !== undefined) await assertPanelUnlocked(client, challengeId);
    assertOwnerMayEdit(access, before, patch, challengeId);

    // Before the update, whose RETURNING reads the queue's value.
    if (patch.maxInWaitingArea !== undefined) {
      const capacity = patch.maxInWaitingArea ?? DEFAULT_WAITING_CAPACITY;
      await saveWaitingCapacity(client, challengeId, before.queue, capacity);
    }
    const columns = challengeColumns(patch, before);
    const sets = columns.map(([column, , cast = ""], index) => `${column} = $${index + 1}${cast}`);
    const values: unknown[] = columns.map(([, value]) => value);
    const i = columns.length + 1;

    values.push(challengeId);
    const { rows: updatedRows } = await client.query(
      `UPDATE challenges SET ${["updated_at = now()", ...sets].join(", ")} WHERE id = $${i} RETURNING ${EDITABLE_COLUMNS}`,
      values,
    );
    const after = updatedRows[0];

    await client.query(
      `INSERT INTO challenge_versions (challenge_id, editor_id, snapshot)
       VALUES ($1, $2, $3::jsonb)`,
      [challengeId, editorId, JSON.stringify(snapshotOf(after))],
    );

    await audit(client, {
      actorId: editorId,
      entityType: "challenge",
      entityId: challengeId,
      action: edit.action,
      changedFields: Object.keys(patch),
      before,
      after,
    });

    const repoIds = await newlyMandatoryRepoIds(client, patch, before, editorId, challengeId);
    const outcomes = await enrollReposInMandatoryChallenges(client, editorId, repoIds, [
      challengeId,
    ]);
    return { after, outcomes, capacityChanged: patch.maxInWaitingArea !== undefined };
  });
  await announceQueueOutcomes(result.outcomes);
  if (result.capacityChanged) {
    const queueGroupId = result.after.queue.id;
    await broadcastQueueEvent(pool, "queueGroup", queueGroupId, EVENTS.QUEUE_ROOM_CHANGED, {
      queueGroupId,
    });
  }
  return result.after;
}

export async function updateChallenge(
  challengeId: number,
  editorId: number,
  patch: UpdateChallengeBody,
  access: ChallengeAccess = "owner",
) {
  return editChallenge(challengeId, editorId, access, {
    action: "updated",
    locksPanel: patch.judgingPanelCriteria !== undefined,
    changesCapacity: patch.maxInWaitingArea !== undefined,
    patchFor: async () => patch,
  });
}

/** H74: visibility, reveal date and mandatory stay. */
export async function restoreChallengeVersion(
  challengeId: number,
  versionId: number,
  editorId: number,
  access: ChallengeAccess,
) {
  return editChallenge(challengeId, editorId, access, {
    action: "restored",
    // Whether the panel differs is only known once the row is locked, too late to take its locks.
    locksPanel: true,
    patchFor: async (client, current) => {
      const { rows } = await client.query(
        `SELECT snapshot FROM challenge_versions WHERE id = $1 AND challenge_id = $2`,
        [versionId, challengeId],
      );
      if (!rows[0]) throw new NotFoundError("Version not found", { challengeId, versionId });
      const patch = restorePatch(rows[0].snapshot, current);
      if (isDeepStrictEqual(patch, {}))
        throw new ConflictError("This version matches the current content", {
          code: ERROR_REASONS.VERSION_MATCHES_CURRENT,
        });
      return patch;
    },
  });
}

/** #1083: without its challenge nobody could earn the certificate again. */
async function assertNoCertificateRequires(
  client: Queryable,
  challengeId: number,
  actorId: number,
) {
  const { rows } = await client.query<{ names: string | null }>(
    `SELECT string_agg(COALESCE(ct.name_i18n->>u.language, ct.name_i18n->>'en', '#' || ct.id), ', '
                       ORDER BY ct.id) AS names
       FROM certificate_types ct LEFT JOIN users u ON u.id = $2
      WHERE ct.demo_challenge_id = $1`,
    [challengeId, actorId],
  );
  const certificates = rows[0]?.names;
  if (!certificates) return;
  throw new ConflictError(`Certificates require this challenge: ${certificates}`, {
    code: ERROR_REASONS.CHALLENGE_REQUIRED_BY_CERTIFICATE,
    challengeId,
    certificates,
  });
}

/**
 * H44: blocked rather than cascaded, because deleting an in-use challenge would violate foreign
 * keys or, where rows cascade (versions, queue group links), silently destroy judging and audit
 * history.
 */
export async function deleteChallenge(challengeId: number, actorId: number) {
  await assertFixtureQueueScope(pool, actorId, "challenge", challengeId);
  return withTransaction(async (client) => {
    // Lock order: the group before the challenge row, as in merge and split.
    await lockPanel(client, challengeId);
    const beforeRes = await client.query(
      `SELECT ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1 FOR UPDATE`,
      [challengeId],
    );
    const before = beforeRes.rows[0];
    if (!before) throw new NotFoundError("Challenge not found", { challengeId });

    const { rows: usageRows } = await client.query(
      `SELECT
          EXISTS (SELECT 1 FROM queue_entries WHERE challenge_id = $1) AS has_queue_entries,
          EXISTS (SELECT 1 FROM challenge_winners WHERE challenge_id = $1) AS has_winners,
          EXISTS (
            SELECT 1
              FROM room_queue_groups rqg
              JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
             WHERE qgc.challenge_id = $1
          ) AS assigned_to_room`,
      [challengeId],
    );
    const usage = usageRows[0] as {
      has_queue_entries: boolean;
      has_winners: boolean;
      assigned_to_room: boolean;
    };
    if (usage.has_queue_entries || usage.has_winners || usage.assigned_to_room) {
      throw new ConflictError("Challenge is in use and cannot be deleted. Unpublish it instead.", {
        challengeId,
        hasQueueEntries: usage.has_queue_entries,
        hasWinners: usage.has_winners,
        assignedToRoom: usage.assigned_to_room,
      });
    }

    await assertNoCertificateRequires(client, challengeId, actorId);

    await client.query(`DELETE FROM challenges WHERE id = $1`, [challengeId]);

    await audit(client, {
      actorId,
      entityType: "challenge",
      entityId: challengeId,
      action: "deleted",
      before: { title: before.title, visibility: before.visibility },
    });
  });
}

/**
 * H45: `available_from` is only a trigger; visible rows stay visible even with a future timestamp.
 */
export async function revealDueChallenges(client: Queryable = pool): Promise<number[]> {
  const { rows } = await client.query(
    `UPDATE challenges
        SET visibility = 'visible',
            available_from = NULL,
            updated_at = now()
      WHERE visibility = 'hidden'
        AND event_key = current_edition()
        AND event_key NOT IN (SELECT event_key FROM editions WHERE status = 'closed')
        AND available_from IS NOT NULL
        AND available_from <= now()
      RETURNING id`,
  );
  return rows.map((r: { id: number }) => Number(r.id));
}

export async function listVersions(challengeId: number) {
  const { rows: challengeRows } = await pool.query(
    `SELECT ${EDITABLE_COLUMNS} FROM challenges WHERE id = $1`,
    [challengeId],
  );
  const current = challengeRows[0];
  const { rows } = await pool.query(
    `SELECT v.id, v.editor_id, v.snapshot, v.created_at, u.name, u.surname
       FROM challenge_versions v
       LEFT JOIN users u ON u.id = v.editor_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
      WHERE v.challenge_id = $1
      ORDER BY v.created_at DESC, v.id DESC`,
    [challengeId],
  );
  return rows.map((version: Record<string, unknown>) => ({
    ...version,
    restorable: Boolean(
      current &&
        Object.keys(restorePatch(version.snapshot as Record<string, unknown>, current)).length,
    ),
  }));
}

/** H44 */
export async function previewPanel(challengeId: number, fixtureMarker = false) {
  const { rows } = await pool.query(
    `SELECT title, judging_panel_criteria FROM challenges WHERE id = $1 AND is_test_account = $2`,
    [challengeId, fixtureMarker],
  );
  const challenge = rows[0];
  if (!challenge) throw new NotFoundError("Challenge not found", { challengeId });
  const raw = challenge.judging_panel_criteria;
  const questions: Question[] = Array.isArray(raw) ? raw : [];
  const startsAt = await judgingStartsAt();
  return {
    challengeId,
    title: challenge.title,
    questions,
    locked: await challengePanelLocked(challengeId),
    judgingStartsAt: startsAt ? startsAt.toISOString() : null,
  };
}

const CHALLENGE_TEXTS = {
  title: "titleI18n",
  description: "descriptionI18n",
  criteria: "criteriaI18n",
} as const satisfies Record<string, keyof ChallengePatch>;

function challengeContent(row: Record<string, unknown>): LocalizedContent {
  return {
    title: translationsOf(row.title_i18n, row.title as string),
    description: translationsOf(row.description_i18n, row.description as string | null),
    criteria: translationsOf(row.criteria_i18n, row.criteria as string | null),
    judging: row.judging_panel_criteria,
  };
}

export const challengeTexts: LocalizedContentSource = {
  type: "challenge",
  async list(db) {
    const { rows } = await db.query(
      `SELECT ${EDITABLE_COLUMNS} FROM challenges
        WHERE event_key = current_edition() AND NOT is_test_account ORDER BY title, id`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      label: row.title,
      content: challengeContent(row),
    }));
  },
  async edit(actorId, id, change) {
    await editChallenge(Number(id), actorId, "admin", {
      action: "updated",
      // Whether the panel is touched is only known once the row is locked, too late for its locks.
      locksPanel: true,
      patchFor: async (_client, current) => {
        const before = challengeContent(current);
        const next = change(before);
        const patch: ChallengePatch = {};
        for (const [field, column] of Object.entries(CHALLENGE_TEXTS))
          if (!isDeepStrictEqual(next[field], before[field]))
            patch[column as "titleI18n"] = {
              en: "",
              es: "",
              gl: "",
              ...(next[field] as Partial<I18nText>),
            };
        if (!isDeepStrictEqual(next.judging, before.judging))
          patch.judgingPanelCriteria = next.judging as ChallengePatch["judgingPanelCriteria"];
        return patch;
      },
    });
  },
};
