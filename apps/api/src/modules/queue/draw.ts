import { randomBytes } from "node:crypto";
import { setImmediate as nextTurnOfTheLoop } from "node:timers/promises";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { DrawInput, DrawResult, DrawSummary } from "@hackos/shared/queue-draw";
import type pg from "pg";
import { withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { ConflictError } from "../../runtime/errors.js";
import { DRAW_VERSION, seededDrawSteps } from "./draw-seed.js";
import {
  type DrawGroup,
  type DrawScope,
  type DrawState,
  loadDrawState,
  newPairsOf,
} from "./draw-state.js";
import {
  enqueueQueueRepos,
  type GenerationPair,
  pairKey,
  type QueueGenerationOutcome,
} from "./enqueue.js";
import { lockEvaluationEntriesForChallenges } from "./evaluation-lock.js";
import { assertQueueGroupScope, assertQueueRepoScopes } from "./fixture-scope.js";
import { writeQueueHistories } from "./history.js";
import { placeGroupsOnTop } from "./ordering.js";
import type { QueueEntryRow } from "./types.js";

export const DRAW_ENTITY = "queue_draw";
const ATTEMPTS = 3;

export interface DrawRequest {
  actorId: number;
  scope: DrawScope;
  /** Draws every place again, instead of this draw. Null when no draw is recorded. */
  redo?: { drawId: number | null };
}

export interface DrawOutcome {
  /** Null for a pair that already had its entry. */
  outcomes: Map<string, QueueGenerationOutcome | null>;
  pairs: GenerationPair[];
  challengeIds: number[];
  /** Entries that changed place in a redo. */
  moved: QueueEntryRow[];
  fixtureMarker: boolean;
  /** Null when there was nobody new to place. */
  drawId: number | null;
}

/** Leaves the thread free between steps: the API keeps answering while it draws. */
async function runDraw(input: DrawInput, seed: string): Promise<DrawResult> {
  const steps = seededDrawSteps(input, seed);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await nextTurnOfTheLoop();
  }
}

function assertCanRedo(state: DrawState, expectedDrawId: number | null): void {
  if (state.lastDrawId !== expectedDrawId)
    throw new ConflictError("Somebody has drawn the queues again meanwhile", {
      code: ERROR_REASONS.QUEUE_DRAW_REPLACED,
    });
  if (state.judgingStarted)
    throw new ConflictError("The places are fixed once the first team is called", {
      code: ERROR_REASONS.QUEUE_DRAW_STARTED,
    });
}

/**
 * H21: projects first and then queues, both by ascending id: a project edit locks its project and
 * then its entries.
 */
