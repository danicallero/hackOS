import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { answerAsked } from "../../src/modules/campaigns/discord-roles/answers.js";
import { signState } from "../../src/modules/campaigns/discord-roles/oauth.js";
import { writeRolePairs } from "../../src/modules/campaigns/discord-roles/settings.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createRepoWithTeam,
  createRoom,
  enqueueRepo,
  judgingStartsIn,
} from "../queue/fixtures.js";
import { receiveFromDiscord, useFakeDiscord } from "./discord-fixtures.js";
import { FAKE_GUILD, FAKE_SECRET, PERMISSIONS } from "./fake-discord.js";

const getApp = useTestApp();
const fake = useFakeDiscord();
const ALICE = { id: "500000000000000001", username: "alice" };
const PRIVATE = 64;

const use = async (name: string, written?: string, changes: object = {}) =>
  (
    await receiveFromDiscord(getApp, fake, {
      ...{ type: 2, guild_id: FAKE_GUILD.id, locale: "es-ES", member: { user: ALICE } },
      ...{ application_id: "900000000000000001", token: "answer-token", channel_id: "3" },
      data: { name, ...(written !== undefined && { options: [{ value: written }] }) },
      ...changes,
    })
  ).json();

const fieldsOf = (answer: { data: { embeds: { fields: { name: string; value: string }[] }[] } }) =>
  Object.fromEntries(answer.data.embeds[0]?.fields.map(({ name, value }) => [name, value]) ?? []);

beforeEach(async () => {
  await Promise.all(["content", "public-content"].map((name) => invalidateSharedCache(name)));
});

describe("/schedule (H47)", () => {
  const add = (
    title: string,
    from: string,
    to: string,
    audiences: string[] = [],
    visibility = "shown",
  ) =>
    pool.query(
      `INSERT INTO schedule (title, location, type, starts_at, ends_at, visibility, audiences)
       VALUES ($1, 'Hall_A', 'other', now() + $2::interval, now() + $3::interval, $4, $5)`,
      [title, from, to, visibility, audiences],
    );

  it("tells the channel what is on and everything that starts next", async () => {
    await add("Opening", "-1 hour", "1 hour");
    await add("Workshop *one*", "2 days", "3 days");
    await add("Later", "4 days", "5 days");
    const answer = await use("schedule");
    expect([answer.type, answer.data.flags]).toEqual([4, undefined]);
    const { Ahora: now = "", Después: next = "" } = fieldsOf(answer);
    expect(now).toMatch(/^\*\*Opening\*\*\nHasta las \d\d:\d\d, Hall\\_A$/);
    expect(next).toMatch(/^\*\*Workshop \\\*one\\\*\*\*\nEl .+ a las \d\d:\d\d, Hall\\_A$/);
    expect(answer.data.components[0].components[0].url).toBe(`${config.WEB_URL}/timetable`);
  });

  it("never shows what is hidden or for some people only (H59)", async () => {
    await add("Draft", "-1 hour", "1 hour", [], "hidden");
    await add("Organizers", "-1 hour", "1 hour", ["role:1"]);
    const answer = await use("schedule");
    expect(fieldsOf(answer)).toEqual({});
    expect(answer.data.embeds[0].description).toBe("No queda nada en el horario.");
  });

  it("leaves out whole activities when there are too many for Discord", async () => {
    for (let i = 0; i < 12; i++) await add(`${i} ${"x".repeat(100)}`, "-1 hour", "1 hour");
    const { Ahora: now = "" } = fieldsOf(await use("schedule"));
    expect(now.length).toBeLessThanOrEqual(1024);
    expect(now.split("\n").at(-1)).toContain("Hall");
  });
});

describe("/challenge (H45)", () => {
  let shown: number;
  beforeEach(async () => {
    const { rows } = await pool.query(
      `WITH e AS (INSERT INTO enterprises (name) VALUES ('Acme') RETURNING id)
       INSERT INTO challenges (enterprise_id, title, description, prizes, visibility)
       SELECT id, v.* FROM e, (VALUES
         ('Mejor canción', repeat('a', 3000), '[{"name":"Teclado","link":"https://example.com/k"},{"name":"100 €"}]'::jsonb, 'visible'),
         ('Secret', 'Nobody knows', '[]'::jsonb, 'hidden')) v
       RETURNING id`,
    );
    shown = rows[0].id;
  });

  it("offers the published ones while the person writes, without minding the accents", async () => {
    const choices = async (written: string, changes: object = {}) =>
      (await use("challenge", written, { type: 4, ...changes })).data.choices;
    const offered = [{ name: "Mejor canción (Acme)", value: String(shown) }];
    expect(await choices("")).toEqual(offered);
    expect(await choices("CANCION")).toEqual(offered);
    expect(await choices("acme")).toEqual(offered);
    expect(await choices("secret")).toEqual([]);
    expect(await choices("", { guild_id: "100000000000000099" })).toEqual([]);
  });

  it.each([
    "chosen",
    "mejor cancion",
    "canción",
  ])("shows it to the channel: %s", async (written) => {
    const answer = await use("challenge", written === "chosen" ? String(shown) : written);
    expect(answer.data.flags).toBeUndefined();
    const [{ title, description }] = answer.data.embeds;
    expect([title, description.length]).toEqual(["Mejor canción", 1000]);
    expect(fieldsOf(answer)).toEqual({
      ...{ Empresa: "Acme", Premios: "[Teclado](https://example.com/k)\n100 €" },
    });
    const { url } = answer.data.components[0].components[0];
    expect(url).toBe(`${config.WEB_URL}/challenge/${shown}`);
  });

  it.each([
    "Secret",
    "nothing",
    " ",
  ])("only tells who asked that there is no %s", async (written) => {
    const { data } = await use("challenge", written);
    expect(data.flags).toBe(PRIVATE);
    expect(data.content).toContain("No encontramos ese reto");
  });
});

