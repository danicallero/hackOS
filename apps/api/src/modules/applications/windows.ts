import { isDateOrderBroken } from "@hackos/shared/event-dates";
import type { Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";

export interface ApplicationWindow {
  id: number;
  name: string;
  openAt: Date | null;
  closeAt: Date | null;
}

const SELECT_WINDOWS = `SELECT id, name, open_at AS "openAt", close_at AS "closeAt"
  FROM applications WHERE event_key = current_edition()`;

export async function readApplicationWindows(db: Queryable): Promise<ApplicationWindow[]> {
  return (await db.query<ApplicationWindow>(`${SELECT_WINDOWS} ORDER BY id`)).rows;
}

/** Moves a form's opening and closing in the caller's transaction (H11, H53). */
export async function saveApplicationWindow(
  client: Queryable,
  actorId: number | null,
  patch: { id: number; openAt?: Date | null; closeAt?: Date | null },
): Promise<void> {
  const { rows } = await client.query<ApplicationWindow>(
    `${SELECT_WINDOWS} AND id = $1 FOR UPDATE`,
    [patch.id],
  );
  const current = rows[0];
  if (!current) throw new NotFoundError("Application not found", { applicationId: patch.id });
  const openAt = patch.openAt === undefined ? current.openAt : patch.openAt;
  const closeAt = patch.closeAt === undefined ? current.closeAt : patch.closeAt;
  if (isDateOrderBroken(openAt?.getTime() ?? null, closeAt?.getTime() ?? null)) {
    throw new BadRequestError("An application form must close after it opens", {
      applicationId: patch.id,
    });
  }
  await client.query(`UPDATE applications SET open_at = $1, close_at = $2 WHERE id = $3`, [
    openAt,
    closeAt,
    patch.id,
  ]);
  await audit(client, {
    actorId,
    entityType: "application",
    entityId: patch.id,
    action: "updated",
    changedFields: ["open_at", "close_at"],
    before: { open_at: current.openAt, close_at: current.closeAt },
    after: { open_at: openAt, close_at: closeAt },
  });
}
