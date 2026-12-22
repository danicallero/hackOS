import type { Queryable } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";

/**
 * H22, H25: a removal-pending participant is exit-only, so the name stays but dietary and
 * profile data are withheld.
 */
export interface PersonCard {
  userId: number;
  name: string | null;
  surname: string | null;
  intolerances: { id: number; label: unknown }[];
  foodIntoleranceNotes: string | null;
  notes: string | null;
  pendingExit?: boolean;
}

export async function loadPersonCard(
  db: Queryable,
  userId: number,
  options: { allowPendingExit?: boolean; includePendingExitMarker?: boolean } = {},
): Promise<PersonCard> {
  const { rows } = await db.query(
    `SELECT id, name, surname, food_intolerances, food_intolerance_notes, notes, account_state
       FROM users
      WHERE id = $1
        AND anonymized_at IS NULL
        AND (
          account_state = 'active'
          OR ($2::boolean AND account_state = 'removal_pending' AND removal_requires_exit = true)
        )`,
    [userId, options.allowPendingExit === true],
  );
  const u = rows[0];
  if (!u) throw new NotFoundError("User not found");

  const exitOnly = u.account_state === "removal_pending";
  const ids: number[] = exitOnly ? [] : (u.food_intolerances ?? []);
  let intolerances: { id: number; label: unknown }[] = [];
  if (ids.length > 0) {
    const r = await db.query(`SELECT id, label FROM food_intolerances WHERE id = ANY($1)`, [ids]);
    intolerances = r.rows.map((x: { id: number; label: unknown }) => ({
      id: x.id,
      label: x.label,
    }));
  }

  return {
    userId: u.id,
    name: u.name,
    surname: u.surname,
    intolerances,
    foodIntoleranceNotes: exitOnly ? null : u.food_intolerance_notes,
    notes: exitOnly ? null : u.notes,
    ...(options.includePendingExitMarker ? { pendingExit: exitOnly } : {}),
  };
}