async function lockForDraw(client: pg.PoolClient, state: DrawState): Promise<void> {
  await client.query(
    `SELECT id FROM repos WHERE id = ANY($1::int[]) ORDER BY id FOR NO KEY UPDATE`,
    [state.input.teams.map((team) => team.id)],
  );
  await client.query(
    `SELECT id FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
    [state.targets.map((group) => group.id)],
  );
  await lockEvaluationEntriesForChallenges(
    client,
    state.targets.flatMap((group) => group.challengeIds),
  );
}

/** The drawn teams in their order, then the challenges added to a team that keeps its place. */
function pairsInOrder(group: DrawGroup, drawn: readonly number[]): GenerationPair[] {
  const place = new Map(drawn.map((repoId, index) => [repoId, index]));
  const placeOf = (pair: GenerationPair) => place.get(pair.repoId) ?? drawn.length;
  return newPairsOf(group).sort((a, b) => placeOf(a) - placeOf(b));
}

async function moveWaitingTeams(
  client: pg.PoolClient,
  actorId: number,
  state: DrawState,
  order: DrawResult["order"],
): Promise<QueueEntryRow[]> {
  const challengeIds = state.targets.flatMap((group) => group.challengeIds);
  const { rows: waiting } = await client.query<QueueEntryRow>(
    `UPDATE queue_entries SET precalled_at = NULL
      WHERE challenge_id = ANY($1::int[]) AND status = 'waiting'
      RETURNING *`,
    [challengeIds],
  );
  const groups = state.targets.map((group) => {
    const drawn = order.get(group.id) ?? [];
    const place = new Map(drawn.map((repoId, index) => [repoId, index]));
    const placeOf = (entry: QueueEntryRow) => place.get(entry.repo_id) ?? drawn.length;
    const entries = waiting
      .filter((entry) => group.challengeIds.includes(entry.challenge_id))
      .sort((a, b) => placeOf(a) - placeOf(b) || a.id - b.id);
    return [group.id, entries.map((entry) => entry.id)] as const;
  });
  await placeGroupsOnTop(client, new Map(groups));
  const kept = new Set(state.targets.flatMap((group) => group.waitingEntryIds));
  const { rows: moved } = await client.query<QueueEntryRow>(
    `SELECT * FROM queue_entries WHERE id = ANY($1::int[]) ORDER BY id`,
    [waiting.map((entry) => entry.id)],
  );
  await writeQueueHistories(
    client,
    moved
      .filter((entry) => kept.has(entry.id))
      .map((entry) => ({
        entryId: entry.id,
        actorId,
        previousStatus: "waiting",
        newStatus: "waiting",
        action: "queue_redraw",
        metadata: { position: entry.position },
        audit: false as const,
      })),
  );
  return moved;
}

async function auditDraw(
  client: pg.PoolClient,
  request: DrawRequest,
  state: DrawState,
  seed: string,
  result: DrawResult,
): Promise<number> {
  await audit(client, {
    actorId: request.actorId,
    entityType: DRAW_ENTITY,
    entityId: state.auditId,
    action: request.redo ? "redraw" : "draw",
    after: {
      version: DRAW_VERSION,
      seed,
      startsAt: state.startsAt.toISOString(),
      scheduled: state.scheduled ? 1 : 0,
      queueGroupId: request.scope.queueGroupId ?? null,
      summary: result.summary,
      input: storedInput(state.input),
      order: [...result.order].map(([id, teams]) => ({ id, teams })),
    },
    source: "admin",
  });
  const { rows } = await client.query<{ id: number }>(
    `SELECT max(id)::int AS id FROM audit_log WHERE entity_type = $1 AND entity_id = $2`,
    [DRAW_ENTITY, state.auditId],
  );
  return rows[0]!.id;
}

type Wish = DrawInput["teams"][number]["wish"];
/** Only ids and numbers: the audit log keeps no free text (H53). */
export type StoredDraw = {
  version: number;
  seed: string;
  startsAt: string;
  scheduled: number;
  queueGroupId: number | null;
  summary: DrawSummary;
  input: Omit<DrawInput, "teams"> & {
    wishes: Record<Wish, number[]>;
    /** Team and minutes. */
    firstWithin: [number, number | null][];
  };
  order: { id: number; teams: number[] }[];
};

function storedInput({ teams, ...input }: DrawInput): StoredDraw["input"] {
  const wishes: Record<Wish, number[]> = { no_preference: [], early: [], middle: [], late: [] };
  for (const team of teams) wishes[team.wish].push(team.id);
  return { ...input, wishes, firstWithin: teams.map((team) => [team.id, team.firstWithin]) };
}

/** With its seed, repeats the draw of an audit entry. */
export function inputOfStoredDraw({ input: { wishes, firstWithin, ...input } }: StoredDraw) {
  const minutes = new Map(firstWithin);
  const teams = (Object.entries(wishes) as [Wish, number[]][]).flatMap(([wish, ids]) =>
    ids.map((id) => ({ id, wish, firstWithin: minutes.get(id) ?? null })),
  );
  return { ...input, teams } satisfies DrawInput;
}

async function applyDraw(
  client: pg.PoolClient,
  request: DrawRequest,
  read: DrawState,
  seed: string,
  result: DrawResult,
): Promise<DrawOutcome | null> {
  await lockForDraw(client, read);
  const state = await loadDrawState(client, read.fixtureMarker, request.scope, {
    redo: Boolean(request.redo),
    now: read.now,
  });
  if (request.redo) assertCanRedo(state, request.redo.drawId);
  if (state.fingerprint !== read.fingerprint) return null;

  for (const group of state.targets) await assertQueueGroupScope(client, request.actorId, group.id);
  await assertQueueRepoScopes(client, request.actorId, [
    ...new Set(state.targets.flatMap((group) => group.pairs.map((pair) => pair.repoId))),
  ]);

  const outcomes = new Map<string, QueueGenerationOutcome | null>();
  const pairs = state.targets.flatMap((group) => group.pairs);
  for (const pair of pairs) outcomes.set(pairKey(pair), null);
  for (const group of state.targets) {
    const added = pairsInOrder(group, result.order.get(group.id) ?? []);
    for (const [key, outcome] of await enqueueQueueRepos(client, request.actorId, added))
      outcomes.set(key, outcome);
  }
  const moved = request.redo
    ? await moveWaitingTeams(client, request.actorId, state, result.order)
    : [];
  const placedSomebody = [...result.order.values()].some((teams) => teams.length > 0);
  return {
    outcomes,
    pairs,
    challengeIds: state.targets.flatMap((group) => group.challengeIds),
    moved,
    fixtureMarker: state.fixtureMarker,
    drawId: placedSomebody ? await auditDraw(client, request, state, seed, result) : null,
  };
}

/**
 * H29, H30: gives a place to every team that has none in the queues of `scope`. Reads, draws with
 * nothing locked, and writes only if the queues, projects, wishes and people are still the same.
 */
export async function drawQueues(request: DrawRequest): Promise<DrawOutcome> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const read = await withTransaction(
      async (client) => {
        const fixtureMarker =
          request.scope.queueGroupId === undefined
            ? await isSyntheticOperator(client, request.actorId)
            : await assertQueueGroupScope(client, request.actorId, request.scope.queueGroupId);
        return loadDrawState(client, fixtureMarker, request.scope, {
          redo: Boolean(request.redo),
        });
      },
      { snapshotRead: true },
    );
    if (request.redo) assertCanRedo(read, request.redo.drawId);
    const seed = randomBytes(16).toString("hex");
    const result = await runDraw(read.input, seed);
    const outcome = await withTransaction((client) =>
      applyDraw(client, request, read, seed, result),
    );
    if (outcome) return outcome;
  }
  throw new ConflictError("The queues kept changing during the draw", {
    code: ERROR_REASONS.QUEUE_DRAW_CHANGED,
  });
}
