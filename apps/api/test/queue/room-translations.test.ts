import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
} from "./fixtures.js";

/** H29, H50 */

const getApp = useTestApp();
let app: App;
let admin: number;

beforeEach(async () => {
  app = await getApp();
  admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.QUEUE_OPERATE]);
});

const send = (method: "GET" | "POST" | "PATCH", url: string, payload?: object, user = admin) =>
  app.inject({ method, url, headers: asUser(user), payload });

const NAME = { en: "Room B", es: "Sala B", gl: "Aula B" };
const PLACE = { en: "Floor 2", es: "Planta 2", gl: "Andar 2" };

describe("judging rooms per language", () => {
  it("creates and edits a room in every language", async () => {
    const created = await send("POST", "/api/queue/rooms", { nameI18n: NAME, locationI18n: PLACE });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      name: "Room B",
      name_i18n: NAME,
      location: "Floor 2",
      location_i18n: PLACE,
    });
    const url = `/api/queue/rooms/${created.json().id}`;
    const unchanged = await send("PATCH", url, {});
    expect(unchanged.json()).toMatchObject({ name_i18n: NAME, location_i18n: PLACE });
    const renamed = await send("PATCH", url, { name: "Room C" });
    expect(renamed.json()).toMatchObject({
      name: "Room C",
      name_i18n: null,
      location_i18n: PLACE,
    });
  });

  it("refuses a room without a name in any language", async () => {
    const blank = { en: "", es: " ", gl: "" };
    expect((await send("POST", "/api/queue/rooms", { nameI18n: blank })).statusCode).toBe(400);
    expect((await send("POST", "/api/queue/rooms", { locationI18n: PLACE })).statusCode).toBe(400);
    const roomId = await createRoom();
    const res = await send("PATCH", `/api/queue/rooms/${roomId}`, { nameI18n: blank });
    expect(res.statusCode).toBe(400);
  });

  it("calls each member to the room in their own language (H38)", async () => {
    const roomId = await createRoom();
    await send("PATCH", `/api/queue/rooms/${roomId}`, { nameI18n: NAME, locationI18n: PLACE });
    const challengeId = await createChallenge();
    await pool.query(`UPDATE challenges SET title_i18n = $2 WHERE id = $1`, [
      challengeId,
      { es: "Mejor uso de Rust", gl: "Mellor uso de Rust" },
    ]);
    await assignChallengeToRoom(roomId, challengeId);
    const [spanish, galician] = [await createUser(), await createUser()];
    await pool.query(
      `UPDATE users SET language = CASE id WHEN $1 THEN 'es' ELSE 'gl' END WHERE id IN ($1, $2)`,
      [spanish, galician],
    );
    const { repoId } = await createRepoWithTeam([spanish, galician]);
    const entryId = await enqueueRepo(challengeId, repoId, 1);
    const called = await send("POST", `/api/queue/rooms/${roomId}/call-next`, {});
    expect(called.statusCode).toBe(200);
    const enter = await send("POST", `/api/queue/entries/${entryId}/notify-enter`, {});
    expect(enter.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT user_id, payload FROM notification_outbox
        WHERE channel = 'in_app' AND user_id = ANY($1::int[]) ORDER BY user_id, id`,
      [[spanish, galician]],
    );
    expect(
      rows.map((row) => [row.user_id, row.payload.roomName, row.payload.roomLocation]),
    ).toEqual([
      [spanish, "Sala B", "Planta 2"],
      [spanish, "Sala B", "Planta 2"],
      [galician, "Aula B", "Andar 2"],
      [galician, "Aula B", "Andar 2"],
    ]);
    expect(rows.map((row) => [row.payload.subject, row.payload.body])).toEqual([
      [
        "Id a la puerta de Sala B",
        "Planta 2. Es para Mejor uso de Rust. Esperad fuera hasta que os avisemos.",
      ],
      ["Entrad ahora en Sala B", "Es el turno de vuestro equipo para Mejor uso de Rust."],
      [
        "Ide á porta de Aula B",
        "Andar 2. É para Mellor uso de Rust. Agardade fóra ata que vos avisemos.",
      ],
      ["Entrade agora en Aula B", "É a quenda do voso equipo para Mellor uso de Rust."],
    ]);
  });

  it("lists rooms in the translation review and saves an approval with audit", async () => {
    const { id } = (
      await send("POST", "/api/queue/rooms", { nameI18n: { ...NAME, gl: "" } })
    ).json();
    const listed = await send("GET", "/api/translations/content");
    expect(listed.json().items).toEqual([
      expect.objectContaining({ type: "room", id: String(id) }),
    ]);
    const res = await send("POST", "/api/translations/approve", {
      type: "room",
      id: String(id),
      changes: [
        {
          field: "name",
          source: "es",
          sourceText: "Sala B",
          target: "gl",
          previousText: "",
          targetText: "Aula B",
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT r.name_i18n, a.action FROM rooms r
         JOIN audit_log a ON a.entity_type = 'room' AND a.entity_id = r.id::text
        WHERE r.id = $1 ORDER BY a.id DESC LIMIT 1`,
      [id],
    );
    expect(rows[0]).toEqual({ name_i18n: NAME, action: "update_translations" });
  });
});
