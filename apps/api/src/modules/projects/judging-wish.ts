import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { JudgingWishState } from "@hackos/shared/judging-wish";
import { thirdsOf } from "@hackos/shared/queue-draw";
import type { Queryable } from "../../db/pool.js";
import { ConflictError } from "../../runtime/errors.js";
import { readTeamHours, SHORT_QUEUE_MINUTES } from "../queue/wish-hours.js";

const MINUTE = 60_000;
/** They are estimates that move as more projects enter. */
const ROUND_TO = 5 * MINUTE;

/** Clearing a queue cancels its entries and so opens the wish again. */
const HAS_PLACE_SQL = `SELECT DISTINCT repo_id FROM queue_entries
   WHERE repo_id = ANY($1::int[]) AND status <> 'cancelled'`;

/** The caller holds the project's row, which a draw also locks. */
export async function assertJudgingWishOpen(
  db: Queryable,
  repoId: number,
  participant: boolean,
): Promise<void> {
  if ((await db.query(HAS_PLACE_SQL, [[repoId]])).rowCount)
    throw new ConflictError("The project already has its place in the queues", {
      code: ERROR_REASONS.JUDGING_WISH_CLOSED,
    });
  // H21: staff correct a project whatever the participants' windows say.
  if (!participant) return;
  const { rows } = await db.query<{ opens_at: Date }>(
    `SELECT wish_opens_at AS opens_at FROM queue_settings WHERE id = 1 AND wish_opens_at > now()`,
  );
  if (rows[0])
    throw new ConflictError("Teams cannot choose when to present yet", {
      code: ERROR_REASONS.JUDGING_WISH_NOT_OPEN,
      opensAt: rows[0].opens_at.toISOString(),
    });
}

export async function readJudgingWishes(db: Queryable, repoIds: number[]) {
  const { rows } = await db.query<{
    starts_at: Date | null;
    opens_at: Date | null;
    event: string;
  }>(
    `SELECT GREATEST(schedule_start_at, CASE WHEN schedule_start_at IS NOT NULL THEN now() END) AS starts_at,
            CASE WHEN wish_opens_at > now() THEN wish_opens_at END AS opens_at,
            current_edition() AS event
       FROM queue_settings WHERE id = 1`,
  );
  const { starts_at: startsAt, opens_at: opensAt, event } = rows[0]!;
  const { rows: placed } = await db.query<{ repo_id: number }>(HAS_PLACE_SQL, [repoIds]);
  const drawnIds = new Set(placed.map((row) => row.repo_id));
  const hoursOf = await readTeamHours(db, repoIds);
  return (
    repoId: number,
    project: { eventKey: string; editionOpen: boolean; ownMember: boolean },
  ): JudgingWishState => {
    const drawn = drawnIds.has(repoId);
    const waits = project.ownMember && !drawn && project.editionOpen ? opensAt : null;
    const hours = project.eventKey === event ? hoursOf.get(repoId) : undefined;
    return {
      canEdit: project.editionOpen && !drawn && !waits,
      drawn,
      opensAt: waits?.toISOString() ?? null,
      several: (hours?.queues ?? 0) > 1,
      ...clockOf(startsAt, drawn ? undefined : hours?.firstWithin),
    };
  };
}

function clockOf(
  startsAt: Date | null,
  minutes: number | undefined,
): Pick<JudgingWishState, "times" | "allBefore"> {
  if (!startsAt || minutes === undefined) return { times: null, allBefore: null };
  const at = (minute: number) =>
    new Date(
      Math.round((startsAt.getTime() + minute * MINUTE) / ROUND_TO) * ROUND_TO,
    ).toISOString();
  if (minutes < SHORT_QUEUE_MINUTES) return { times: null, allBefore: at(minutes) };
  const { early, middle, late } = thirdsOf(minutes);
  const span = ({ from, to }: { from: number; to: number }) => ({ from: at(from), until: at(to) });
  return {
    times: { early: span(early), middle: span(middle), late: span(late) },
    allBefore: null,
  };
}