describe("/queue (H38)", () => {
  const link = async (userId: number) => {
    fake.signedIn.set("code", ALICE);
    return (await getApp()).inject({
      ...{ method: "POST", url: "/api/me/discord" },
      payload: { code: "code", state: signState(userId) },
      headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
    });
  };

  beforeEach(async () => {
    const role = "400000000000000001";
    fake.addRole(role, "Sponsor", { position: 5 });
    fake.addPerson(ALICE.id, ALICE.username);
    fake.botPermissions |= PERMISSIONS.manageRoles;
    fake.redirects = [`${config.WEB_URL}/discord-role`];
    config.DISCORD_CLIENT_SECRET = FAKE_SECRET;
    const { rows } = await pool.query(
      "INSERT INTO roles (name, position) VALUES ('Team', 1) RETURNING id",
    );
    await writeRolePairs(pool, FAKE_GUILD.id, [
      { id: role, hackosRoleId: rows[0].id, name: "Sponsor", color: null },
    ]);
    await judgingStartsIn(-60);
    return () => {
      config.DISCORD_CLIENT_SECRET = undefined;
    };
  });

  async function wait() {
    const challenge = await createChallenge({ title: "Best app" });
    const room = await createRoom({ name: "Room 1" });
    await assignChallengeToRoom(room, challenge);
    const first = await createRepoWithTeam();
    const mine = await createRepoWithTeam();
    await enqueueRepo(challenge, first.repoId, 1);
    const entry = await enqueueRepo(challenge, mine.repoId, 2);
    return { entry, room, userId: mine.memberIds[0] as number };
  }

  it("tells only who asked their place, wait and room", async () => {
    const { userId } = await wait();
    await link(userId);
    const answer = await use("queue");
    expect([answer.type, answer.data.flags]).toEqual([4, PRIVATE]);
    const { "Best app": turn = "" } = fieldsOf(answer);
    expect(turn).toContain("**En espera**\nPosición 2\n");
    expect(turn).toContain("Presentáis en Room 1");
    expect(turn).not.toMatch(/[{}]/);
  });

  it("says where to go once the team is called (H31)", async () => {
    const { entry, room, userId } = await wait();
    await pool.query(
      `UPDATE queue_entries SET status = 'called', position = NULL, called_at = now(),
              assigned_room_id = $2 WHERE id = $1`,
      [entry, room],
    );
    await link(userId);
    const { "Best app": turn = "" } = fieldsOf(await use("queue"));
    expect(turn).toMatch(/^\*\*Id a la puerta\*\*\nRoom 1/);
    expect(turn).toContain("Esperad fuera");
  });

  it("does not tell the place before the judging starts", async () => {
    const { userId } = await wait();
    await judgingStartsIn(60);
    await link(userId);
    const { "Best app": turn = "" } = fieldsOf(await use("queue"));
    expect(turn).toContain("Veréis vuestro turno el");
    expect(turn).not.toContain("Posición");
  });

  it("finishes its answer when they link their account, and tells the channel nothing", async () => {
    const { userId } = await wait();
    const { data } = await use("queue");
    expect(data.flags).toBe(PRIVATE);
    expect(data.content).toContain("para ver tu turno");
    expect(data.components[0].components[0].url).toBe(`${config.WEB_URL}/discord-role`);
    expect((await link(userId)).json().asked).toBe("queue");
    await answerAsked(ALICE.id);
    expect(fake.answers).toHaveLength(1);
    expect(fake.answers[0]).toMatchObject({ isPrivate: true });
  });

  it("says that there is no queue, and tells nothing about an account being deleted (H54)", async () => {
    const userId = await createUser();
    await link(userId);
    expect((await use("queue")).data.embeds[0].description).toBe("No estás en ninguna cola.");
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [userId]);
    expect((await use("queue")).data.embeds).toBeUndefined();
  });
});

describe("any command", () => {
  it.each([
    "schedule",
    "challenge",
    "queue",
    "other",
  ])("does nothing in another server: %s", async (name) => {
    const { data } = await use(name, "x", { guild_id: "100000000000000099" });
    expect([data.flags, data.content]).toEqual([PRIVATE, "Este comando no funciona aquí."]);
  });
});
