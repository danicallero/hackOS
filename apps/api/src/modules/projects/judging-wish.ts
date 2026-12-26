import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { JudgingWishState } from "@hackos/shared/judging-wish";
import type { Queryable } from "../../db/pool.js";
import { ConflictError } from "../../runtime/errors.js";

/** Clearing a queue cancels its entries and so opens the wish again. */
const HAS_PLACE_SQL = `SELECT DISTINCT repo_id FROM queue_entries
   WHERE repo_id = ANY($1::int[]) AND status <> 'cancelled'`;

/** The caller holds the project's row, which a draw also locks. */
export async function assertJudgingWishOpen(db: Queryable, repoId: number): Promise<void> {
  if ((await db.query(HAS_PLACE_SQL, [[repoId]])).rowCount)
    throw new ConflictError("The project already has its place in the queues", {
      code: ERROR_REASONS.JUDGING_WISH_CLOSED,
    });
}

/** H20: the draw splits the judging hours in the same thirds (`draw-engine.ts`). */
export async function readJudgingWishes(db: Queryable, repoIds: number[]) {
  const { rows: hours } = await db.query<{ start: Date | null; end: Date | null; event: string }>(
    `SELECT schedule_start_at AS start, schedule_end_at AS "end", current_edition() AS event
       FROM queue_settings WHERE id = 1`,
  );
  const { rows: placed } = await db.query<{ repo_id: number }>(HAS_PLACE_SQL, [repoIds]);
  const drawnIds = new Set(placed.map((row) => row.repo_id));
  const { start, end, event } = hours[0]!;
  const times = start && end && start < end ? thirds(start.getTime(), end.getTime()) : null;
  return (repoId: number, eventKey: string, editionOpen: boolean): JudgingWishState => {
    const drawn = drawnIds.has(repoId);
    return {
      canEdit: editionOpen && !drawn,
      drawn,
      times: eventKey === event ? times : null,
    };
  };
}

function thirds(start: number, end: number): JudgingWishState["times"] {
  const at = (part: number) => new Date(start + ((end - start) * part) / 3).toISOString();
  const span = (part: number) => ({ from: at(part), until: at(part + 1) });
  return { early: span(0), middle: span(1), late: span(2) };
}
