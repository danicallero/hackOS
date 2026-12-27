import "./env.js";
import { randomUUID } from "node:crypto";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool, withTransaction } from "../../src/db/pool.js";
import { processDiscordSponsors } from "../../src/modules/campaigns/discord-sponsors/roles.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  makeCurrentEdition,
  useTestApp,
} from "../helpers.js";
import { useFakeDiscord } from "./discord-fixtures.js";
import { FAKE_GUILD, PERMISSIONS } from "./fake-discord.js";

const getApp = useTestApp();
const fake = useFakeDiscord();

const CHANNEL = "300000000000000001";
const ROLE = "400000000000000001";
const OTHER_ROLE = "400000000000000002";
const ALICE = { id: "500000000000000001", username: "alice" };
const BOB = { id: "500000000000000002", username: "bob" };

const press = { type: 3, guild_id: FAKE_GUILD.id, locale: "es-ES" };
const pressedBy = (user: typeof ALICE, changes = {}) => ({
  ...{ ...press, data: { custom_id: "hackos:sponsor" }, member: { user } },
  ...changes,
});

async function receive(body: object, signed: { at?: number; as?: object } = {}) {
  const timestamp = String(Math.floor(signed.at ?? Date.now() / 1000));
  return (await getApp()).inject({
    ...{ method: "POST", url: "/api/discord/interactions", payload: JSON.stringify(body) },
    headers: {
      "content-type": "application/json",
      "x-signature-timestamp": timestamp,
      "x-signature-ed25519": fake.sign(timestamp, JSON.stringify(signed.as ?? body)),
    },
  });
}

async function linkOf(user = ALICE): Promise<string> {
  const { data } = (await receive(pressedBy(user))).json();
  const url = new URL(data.components[0].components[0].url);
  return new URLSearchParams(url.hash.slice(1)).get("token") as string;
}

async function ask(userId: number, token: string, path = "", key: string = randomUUID()) {
  return (await getApp()).inject({
    ...{ method: "POST", url: `/api/discord/sponsor-role${path}`, payload: { token } },
    headers: { ...asUser(userId), "idempotency-key": key },
  });
}

const settle = async () => {
  await pool.query("UPDATE discord_sponsors SET next_try_at = now()");
  await processDiscordSponsors();
};

async function represent(userId: number): Promise<number> {
  const { rows } = await pool.query(
    `WITH e AS (INSERT INTO enterprises (name) VALUES ('Company ' || $1::int) RETURNING id)
     INSERT INTO sponsors (enterprise_id, user_id) SELECT id, $1::int FROM e RETURNING enterprise_id`,
    [userId],
  );
  return rows[0].enterprise_id;
}

async function createSponsor(): Promise<number> {
  const id = await createUser();
  await represent(id);
  return id;
}

const turnOn = (roleId: string | null = ROLE) =>
  pool.query(
    `UPDATE discord_settings SET sponsor_channel_id = $1, sponsor_role_id = $2, sponsor_message_id = $3`,
    roleId ? [CHANNEL, roleId, "600000000000000001"] : [null, null, null],
  );

const audited = async () =>
  (
    await pool.query("SELECT action FROM audit_log WHERE action LIKE 'discord_role_%' ORDER BY id")
  ).rows.map(({ action }) => action);
const told = async () =>
  (
    await pool.query(
      "SELECT DISTINCT user_id FROM notification_outbox WHERE payload->>'template' = 'sponsors.discordRoleAsked' ORDER BY user_id",
    )
  ).rows.map(({ user_id }) => user_id);

beforeEach(async () => {
  fake.addChannel({ id: CHANNEL, name: "welcome" });
  fake.addRole(ROLE, "Sponsor", { position: 5 });
  fake.addRole(OTHER_ROLE, "Company", { position: 4 });
  fake.botPermissions |= PERMISSIONS.manageRoles;
  await turnOn();
});

describe("the button in Discord (H43, #1420)", () => {
  it("answers Discord's own check", async () => {
    expect((await receive({ type: 1 })).json()).toEqual({ type: 1 });
  });

  it("gives a private link to who pressed it, in their language, and stores nothing", async () => {
    const { type, data } = (await receive(pressedBy(ALICE))).json();
    expect([type, data.flags]).toEqual([4, 64]);
    expect(data.content).toContain("Este enlace es solo para ti");
    const [button] = data.components[0].components;
    expect(button.url.startsWith(`${config.WEB_URL}/discord-role#token=`)).toBe(true);
    expect((await pool.query("SELECT 1 FROM discord_sponsors")).rowCount).toBe(0);
  });

  it("refuses what Discord did not sign, or signed long ago", async () => {
    const body = pressedBy(ALICE);
    expect((await receive(body, { as: pressedBy(BOB) })).statusCode).toBe(401);
    expect((await receive(body, { at: Date.now() / 1000 - 600 })).statusCode).toBe(401);
    const unsigned = await (await getApp()).inject({
      ...{ method: "POST", url: "/api/discord/interactions", payload: body },
    });
    expect(unsigned.statusCode).toBe(401);
  });

  it.each([
    ["another server", { guild_id: "100000000000000099" }],
    ["another button", { data: { custom_id: "other" } }],
  ])("gives no link for %s", async (_case, changes) => {
    const { data } = (await receive(pressedBy(ALICE, changes))).json();
    expect(data.components).toEqual([]);
    expect(data.content).toContain("no está dando roles");
  });

  it("gives no link while it is off", async () => {
    await turnOn(null);
    expect((await receive(pressedBy(ALICE))).json().data.components).toEqual([]);
  });
});

