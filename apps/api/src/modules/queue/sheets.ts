import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS } from "@hackos/shared/events";
import {
  type Answers,
  missingAnswers,
  type ScoringMode,
  sheetComplete,
  teamResult,
  weightedTotal,
} from "@hackos/shared/judging-scores";
import { type Question, validateAnswers } from "@hackos/shared/questions";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import {
  broadcastQueueEvent,
  broadcastQueueEventWithMarker,
  broadcastReviewChanged,
} from "./broadcast.js";
import {
  RESOLVED_PANEL_SQL,
  RESOLVED_SCORING_SQL,
  resolveChallengePanel,
} from "./criteria-merge.js";
import { lockQueueGroupForEntry } from "./evaluation-lock.js";
import { assertQueueRoomScope } from "./fixture-scope.js";
import { lockRoom } from "./room-lock.js";

/**
 * H36, H44: a judge writes on their own sheet, or on the room's shared one while they are its
 * scorer. `attempt_review` holds the team's result over the sheets and is only written here.
 */

export interface SheetRow {
  id: number;
  attempt_id: number;
  judge_id: number | null;
  shared: boolean;
  scores: Answers;
  notes: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface EntryContext {
  challengeId: number;
  roomId: number | null;
  configured: ScoringMode;
  scorer: { id: number; name: string; surname: string } | null;
}

export interface SheetPatch {
  scores?: Answers;
  notes?: string;
  /** H36: of a judge who watches the room's scorer. */
  privateNotes?: string;
}

/** Panels from before the question catalog (H44) are bare keys: they accept any value. */
export interface Panel {
  questions: Question[];
  bareKeys: Set<string>;
}

const isTyped = (question: unknown): question is Question =>
  typeof (question as { kind?: unknown } | null)?.kind === "string";

const bareKey = (question: unknown): unknown =>
  typeof question === "string" ? question : (question as { key?: unknown } | null)?.key;

export function panelOf(criteria: unknown): Panel {
  const all = Array.isArray(criteria) ? criteria : [];
  if (all.every(isTyped)) return { questions: all, bareKeys: new Set() };
  return {
    questions: [],
    bareKeys: new Set(all.map(bareKey).filter((key) => typeof key === "string")),
  };
}

function assertScoresAllowed(panel: Panel, scores: Answers): void {
  if (panel.bareKeys.size > 0) {
    const unknown = Object.keys(scores).find((key) => !panel.bareKeys.has(key));
    if (unknown !== undefined)
      throw new BadRequestError(`Unknown judging criterion "${unknown}"`, { criterion: unknown });
    return;
  }
  const errors = validateAnswers(panel.questions, scores);
  if (errors.length > 0)
    throw new BadRequestError(
      `Invalid answers: ${errors.map((e) => `${e.key}: ${e.message}`).join("; ")}`,
      { errors },
    );
}

function isComplete(panel: Panel, sheet: Pick<SheetRow, "scores" | "notes">): boolean {
  if (panel.bareKeys.size > 0) return [...panel.bareKeys].every((key) => key in sheet.scores);
  return sheetComplete(panel.questions, sheet);
}

/**
 * An evaluation the previous release saved, before or after a rollback, has no sheet: it was
 * everybody's, so it becomes the shared one.
 */
async function adoptEvaluations(client: Queryable, entryIds: number[]): Promise<void> {
  await client.query(
    `INSERT INTO judging_sheets
       (attempt_id, shared, scores, notes, completed_at, created_at, updated_at)
     SELECT ar.attempt_id, true, ar.scores, ar.notes,
            CASE WHEN ar.status = 'submitted' THEN ar.updated_at END, ar.created_at, ar.updated_at
       FROM attempt_review ar
      WHERE ar.attempt_id = ANY($1::int[])
        AND (ar.status = 'submitted' OR ar.scores <> '{}'::jsonb OR ar.notes <> '')
        AND NOT EXISTS (SELECT 1 FROM judging_sheets s WHERE s.attempt_id = ar.attempt_id)
     ON CONFLICT DO NOTHING`,
    [entryIds],
  );
}

async function entryContext(client: Queryable, entryId: number): Promise<EntryContext> {
  const { rows } = await client.query(
    `SELECT qe.challenge_id, qe.assigned_room_id, ${RESOLVED_SCORING_SQL} AS scoring,
            scorer.id AS scorer_id, scorer.name AS scorer_name, scorer.surname AS scorer_surname
       FROM queue_entries qe
       JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = false
       JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = false
       LEFT JOIN rooms room ON room.id = qe.assigned_room_id
       LEFT JOIN users scorer ON scorer.id = room.scorer_id
      WHERE qe.id = $1 AND qe.event_key = current_edition()`,
    [entryId],
  );
  const row = rows[0];
  if (!row) throw new NotFoundError("Queue entry not found", { entryId });
  return {
    challengeId: row.challenge_id,
    roomId: row.assigned_room_id,
    configured: row.scoring,
    scorer: row.scorer_id
      ? { id: row.scorer_id, name: row.scorer_name, surname: row.scorer_surname }
      : null,
  };
}

async function sheetsOf(client: Queryable, entryIds: number[]): Promise<SheetRow[]> {
  const { rows } = await client.query<SheetRow>(
    `SELECT * FROM judging_sheets WHERE attempt_id = ANY($1::int[]) ORDER BY attempt_id, id`,
    [entryIds],
  );
  return rows;
}

/** H44: another way of scoring only applies to the teams nobody has scored yet. */
export function scoringOf(configured: ScoringMode, sheets: SheetRow[]): ScoringMode {
  if (sheets.some((sheet) => sheet.shared)) return "room_scorer";
  const scored = sheets.some(
    (sheet) => sheet.completed_at !== null || Object.keys(sheet.scores).length > 0,
  );
  return scored ? "each_judge" : configured;
}

/** Private notes of the judges who watch the scorer are not part of the evaluation. */
export const evaluationSheets = (scoring: ScoringMode, sheets: SheetRow[]) =>
  sheets.filter((sheet) => sheet.shared === (scoring === "room_scorer"));

interface PeerRow {
  judge_id: number;
  name: string;
  surname: string;
}

async function judgesOf(client: Queryable, sheets: SheetRow[]): Promise<Map<number, PeerRow>> {
  const { rows } = await client.query<PeerRow>(
    `SELECT id AS judge_id, name, surname FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active'`,
    [sheets.map((sheet) => sheet.judge_id).filter((id) => id !== null)],
  );
  return new Map(rows.map((row) => [row.judge_id, row]));
}

/** The evaluation as one judge may see it. */
export async function readSheet(entryId: number, judgeId: number) {
  await entryContext(pool, entryId);
  await adoptEvaluations(pool, [entryId]);
  return sheetView(pool, entryId, judgeId);
}

async function sheetView(client: Queryable, entryId: number, judgeId: number) {
  const context = await entryContext(client, entryId);
  const sheets = await sheetsOf(client, [entryId]);
  const panel = panelOf(await resolveChallengePanel(client, context.challengeId));
  const scoring = scoringOf(context.configured, sheets);
  const own = sheets.find((sheet) => sheet.judge_id === judgeId);
  const shared = sheets.find((sheet) => sheet.shared);
  const sheet = scoring === "room_scorer" ? shared : own;
  const complete = sheet?.completed_at != null;
  const isScorer = context.scorer === null || context.scorer.id === judgeId;
  const others = scoring === "each_judge" ? sheets.filter((other) => other !== own) : [];
  const judges = await judgesOf(client, others);
  return {
    attempt_id: entryId,
    scoring,
    scorer: scoring === "room_scorer" ? context.scorer : null,
    editable: scoring === "each_judge" || (scoring === "room_scorer" && isScorer),
    sheet_id: sheet?.id ?? null,
    scores: sheet?.scores ?? {},
    notes: sheet?.notes ?? null,
    status: complete ? ("submitted" as const) : ("draft" as const),
    total: sheet ? weightedTotal(panel.questions, sheet.scores) : null,
    created_at: sheet?.created_at ?? null,
    updated_at: sheet?.updated_at ?? null,
    private_notes: scoring === "room_scorer" ? (own?.notes ?? "") : null,
    // H36: a colleague's answers only after the judge's own are in.
    peers: others.map((other) => ({
      ...(judges.get(other.judge_id ?? 0) ?? { judge_id: null, name: null, surname: null }),
      complete: other.completed_at !== null,
      answers:
        complete && other.completed_at !== null
          ? {
              scores: other.scores,
              notes: other.notes,
              total: weightedTotal(panel.questions, other.scores),
            }
          : null,
    })),
  };
}

export type SheetView = Awaited<ReturnType<typeof readSheet>>;

/** H46: every sheet that counts, for whoever may read the whole evaluation. */
export async function readEvaluationSheets(entryId: number, configured: ScoringMode) {
  await adoptEvaluations(pool, [entryId]);
  const all = await sheetsOf(pool, [entryId]);
  const scoring = scoringOf(configured, all);
  const sheets = evaluationSheets(scoring, all);
  const judges = await judgesOf(pool, sheets);
  return {
    scoring,
    sheets: sheets.map((sheet) => {
      const judge = judges.get(sheet.judge_id ?? 0);
      return {
        id: sheet.id,
        judge: judge ? { id: judge.judge_id, name: `${judge.name} ${judge.surname}`.trim() } : null,
        shared: sheet.shared,
        complete: sheet.completed_at !== null,
        scores: sheet.scores,
        notes: sheet.notes,
        updatedAt: sheet.updated_at.toISOString(),
      };
    }),
  };
}

interface EntryResult {
  entryId: number;
  scores: Answers;
  notes: string | null;
  status: "draft" | "submitted";
  total: number | null;
}

function entryResult(
  entryId: number,
  panel: Panel,
  configured: ScoringMode,
  sheets: SheetRow[],
): EntryResult {
  const counted = evaluationSheets(scoringOf(configured, sheets), sheets);
  const complete = counted.filter((sheet) => sheet.completed_at !== null);
  const done = complete.length > 0;
  const result = teamResult(panel.questions, done ? complete : counted);
  return {
    entryId,
    scores: result.scores,
    notes: result.notes,
    status: done ? "submitted" : "draft",
    total: done ? result.total : null,
  };
}

async function writeResults(client: Queryable, results: EntryResult[]): Promise<void> {
  await client.query(
    `INSERT INTO attempt_review (attempt_id, scores, notes, status, total)
     SELECT r."entryId", r.scores, r.notes, r.status, r.total
       FROM jsonb_to_recordset($1::jsonb)
            AS r("entryId" integer, scores jsonb, notes text, status text, total numeric)
     ON CONFLICT (attempt_id) DO UPDATE
       SET scores = EXCLUDED.scores, notes = EXCLUDED.notes, status = EXCLUDED.status,
           total = EXCLUDED.total`,
    [JSON.stringify(results)],
  );
}

/** Private notes stay out of the history that other judges read. */
async function recordVersion(
  client: Queryable,
  sheet: SheetRow,
  authorId: number,
  before: Pick<SheetRow, "scores" | "notes">,
): Promise<{ previous: Answers; next: Answers } | null> {
  const previous: Answers = {};
  const next: Answers = {};
  for (const [key, value] of Object.entries(sheet.scores)) {
    if (JSON.stringify(before.scores[key]) === JSON.stringify(value)) continue;
    previous[`scores.${key}`] = before.scores[key] ?? null;
    next[`scores.${key}`] = value;
  }
  if ((before.notes ?? "") !== (sheet.notes ?? "")) {
    previous.notes = before.notes;
    next.notes = sheet.notes;
  }
  if (Object.keys(next).length === 0) return null;
  await client.query(
    `INSERT INTO attempt_review_versions
       (attempt_id, sheet_id, author_id, changed_fields, previous, new)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      sheet.attempt_id,
      sheet.id,
      authorId,
      Object.keys(next),
      JSON.stringify(previous),
      JSON.stringify(next),
    ],
  );
  return { previous, next };
}

async function openSheet(
  client: Queryable,
  entryId: number,
  judgeId: number | null,
): Promise<SheetRow> {
  const shared = judgeId === null;
  await client.query(
    `INSERT INTO judging_sheets (attempt_id, judge_id, shared) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [entryId, judgeId, shared],
  );
  const { rows } = await client.query<SheetRow>(
    `SELECT * FROM judging_sheets
      WHERE attempt_id = $1 AND shared = $3 AND judge_id IS NOT DISTINCT FROM $2`,
    [entryId, judgeId, shared],
  );
  return rows[0] as SheetRow;
}

async function saveSheet(
  client: Queryable,
  sheet: SheetRow,
  panel: Panel,
  patch: Pick<SheetPatch, "scores" | "notes">,
): Promise<SheetRow> {
  const next = {
    scores: { ...sheet.scores, ...patch.scores },
    notes: patch.notes ?? sheet.notes,
  };
  const { rows } = await client.query<SheetRow>(
    `UPDATE judging_sheets
        SET scores = $2::jsonb, notes = $3,
            completed_at = CASE WHEN $4 THEN COALESCE(completed_at, now()) END
      WHERE id = $1
      RETURNING *`,
    [sheet.id, JSON.stringify(next.scores), next.notes, isComplete(panel, next)],
  );
  return rows[0] as SheetRow;
}

/** H36: the first to write scores for the room; after that only by taking over. */
async function claimScoring(client: Queryable, roomId: number, judgeId: number): Promise<boolean> {
  const room = await lockRoom(client, roomId);
  if (room.scorer_id === judgeId) return false;
  if (room.scorer_id !== null) {
    throw new ConflictError("Another judge is scoring for this room", {
      code: ERROR_REASONS.NOT_THE_SCORER,
      scorerId: room.scorer_id,
    });
  }
  await setScorer(client, roomId, judgeId, null);
  return true;
}

async function setScorer(
  client: Queryable,
  roomId: number,
  judgeId: number,
  previous: number | null,
): Promise<void> {
  await client.query(`UPDATE rooms SET scorer_id = $2 WHERE id = $1`, [roomId, judgeId]);
  await audit(client, {
    actorId: judgeId,
    entityType: "room",
    entityId: roomId,
    action: "take_scoring",
    before: { scorerId: previous },
    after: { scorerId: judgeId },
  });
}

/** H36: any judge of the room, at any time, so a scorer who leaves never stops the room. */
export async function takeOverScoring(roomId: number, judgeId: number) {
  const changed = await withTransaction(async (client) => {
    await assertQueueRoomScope(client, judgeId, roomId);
    const room = await lockRoom(client, roomId);
    if (room.scorer_id === judgeId) return false;
    await setScorer(client, roomId, judgeId, room.scorer_id);
    return true;
  });
  if (changed) await announceScorer(roomId);
  return { roomId, scorerId: judgeId };
}

const announceScorer = (roomId: number) =>
  afterCommit(`room ${roomId} scorer broadcast`, () =>
    broadcastQueueEvent(pool, "room", roomId, EVENTS.QUEUE_ROOM_CHANGED, { roomId }),
  );

async function currentScoring(client: Queryable, entryId: number) {
  const context = await entryContext(client, entryId);
  const sheets = await sheetsOf(client, [entryId]);
  const scoring = scoringOf(context.configured, sheets);
  if (scoring === "none") {
    throw new ConflictError("This challenge is judged without a form", {
      code: ERROR_REASONS.JUDGED_WITHOUT_FORM,
    });
  }
  return { context, sheets, scoring };
}

const changesEvaluation = (patch: SheetPatch) =>
  patch.scores !== undefined || patch.notes !== undefined;

interface SaveOptions {
  /**
   * H46, H53: a correction made outside the judging desk. It needs no scorer's turn, may name the
   * sheet it corrects, and is audited; the desk's trail is `attempt_review_versions`.
   */
  correction?: { sheetId?: number };
}

async function targetSheet(
  client: Queryable,
  entryId: number,
  actorId: number,
  { correction }: SaveOptions,
): Promise<SheetRow> {
  const { sheets, scoring } = await currentScoring(client, entryId);
  if (correction?.sheetId !== undefined) {
    const named = evaluationSheets(scoring, sheets).find(
      (sheet) => sheet.id === correction.sheetId,
    );
    if (!named)
      throw new NotFoundError("Sheet not found", { entryId, sheetId: correction.sheetId });
    return named;
  }
  return openSheet(client, entryId, scoring === "room_scorer" ? null : actorId);
}

async function savePrivateNotes(
  client: Queryable,
  entryId: number,
  judgeId: number,
  notes: string,
): Promise<void> {
  const { scoring } = await currentScoring(client, entryId);
  if (scoring !== "room_scorer")
    throw new BadRequestError("Private notes only go next to a shared sheet", { entryId });
  // The shared sheet is what keeps a later change of the setting from counting these notes.
  await openSheet(client, entryId, null);
  const own = await openSheet(client, entryId, judgeId);
  await client.query(`UPDATE judging_sheets SET notes = $2 WHERE id = $1`, [own.id, notes]);
}

export async function saveEvaluation(
  entryId: number,
  actorId: number,
  patch: SheetPatch,
  options: SaveOptions = {},
): Promise<SheetView> {
  const evaluates = changesEvaluation(patch);
  // On its own: inside, its insert would lock the entry before the room.
  await adoptEvaluations(pool, [entryId]);
  const saved = await withTransaction(async (client) => {
    // H46, plan/07 §2: queue group, room and entry, the order of every transition. A complete sheet
    // locks the form, so an edit of the form must not commit in between.
    await lockQueueGroupForEntry(client, entryId, "SHARE");
    const { context, scoring } = await currentScoring(client, entryId);
    const claimed =
      evaluates &&
      scoring === "room_scorer" &&
      !options.correction &&
      context.roomId !== null &&
      (await claimScoring(client, context.roomId, actorId));
    await client.query(`SELECT 1 FROM queue_entries WHERE id = $1 FOR UPDATE`, [entryId]);

    if (patch.privateNotes !== undefined)
      await savePrivateNotes(client, entryId, actorId, patch.privateNotes);

    const panel = panelOf(await resolveChallengePanel(client, context.challengeId));
    let changed = false;
    let statusChanged = false;
    if (evaluates) {
      if (patch.scores) assertScoresAllowed(panel, patch.scores);
      const before = await targetSheet(client, entryId, actorId, options);
      const after = await saveSheet(client, before, panel, patch);
      const version = await recordVersion(client, after, actorId, before);
      if (version) {
        changed = true;
        await writeResults(client, [
          entryResult(entryId, panel, context.configured, await sheetsOf(client, [entryId])),
        ]);
        statusChanged = (before.completed_at === null) !== (after.completed_at === null);
        if (options.correction) {
          await audit(client, {
            actorId,
            entityType: "attempt_review",
            entityId: entryId,
            action: "review.update",
            before: version.previous,
            after: version.next,
          });
        }
      }
    }
    const view = await sheetView(client, entryId, actorId);
    return { view, changed, statusChanged, claimedRoom: claimed ? context.roomId : null };
  });

  // Autosave must not wait on Valkey round trips.
  if (saved.changed)
    await afterCommit(`review ${entryId} broadcast`, () => broadcastReviewChanged(entryId));
  if (saved.statusChanged)
    await afterCommit(`review ${entryId} status broadcast`, () =>
      // entryContext only finds real teams, so the marker is known.
      broadcastQueueEventWithMarker(false, EVENTS.QUEUE_REVIEW_CHANGED, { entryId }),
    );
  if (saved.claimedRoom !== null) await announceScorer(saved.claimedRoom);
  return saved.view;
}

/**
 * H44: after a change of the form, whose locks the caller holds. A sheet that was complete stays so
 * unless the new form asks for something it does not have.
 */
export async function recalculateResults(client: Queryable, challengeIds: number[]): Promise<void> {
  const { rows: entries } = await client.query<{
    id: number;
    scoring: ScoringMode;
    criteria: unknown;
  }>(
    `SELECT qe.id, ${RESOLVED_SCORING_SQL} AS scoring, ${RESOLVED_PANEL_SQL} AS criteria
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id
       JOIN attempt_review ar ON ar.attempt_id = qe.id
      WHERE qe.challenge_id IN (
        SELECT sibling.challenge_id FROM queue_group_challenges own
          JOIN queue_group_challenges sibling ON sibling.queue_group_id = own.queue_group_id
         WHERE own.challenge_id = ANY($1::int[]))
      ORDER BY qe.id`,
    [challengeIds],
  );
  if (entries.length === 0) return;
  const entryIds = entries.map((entry) => entry.id);
  await adoptEvaluations(client, entryIds);

  const sheetsByEntry = new Map<number, SheetRow[]>(entryIds.map((id) => [id, []]));
  for (const sheet of await sheetsOf(client, entryIds))
    sheetsByEntry.get(sheet.attempt_id)?.push(sheet);

  const now = new Date();
  const flipped: SheetRow[] = [];
  const results = entries.map((entry) => {
    const panel = panelOf(entry.criteria);
    const sheets = sheetsByEntry.get(entry.id) ?? [];
    for (const sheet of evaluationSheets(scoringOf(entry.scoring, sheets), sheets)) {
      const wasComplete = sheet.completed_at !== null;
      const complete =
        isComplete(panel, sheet) ||
        (wasComplete && missingAnswers(panel.questions, sheet.scores).length === 0);
      if (complete === wasComplete) continue;
      sheet.completed_at = complete ? now : null;
      flipped.push(sheet);
    }
    return entryResult(entry.id, panel, entry.scoring, sheets);
  });
  if (flipped.length > 0) {
    await client.query(
      `UPDATE judging_sheets s SET completed_at = changed.completed_at
         FROM unnest($1::int[], $2::timestamptz[]) AS changed(id, completed_at)
        WHERE s.id = changed.id`,
      [flipped.map((sheet) => sheet.id), flipped.map((sheet) => sheet.completed_at)],
    );
  }
  await writeResults(client, results);
}

/** Only the changes of the sheet the judge has open: another's would tell their scores. */
export async function listSheetVersions(entryId: number, judgeId: number) {
  const { sheet_id: sheetId, scoring } = await readSheet(entryId, judgeId);
  if (sheetId === null) return [];
  const { rows } = await pool.query(
    `SELECT v.*, u.name, u.surname
       FROM attempt_review_versions v
       JOIN users u ON u.id = v.author_id AND u.account_state = 'active'
      WHERE v.sheet_id = $1
         OR ($3 AND v.attempt_id = $2 AND v.sheet_id IS NULL)
      ORDER BY v.created_at ASC, v.id ASC`,
    [sheetId, entryId, scoring === "room_scorer"],
  );
  return rows;
}
