import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import type { PoolClient } from "pg";
import { withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { mergeMirroredText } from "../../lib/i18n-text.js";
import type { LocalizedContent, LocalizedContentSource } from "../../lib/localized-content.js";
import { NotFoundError } from "../../runtime/errors.js";

interface RoomTextPatch {
  name?: string;
  nameI18n?: I18nText;
  location?: string | null;
  locationI18n?: I18nText | null;
}

const EMPTY_ROOM: LocalizedRoom = { name: "" };

/** H29, H50: name, name_i18n, location, location_i18n, in column order. */
export function roomTextValues(patch: RoomTextPatch, current: LocalizedRoom = EMPTY_ROOM) {
  const name = mergeMirroredText(
    { text: current.name, translations: current.name_i18n ?? null },
    patch.name,
    patch.nameI18n,
  );
  const location = mergeMirroredText(
    { text: current.location ?? null, translations: current.location_i18n ?? null },
    patch.location,
    patch.locationI18n,
  );
  return [name.text, name.translations, location.text, location.translations];
}

export const roomTextsOf = (row: LocalizedRoom) => ({
  name: row.name,
  name_i18n: row.name_i18n ?? null,
  location: row.location ?? null,
  location_i18n: row.location_i18n ?? null,
});

const contentOf = (row: LocalizedRoom): LocalizedContent => ({
  ...(row.name_i18n ? { name: row.name_i18n } : {}),
  ...(row.location_i18n ? { location: row.location_i18n } : {}),
});

async function saveRoomTexts(
  client: PoolClient,
  actorId: number,
  id: string,
  change: (content: LocalizedContent) => LocalizedContent,
) {
  const { rows } = await client.query(
    `SELECT id, name, name_i18n, location, location_i18n FROM rooms
      WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
    [id],
  );
  const before = rows[0];
  if (!before) throw new NotFoundError("Room not found", { roomId: id });
  const next = change(contentOf(before));
  const { rows: saved } = await client.query(
    `UPDATE rooms SET name = $2, name_i18n = $3, location = $4, location_i18n = $5
      WHERE id = $1 RETURNING name, name_i18n, location, location_i18n`,
    [
      id,
      ...roomTextValues(
        {
          nameI18n: next.name as I18nText | undefined,
          locationI18n: next.location as I18nText | undefined,
        },
        before,
      ),
    ],
  );
  await audit(client, {
    actorId,
    entityType: "room",
    entityId: before.id,
    action: "update_translations",
    before: roomTextsOf(before),
    after: roomTextsOf(saved[0]),
  });
}

/** H50 */
export const roomTexts: LocalizedContentSource = {
  type: "room",
  async list(db) {
    const { rows } = await db.query(
      `SELECT id, name, name_i18n, location, location_i18n FROM rooms
        WHERE event_key = current_edition()
          AND (name_i18n IS NOT NULL OR location_i18n IS NOT NULL)
        ORDER BY id`,
    );
    return rows.map((row) => ({ id: String(row.id), label: row.name, content: contentOf(row) }));
  },
  edit: (actorId, id, change) =>
    withTransaction((client) => saveRoomTexts(client, actorId, id, change)),
};