describe("asking for the role (H43, #1420)", () => {
  it("gives it at once to who represents a company", async () => {
    const userId = await createSponsor();
    const token = await linkOf();
    expect((await ask(userId, token, "/account")).json()).toEqual({ name: "alice" });
    expect((await ask(userId, token)).json()).toEqual({ status: "given" });
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
    expect(await audited()).toEqual(["discord_role_requested", "discord_role_given"]);
    expect(await told()).toEqual([]);
  });

  it("tells who manages sponsors once, and gives it when they add the company", async () => {
    const id = await createUser();
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]);
    const token = await linkOf();
    expect((await ask(id, token)).json()).toEqual({ status: "waiting" });
    expect((await ask(id, token)).json()).toEqual({ status: "waiting" });
    expect(await told()).toEqual([manager]);
    expect(await audited()).toEqual(["discord_role_requested"]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    await represent(id);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
  });

  it("takes it away from who leaves the company, and only once", async () => {
    const userId = await createSponsor();
    await ask(userId, await linkOf());
    await pool.query("DELETE FROM sponsors WHERE user_id = $1", [userId]);
    await settle();
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect(await audited()).toEqual([
      ...["discord_role_requested", "discord_role_given", "discord_role_taken"],
    ]);
  });

  it("tries again by itself when Discord does not answer", async () => {
    const userId = await createSponsor();
    const token = await linkOf();
    fake.failNext("PUT /guilds", { status: 503 });
    expect((await ask(userId, token)).json()).toEqual({ status: "pending" });
    await processDiscordSponsors();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
  });

  it("gives it again to who asks after somebody took it away in Discord", async () => {
    const userId = await createSponsor();
    await ask(userId, await linkOf());
    fake.members.clear();
    expect((await ask(userId, await linkOf())).json()).toEqual({ status: "given" });
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
  });

  it("does not let two accounts use the same Discord account", async () => {
    const token = await linkOf();
    const [first, second] = [await createSponsor(), await createSponsor()];
    const answers = await Promise.all([ask(first, token), ask(second, token)]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const refused = answers.find(({ statusCode }) => statusCode === 409);
    expect(refused?.json().error.details.code).toBe("discord_account_taken");
  });

  it("moves the role when the person asks from another Discord account", async () => {
    const userId = await createSponsor();
    await ask(userId, await linkOf(ALICE));
    await ask(userId, await linkOf(BOB));
    await settle();
    expect([fake.rolesOf(ALICE.id), fake.rolesOf(BOB.id)]).toEqual([[], [ROLE]]);
    const { rows } = await pool.query("SELECT discord_user_id FROM discord_sponsors");
    expect(rows).toEqual([{ discord_user_id: BOB.id }]);
  });

  it("refuses a link that is not ours or is old, and one of a closed door", async () => {
    const userId = await createSponsor();
    const token = await linkOf();
    const { signDiscordAccount } = await import(
      "../../src/modules/campaigns/discord-sponsors/link.js"
    );
    const old = signDiscordAccount(
      { guildId: FAKE_GUILD.id, id: ALICE.id, name: "alice" },
      Date.now() - 3 * 60 * 60 * 1000,
    );
    for (const bad of ["nothing", `${token}x`, `x${token}`, old]) {
      const res = await ask(userId, bad);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.details.code).toBe("discord_link_invalid");
    }
    await turnOn(null);
    expect((await ask(userId, token)).json().error.details.code).toBe("discord_sponsors_closed");
  });

  it("replays the same request without asking Discord again", async () => {
    const userId = await createSponsor();
    const token = await linkOf();
    const key = randomUUID();
    const first = await ask(userId, token, "", key);
    const calls = fake.received.length;
    expect((await ask(userId, token, "", key)).json()).toEqual(first.json());
    expect(fake.received).toHaveLength(calls);
  });

  it("changes the role of everybody when the edition chooses another", async () => {
    await ask(await createSponsor(), await linkOf());
    await turnOn(OTHER_ROLE);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([OTHER_ROLE]);
  });

  it("keeps the role of who already has it when it is turned off", async () => {
    await ask(await createSponsor(), await linkOf());
    await turnOn(null);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
  });

  it("does not touch the roles of a finished edition", async () => {
    const userId = await createSponsor();
    await ask(userId, await linkOf());
    await pool.query("DELETE FROM sponsors WHERE user_id = $1", [userId]);
    await makeCurrentEdition("next");
    await processDiscordSponsors();
    expect(fake.rolesOf(ALICE.id)).toEqual([ROLE]);
  });

  it("takes the role away from a deleted account and then forgets it (H54)", async () => {
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const [given, waiting] = [await createSponsor(), await createUser()];
    await ask(given, await linkOf(ALICE));
    await ask(waiting, await linkOf(BOB));
    for (const id of [given, waiting]) {
      await withTransaction((client) => scrubRelationships(client, { id } as never));
    }
    const { rows } = await pool.query("SELECT user_id, discord_user_id FROM discord_sponsors");
    expect(rows).toEqual([{ user_id: null, discord_user_id: ALICE.id }]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect((await pool.query("SELECT 1 FROM discord_sponsors")).rowCount).toBe(0);
  });
});

