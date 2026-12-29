import { pool } from "../../src/db/pool.js";
import { createUser } from "../helpers.js";
import { createChallenge, createRepoWithTeam } from "../queue/fixtures.js";
import type { Headers, renderWorld } from "./render-fixtures.js";

export const publishWinners = (isPublic: boolean) =>
  pool.query("UPDATE challenges SET winners_published_at = $1", [isPublic ? new Date(0) : null]);

/** The two of the team show their name, without their surname. */
export async function nameTeam(memberIds: number[]) {
  for (const [index, name] of ["Ana", "Brais"].entries()) {
    await pool.query(
      `WITH named AS (UPDATE users SET name = $2, surname = 'Pérez' WHERE id = $1 RETURNING id)
       INSERT INTO user_public_profiles (user_id, directory_visible, show_surname, consented_at)
       SELECT id, true, false, now() FROM named`,
      [memberIds[index], name],
    );
  }
  return memberIds;
}

const RESULT = { project: "Árbol Vivo", prize: "Mejor app", position: "1" };

export function winnerWorld({ createPiece, producerWithPiece }: ReturnType<typeof renderWorld>) {
  const winnersPiece = (headers: Headers, campaignId: number, fields: Record<string, string>) =>
    createPiece(headers, campaignId, {
      name: "Ganador",
      template: "winners",
      content: { es: { fields: { ...RESULT, ...fields }, images: {} } },
    });

  /** A project that won and nobody has announced yet, with a piece about it. */
  async function winner(fields: Record<string, string> = {}) {
    const context = await producerWithPiece();
    const challenge = await createChallenge({ title: "Mejor app: accesibilidad" });
    const { repoId, memberIds } = await createRepoWithTeam([
      await createUser(),
      await createUser(),
    ]);
    await pool.query("UPDATE repos SET name = 'Arbol vivo' WHERE id = $1", [repoId]);
    await pool.query("UPDATE challenges SET visibility = 'visible' WHERE id = $1", [challenge]);
    await pool.query(
      `UPDATE editions SET project_gallery_opens_at = now() - interval '1 hour',
              project_gallery_audience = 'public' WHERE is_current`,
    );
    await pool.query(
      "INSERT INTO challenge_winners (challenge_id, rank, repo_id, set_by) VALUES ($1, 1, $2, $3)",
      [challenge, repoId, context.producer],
    );
    const piece = await winnersPiece(context.headers, context.id, fields);
    return { ...context, memberIds, winners: piece };
  }

  return { winner, winnersPiece };
}