describe("turning it on in the settings (H43, #1420)", () => {
  let organizer: number;
  const sponsors = { channelId: CHANNEL, roleId: ROLE };
  const save = async (chosen: object | null, serverId: string | null = FAKE_GUILD.id) =>
    (await getApp()).inject({
      ...{ method: "PUT", url: "/api/campaigns/discord", headers: asUser(organizer) },
      payload: { serverId, sponsors: chosen },
    });
  const buttons = () => fake.messages.map(({ channelId }) => channelId);

  beforeEach(async () => {
    organizer = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    await turnOn(null);
  });

  it("leaves the button, tells Discord where to call and audits it (H53)", async () => {
    const res = await save(sponsors);
    expect(res.json()).toMatchObject({ serverId: FAKE_GUILD.id, sponsors });
    expect(buttons()).toEqual([CHANNEL]);
    expect(fake.messages[0]?.components).toMatchObject([
      { components: [{ custom_id: "hackos:sponsor" }] },
    ]);
    expect(fake.interactionsUrl).toBe(`${config.BETTER_AUTH_URL}/api/discord/interactions`);
    await save(sponsors);
    expect(buttons()).toEqual([CHANNEL]);
    const { rows } = await pool.query(
      "SELECT after FROM audit_log WHERE entity_type = 'discord_settings'",
    );
    expect(rows).toEqual([
      {
        after: {
          discordServer: FAKE_GUILD.name,
          ...{ discordSponsorChannel: "#welcome", discordSponsorRole: "Sponsor" },
        },
      },
    ]);
  });

  it("moves the button with its channel, and takes it away when it is turned off", async () => {
    const other = fake.addChannel({ id: "300000000000000002", name: "sponsors" });
    await save(sponsors);
    await save({ ...sponsors, roleId: OTHER_ROLE });
    expect(buttons()).toEqual([CHANNEL]);
    await save({ channelId: other.id, roleId: ROLE });
    expect(buttons()).toEqual([other.id]);
    await save(null);
    expect(buttons()).toEqual([]);
  });

  it("offers and accepts only roles that give no power and are under the bot's", async () => {
    fake.addRole("400000000000000003", "Team", { position: 3, permissions: String(1n << 1n) });
    fake.addRole("400000000000000004", "Organizer", { position: 99 });
    fake.addRole("400000000000000005", "Another bot", { position: 2, managed: true });
    const { sponsorOptions } = (await save(null)).json();
    expect(sponsorOptions).toEqual({
      channels: [{ id: CHANNEL, name: "#welcome" }],
      roles: [
        { id: ROLE, name: "Sponsor" },
        { id: OTHER_ROLE, name: "Company" },
      ],
      inviteUrl: null,
    });
    for (const roleId of ["400000000000000003", "400000000000000004", FAKE_GUILD.id]) {
      const res = await save({ ...sponsors, roleId });
      expect(res.json().error.details.code).toBe("discord_sponsors_refused");
    }
    expect(buttons()).toEqual([]);
  });

  it("puts the oldest role above when the position is the same, as Discord does", async () => {
    fake.addRole("100000000000000002", "Before the bot", { position: 50 });
    fake.addRole("400000000000000006", "After the bot", { position: 50 });
    const { roles } = (await save(null)).json().sponsorOptions;
    expect(roles.map(({ name }: { name: string }) => name)).toEqual([
      ...["After the bot", "Sponsor", "Company"],
    ]);
  });

  it("asks for the permission that is missing, and refuses to turn on without it", async () => {
    fake.botPermissions &= ~PERMISSIONS.manageRoles;
    const { inviteUrl } = (await save(null)).json().sponsorOptions;
    const permissions = BigInt(new URL(inviteUrl).searchParams.get("permissions") ?? 0);
    expect(permissions & PERMISSIONS.manageRoles).toBe(PERMISSIONS.manageRoles);
    expect((await save(sponsors)).json().error.details.code).toBe("discord_sponsors_refused");
  });

  it("saves nothing when Discord cannot call this hackOS", async () => {
    fake.failNext("PATCH /applications/@me", { status: 400, body: { message: "Invalid" } });
    const res = await save(sponsors);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details.code).toBe("discord_cannot_reach");
    expect(buttons()).toEqual([]);
    expect((await pool.query("SELECT sponsor_role_id AS r FROM discord_settings")).rows).toEqual([
      { r: null },
    ]);
  });

  it("leaves one button when two people turn it on at once", async () => {
    const answers = await Promise.all([save(sponsors), save(sponsors)]);
    expect(answers.some(({ statusCode }) => statusCode === 200)).toBe(true);
    expect(buttons()).toEqual([CHANNEL]);
  });
});
