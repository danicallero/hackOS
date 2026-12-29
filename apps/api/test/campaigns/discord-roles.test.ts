import "./env.js";
import { randomUUID } from "node:crypto";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { discordReturnOf } from "@hackos/shared/discord-link";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool, withTransaction } from "../../src/db/pool.js";
import { withClosedEditionWrites } from "../../src/lib/edition.js";
import { answerAsked } from "../../src/modules/campaigns/discord-roles/answers.js";
import {
  keepDiscordCommands,
  processDiscordRoles,
} from "../../src/modules/campaigns/discord-roles/given.js";
import { signState } from "../../src/modules/campaigns/discord-roles/oauth.js";
import { writeRolePairs } from "../../src/modules/campaigns/discord-roles/settings.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  makeCurrentEdition,
  useTestApp,
} from "../helpers.js";
import { receiveFromDiscord, useFakeDiscord } from "./discord-fixtures.js";
import { FAKE_GUILD, FAKE_SECRET, PERMISSIONS } from "./fake-discord.js";

const getApp = useTestApp();
const fake = useFakeDiscord();

const SPONSOR = "400000000000000001";
const ORGANIZER = "400000000000000002";
const OTHER = "400000000000000003";
const ALICE = { id: "500000000000000001", username: "alice" };
const BOB = { id: "500000000000000002", username: "bob" };
const PAGE = `${config.WEB_URL}/discord-role`;

const FOR_ANYBODY = ["schedule", "challenge"];
const ALL_COMMANDS = [...FOR_ANYBODY, "role", "queue"];

let team: number;
let sponsors: number;

async function call(
  userId: number,
  method: "GET" | "POST" | "DELETE",
  path = "",
  { payload, key = randomUUID() }: { payload?: object; key?: string } = {},
) {
  return (await getApp()).inject({
    ...{ method, url: `/api/me/discord${path}`, payload },
    headers: { ...asUser(userId), "idempotency-key": key },
  });
}

/** What Discord sends back when somebody signs in to that account. */
function signIn(userId: number, account = ALICE) {
  const code = randomUUID();
  fake.signedIn.set(code, account);
  return { code, state: signState(userId) };
}

const link = (userId: number, account = ALICE) =>
  call(userId, "POST", "", { payload: signIn(userId, account) });

const settle = async () => {
  await pool.query("UPDATE discord_held_roles SET next_try_at = now()");
  await processDiscordRoles();
};

async function represent(userId: number): Promise<void> {
  await pool.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [userId, sponsors]);
}

async function createSponsor(): Promise<number> {
  const id = await createUser();
  await represent(id);
  return id;
}

async function createOrganizer(): Promise<number> {
  const id = await createUser();
  await pool.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [id, team]);
  return id;
}

const NAMES: Record<string, string> = {
  ...{ [SPONSOR]: "Sponsor", [ORGANIZER]: "Organizer", [OTHER]: "Company" },
};

const choose = (sponsor: string | null, organizer: string | null = null, guild = FAKE_GUILD.id) =>
  writeRolePairs(
    pool,
    guild,
    [
      { id: sponsor, hackosRoleId: sponsors },
      { id: organizer, hackosRoleId: team },
    ].flatMap(({ id, hackosRoleId }) =>
      id ? [{ id, hackosRoleId, name: NAMES[id] ?? id, color: "#3498db" }] : [],
    ),
  );

const has = (id: string, status = "given") => ({ id, name: NAMES[id], color: "#3498db", status });

const audited = async () =>
  (
    await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'user' AND action LIKE 'discord_%' ORDER BY id",
    )
  ).rows.map(({ action }) => action);

const codeOf = (res: Awaited<ReturnType<typeof call>>) => res.json().error.details.code;

beforeEach(async () => {
  fake.addRole(SPONSOR, "Sponsor", { position: 5 });
  fake.addRole(ORGANIZER, "Organizer", { position: 4 });
  fake.addRole(OTHER, "Company", { position: 3 });
  for (const { id, username } of [ALICE, BOB]) fake.addPerson(id, username);
  fake.botPermissions |= PERMISSIONS.manageRoles;
  fake.redirects = [PAGE];
  config.DISCORD_CLIENT_SECRET = FAKE_SECRET;
  const { rows } = await pool.query(
    "INSERT INTO roles (name, position) VALUES ('Team', 1), ('Companies', 2) RETURNING id",
  );
  [team, sponsors] = rows.map(({ id }) => id);
  await choose(SPONSOR, ORGANIZER);
  return () => {
    config.DISCORD_CLIENT_SECRET = undefined;
  };
});

describe("the command in Discord (H43, #1420)", () => {
  const used = {
    ...{ type: 2, guild_id: FAKE_GUILD.id, locale: "es-ES", data: { name: "role" } },
    member: { user: ALICE },
  };

  const receive = (body: object, signed?: Parameters<typeof receiveFromDiscord>[3]) =>
    receiveFromDiscord(getApp, fake, body, signed);

  it("answers Discord's own check", async () => {
    expect((await receive({ type: 1 })).json()).toEqual({ type: 1 });
  });

  it("answers only to who used it, in their language, with the page and nothing personal", async () => {
    const { type, data } = (await receive(used)).json();
    expect([type, data.flags]).toEqual([4, 64]);
    expect(data.content).toContain("vincula tu cuenta de Discord");
    expect(data.components[0].components[0].url).toBe(PAGE);
  });

  it("refuses what Discord did not sign, or signed long ago", async () => {
    expect((await receive(used, { as: { ...used, locale: "gl" } })).statusCode).toBe(401);
    expect((await receive(used, { at: Date.now() / 1000 - 600 })).statusCode).toBe(401);
    const unsigned = await (await getApp()).inject({
      ...{ method: "POST", url: "/api/discord/interactions", payload: used },
    });
    expect(unsigned.statusCode).toBe(401);
  });

  const waiting = {
    ...{ ...used, application_id: "900000000000000001", token: "answer-token" },
    channel_id: "300000000000000001",
  };
  const ASKED = { token: "answer-token", color: 0x3498db };
  const mine = { ...ASKED, isPrivate: true, text: `¡Listo! Ya tienes el rol <@&${SPONSOR}>.` };
  const news = {
    ...{ ...ASKED, isPrivate: false },
    text: `🎉 <@${ALICE.id}> ya tiene el rol <@&${SPONSOR}>`,
  };

  it("changes its answer and tells the channel once they link their account", async () => {
    const userId = await createSponsor();
    expect((await receive(waiting)).json().data.components).toHaveLength(1);
    const { serverUrl } = (await link(userId)).json();
    expect(serverUrl).toBe(`https://discord.com/channels/${FAKE_GUILD.id}/${waiting.channel_id}`);
    await Promise.all([answerAsked(ALICE.id), answerAsked(ALICE.id)]);
    expect(fake.answers.filter(({ isPrivate }) => !isPrivate)).toEqual([news]);
    expect(fake.answers).toContainEqual(mine);
  });

  it("gives the role without leaving Discord when the account is linked", async () => {
    const userId = await createUser();
    await link(userId);
    await represent(userId);
    expect((await receive(waiting)).json()).toEqual({ type: 5, data: { flags: 64 } });
    await answerAsked(ALICE.id);
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    expect(fake.answers).toEqual([mine, news]);
  });

  it("tells the channel nothing when the role is not new or there is none", async () => {
    await link(await createSponsor());
    await receive(waiting);
    await answerAsked(ALICE.id);
    expect(fake.answers).toEqual([mine]);
    await link(await createUser(), BOB);
    await receive({ ...waiting, member: { user: BOB } });
    await answerAsked(BOB.id);
    expect(fake.answers).toHaveLength(2);
    expect(fake.answers[1]).toMatchObject({ isPrivate: true });
    expect(fake.answers[1]?.text).toContain("aún no te corresponde");
  });

  it("says that the role is on its way when Discord refuses it", async () => {
    const userId = await createUser();
    await link(userId);
    await represent(userId);
    await receive(waiting);
    fake.failNext("PUT /guilds", { status: 403, body: { message: "Missing Permissions" } });
    await answerAsked(ALICE.id);
    expect(fake.answers).toHaveLength(1);
    expect(fake.answers[0]?.text).toContain("Seguimos intentándolo");
  });

  it("gives no link for another server, another command or while it is off", async () => {
    const linksOf = async (body: object) => (await receive(body)).json().data.components;
    expect(await linksOf({ ...used, guild_id: "100000000000000099" })).toEqual([]);
    expect(await linksOf({ ...used, data: { name: "other" } })).toEqual([]);
    await choose(null);
    expect(await linksOf(used)).toEqual([]);
  });
});

describe("linking the Discord account (H43, #2155)", () => {
  it("sends the person to Discord asking only who they are", async () => {
    const { url } = (await call(await createSponsor(), "POST", "/connect")).json();
    const query = new URL(url).searchParams;
    expect(url.startsWith("https://discord.com/oauth2/authorize?")).toBe(true);
    expect([query.get("scope"), query.get("redirect_uri")]).toEqual(["identify", PAGE]);
  });

  it("gives at once every role that corresponds", async () => {
    const userId = await createOrganizer();
    await represent(userId);
    const before = (await call(userId, "GET")).json();
    expect(before).toEqual({
      ...{
        isAvailable: true,
        canLink: true,
        username: null,
        profileUrl: null,
        asked: null,
        roles: [],
      },
      serverUrl: `https://discord.com/channels/${FAKE_GUILD.id}`,
    });
    const { username, profileUrl, roles } = (await link(userId)).json();
    expect(username).toBe("alice");
    expect(profileUrl).toBe(`https://discord.com/users/${ALICE.id}`);
    expect(roles).toHaveLength(2);
    expect(roles).toEqual(expect.arrayContaining([has(SPONSOR), has(ORGANIZER)]));
    expect(fake.rolesOf(ALICE.id).sort()).toEqual([SPONSOR, ORGANIZER]);
    expect((await audited()).sort()).toEqual([
      ...["discord_linked", "discord_role_given", "discord_role_given"],
    ]);
    const { rows: given } = await pool.query(
      "SELECT after FROM audit_log WHERE action = 'discord_role_given' ORDER BY after->>'discordRole'",
    );
    expect(given.map(({ after }) => after.discordRole)).toEqual(["Organizer", "Sponsor"]);
  });

  it("gives nothing to who is neither, until they are", async () => {
    const userId = await createUser();
    expect((await link(userId)).json().roles).toEqual([]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    await represent(userId);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
  });

  it("refuses an answer that is not theirs, is old or Discord does not know", async () => {
    const [userId, other] = [await createSponsor(), await createSponsor()];
    const good = signIn(userId);
    const bad = [
      { ...good, state: signState(other) },
      { ...good, state: signState(userId, Date.now() - 16 * 60 * 1000) },
      { ...good, state: `${good.state}x` },
      { ...good, state: "nothing" },
      { ...good, code: "unknown" },
    ];
    for (const payload of bad) {
      const res = await call(userId, "POST", "", { payload });
      expect([res.statusCode, codeOf(res)]).toEqual([400, "discord_link_failed"]);
    }
    expect((await pool.query("SELECT 1 FROM discord_accounts")).rowCount).toBe(0);
  });

  it("says that the secret is wrong instead of blaming the person", async () => {
    const userId = await createSponsor();
    config.DISCORD_CLIENT_SECRET = "another";
    const res = await link(userId);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details.variable).toBe("DISCORD_CLIENT_SECRET");
  });

  it("asks to try later when Discord fails or answers something else", async () => {
    const userId = await createSponsor();
    for (const fault of [{ status: 502 }, { status: 200, body: {} }, "cut" as const]) {
      fake.failNext("POST /oauth2/token", fault);
      expect(codeOf(await link(userId))).toBe("social_provider_unavailable");
    }
  });

  it("goes to the last person who proves that it is theirs", async () => {
    const [first, second] = [await createSponsor(), await createUser()];
    await link(first);
    await link(second);
    expect((await call(first, "GET")).json().username).toBeNull();
    expect((await call(second, "GET")).json().username).toBe("alice");
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect(await audited()).toEqual([
      ...["discord_linked", "discord_role_given"],
      ...["discord_unlinked", "discord_linked", "discord_role_taken"],
    ]);
  });

  it("has one owner when two people link it at once", async () => {
    const people = [await createSponsor(), await createSponsor()];
    const answers = await Promise.all(people.map((userId) => link(userId)));
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    const { rows } = await pool.query("SELECT discord_user_id FROM discord_accounts");
    expect(rows).toEqual([{ discord_user_id: ALICE.id }]);
  });

  it("moves the roles when the person links another Discord account", async () => {
    const userId = await createSponsor();
    await link(userId, ALICE);
    await link(userId, BOB);
    expect([fake.rolesOf(ALICE.id), fake.rolesOf(BOB.id)]).toEqual([[], [SPONSOR]]);
  });

  it("takes the roles away when it is unlinked, also while no roles are given", async () => {
    const userId = await createSponsor();
    await link(userId);
    await choose(null);
    expect((await call(userId, "DELETE")).json()).toMatchObject({
      ...{ isAvailable: false, canLink: true, username: null, profileUrl: null, roles: [] },
    });
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect((await call(userId, "DELETE")).statusCode).toBe(200);
    expect(await audited()).toEqual([
      ...["discord_linked", "discord_role_given"],
      ...["discord_unlinked", "discord_role_taken"],
    ]);
  });

  it("also links while the edition gives no roles, and gives none (#935)", async () => {
    const userId = await createSponsor();
    await choose(null);
    expect((await call(userId, "GET")).json()).toMatchObject({ isAvailable: false, canLink: true });
    expect((await call(userId, "POST", "/connect")).statusCode).toBe(200);
    expect((await link(userId)).json()).toMatchObject({ username: "alice", roles: [] });
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
  });

  it("is closed for a review account, and without the secret", async () => {
    const [userId, reviewer] = [await createSponsor(), await createSponsor()];
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    expect((await call(reviewer, "GET")).json()).toMatchObject({
      ...{ isAvailable: false, canLink: false },
    });
    expect(codeOf(await link(reviewer))).toBe("discord_link_unavailable");
    config.DISCORD_CLIENT_SECRET = undefined;
    expect((await call(userId, "GET")).json().canLink).toBe(false);
    expect(codeOf(await call(userId, "POST", "/connect"))).toBe("discord_link_unavailable");
  });

  it("takes the place to go on to in the state, and only one it knows (#935)", async () => {
    const userId = await createUser();
    const start = (returnTo: string) => call(userId, "POST", "/connect", { payload: { returnTo } });
    const { url } = (await start("app")).json();
    expect(discordReturnOf(new URL(url).searchParams.get("state"))).toBe("app");
    expect((await start("https://example.com")).statusCode).toBe(400);
  });

  it("starts hidden on the public profile, also when it replaces one that was shown (#935)", async () => {
    const userId = await createUser();
    const isShown = async () =>
      (
        await pool.query("SELECT show_discord FROM user_public_profiles WHERE user_id = $1", [
          userId,
        ])
      ).rows[0].show_discord;
    await link(userId, ALICE);
    await pool.query("INSERT INTO user_public_profiles (user_id, show_discord) VALUES ($1, true)", [
      userId,
    ]);
    await link(userId, ALICE);
    expect(await isShown()).toBe(true);
    await link(userId, BOB);
    expect(await isShown()).toBe(false);
    await pool.query("UPDATE user_public_profiles SET show_discord = true");
    await call(userId, "DELETE");
    expect(await isShown()).toBe(false);
  });

  it("replays the same request without asking Discord again", async () => {
    const userId = await createSponsor();
    const sent = { payload: signIn(userId), key: randomUUID() };
    const first = await call(userId, "POST", "", sent);
    const calls = fake.received.length;
    expect((await call(userId, "POST", "", sent)).json()).toEqual(first.json());
    expect(fake.received).toHaveLength(calls);
  });
});

describe("keeping Discord as hackOS says (H43, #2155)", () => {
  const check = async (userId: number) => (await call(userId, "POST", "/check")).json().roles;

  it("takes the role away from who stops being a sponsor or an organizer, once", async () => {
    const userId = await createOrganizer();
    await represent(userId);
    await link(userId);
    await pool.query("DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2", [
      userId,
      sponsors,
    ]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([ORGANIZER]);
    await pool.query("DELETE FROM user_roles WHERE user_id = $1", [userId]);
    await settle();
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect((await audited()).slice(-2)).toEqual([...["discord_role_taken", "discord_role_taken"]]);
  });

  it("keeps a role that two roles of hackOS give until neither corresponds", async () => {
    const userId = await createOrganizer();
    await represent(userId);
    await choose(SPONSOR, SPONSOR);
    await link(userId);
    await pool.query("DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2", [
      userId,
      sponsors,
    ]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    await pool.query("DELETE FROM user_roles WHERE user_id = $1", [userId]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
  });

  it("tries again by itself when Discord does not answer", async () => {
    const userId = await createSponsor();
    fake.failNext("PUT /guilds", { status: 503 });
    expect((await link(userId)).json().roles).toEqual([has(SPONSOR, "pending")]);
    await processDiscordRoles();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
  });

  it("takes away a role whose answer was lost, if it stops corresponding meanwhile", async () => {
    const userId = await createSponsor();
    fake.failNext("PUT /guilds", "publish_then_cut");
    expect((await link(userId)).json().roles).toEqual([has(SPONSOR, "pending")]);
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    await call(userId, "DELETE");
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect(await audited()).toEqual(["discord_linked", "discord_unlinked"]);
  });

  it("does not remember a role that Discord refused to give", async () => {
    const userId = await createSponsor();
    fake.failNext("PUT /guilds", { status: 403, body: { message: "Missing Permissions" } });
    expect((await link(userId)).json().roles).toEqual([has(SPONSOR, "pending")]);
    const { rows } = await pool.query("SELECT is_held, attempts FROM discord_held_roles");
    expect(rows).toEqual([{ is_held: false, attempts: 1 }]);
  });

  it("says when they are not in the server, and gives it when they come", async () => {
    const userId = await createSponsor();
    fake.people = [];
    expect((await link(userId)).json().roles).toEqual([has(SPONSOR, "outside")]);
    fake.addPerson(ALICE.id, ALICE.username);
    expect(await check(userId)).toEqual([has(SPONSOR)]);
  });

  it("gives again what somebody took away by hand, without another trace", async () => {
    const userId = await createSponsor();
    await link(userId);
    fake.members.clear();
    expect(await check(userId)).toEqual([has(SPONSOR)]);
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    expect(await audited()).toEqual(["discord_linked", "discord_role_given"]);
  });

  it("changes the role of everybody when the edition chooses another", async () => {
    await link(await createSponsor());
    await choose(OTHER);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([OTHER]);
  });

  it("keeps the role of who already has it when it is turned off", async () => {
    const userId = await createSponsor();
    await link(userId);
    await choose(null);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    expect(await check(userId)).toEqual([has(SPONSOR)]);
  });

  it("forgets a role of a server that the bot has left, and gives the new one", async () => {
    await link(await createSponsor());
    const next = { id: "100000000000000002", name: "Next" };
    fake.guilds = [next];
    await pool.query("UPDATE discord_settings SET guild_id = $1", [next.id]);
    await choose(OTHER, null, next.id);
    await settle();
    const { rows } = await pool.query("SELECT guild_id, role_id FROM discord_held_roles");
    expect(rows).toEqual([{ guild_id: next.id, role_id: OTHER }]);
  });

  it("carries the account to the next edition and leaves the finished one as it was", async () => {
    const userId = await createSponsor();
    await link(userId);
    await makeCurrentEdition("next");
    await processDiscordRoles();
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
    expect((await call(userId, "GET")).json()).toMatchObject({ username: "alice", roles: [] });
  });

  it("asks Discord once when two processes come at the same time", async () => {
    const userId = await createUser();
    await link(userId);
    await represent(userId);
    await Promise.all([processDiscordRoles(), processDiscordRoles()]);
    expect(fake.received.filter(({ route }) => route.startsWith("PUT /guilds"))).toHaveLength(1);
    expect(fake.rolesOf(ALICE.id)).toEqual([SPONSOR]);
  });

  it("forgets a deleted account in a finished edition (H54)", async () => {
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const userId = await createSponsor();
    await link(userId);
    await pool.query("UPDATE editions SET status = 'closed', closed_at = now() WHERE is_current");
    await withTransaction((client) =>
      withClosedEditionWrites(client, () => scrubRelationships(client, { id: userId } as never)),
    );
    expect((await pool.query("SELECT 1 FROM discord_held_roles")).rowCount).toBe(0);
    await pool.query("UPDATE editions SET status = 'active', closed_at = NULL WHERE is_current");
  });

  it("takes the role away from a deleted account and then forgets it (H54)", async () => {
    const { scrubRelationships } = await import("../../src/modules/account-removal/scrub.js");
    const userId = await createSponsor();
    await link(userId);
    await withTransaction((client) => scrubRelationships(client, { id: userId } as never));
    expect((await pool.query("SELECT 1 FROM discord_accounts")).rowCount).toBe(0);
    await settle();
    expect(fake.rolesOf(ALICE.id)).toEqual([]);
    expect((await pool.query("SELECT 1 FROM discord_held_roles")).rowCount).toBe(0);
  });
});

describe("choosing the roles in the settings (H43, #2155)", () => {
  let organizer: number;
  const roles = () => ({
    pairs: [
      { hackosRoleId: team, discordRoleId: ORGANIZER },
      { hackosRoleId: sponsors, discordRoleId: SPONSOR },
    ],
  });
  const OFF = { pairs: [] };
  const only = (discordRoleId: string, hackosRoleId = team) => ({
    pairs: [{ hackosRoleId, discordRoleId }],
  });
  const save = async (chosen: object, serverId: string | null = FAKE_GUILD.id) =>
    (await getApp()).inject({
      ...{ method: "PUT", url: "/api/campaigns/discord", headers: asUser(organizer) },
      payload: { serverId, roles: chosen },
    });
  const read = async () =>
    (
      await (
        await getApp()
      ).inject({
        ...{ method: "GET", url: "/api/campaigns/discord", headers: asUser(organizer) },
      })
    ).json();

  beforeEach(async () => {
    organizer = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    await choose(null);
  });

  it("puts the command in the server, tells Discord where to call and audits it (H53)", async () => {
    expect((await save(roles())).json()).toMatchObject({ roles: roles() });
    expect(fake.commands).toEqual(ALL_COMMANDS);
    expect(fake.interactionsUrl).toBe(`${config.BETTER_AUTH_URL}/api/discord/interactions`);
    await save(roles());
    const { rows } = await pool.query(
      "SELECT after FROM audit_log WHERE entity_type = 'discord_settings'",
    );
    expect(rows).toEqual([
      {
        after: {
          discordServer: FAKE_GUILD.name,
          discordRolePairs: [
            { hackosRole: "Team", discordRole: "Organizer" },
            { hackosRole: "Companies", discordRole: "Sponsor" },
          ],
        },
      },
    ]);
    await save(OFF);
    expect(fake.commands).toEqual(FOR_ANYBODY);
    await save(OFF, null);
    expect(fake.commands).toEqual([]);
  });

  it("puts the command back when the bot was invited again, without another trace (H53)", async () => {
    await save(roles());
    const recover = [() => save(roles()), keepDiscordCommands];
    for (const again of recover) {
      Object.assign(fake, { commands: [], interactionsUrl: null });
      await again();
      expect(fake.commands).toEqual(ALL_COMMANDS);
      expect(fake.interactionsUrl).toBe(`${config.BETTER_AUTH_URL}/api/discord/interactions`);
    }
    const { rowCount } = await pool.query(
      "SELECT 1 FROM audit_log WHERE entity_type = 'discord_settings'",
    );
    expect(rowCount).toBe(1);
    await save(OFF);
    await keepDiscordCommands();
    expect(fake.commands).toEqual(FOR_ANYBODY);
  });

  it("takes the new name and color of a role that changed in Discord", async () => {
    await save(roles());
    Object.assign(fake.roles[0] ?? {}, { name: "Companies", color: 0x00ff7f });
    await keepDiscordCommands();
    const { rows } = await pool.query(
      "SELECT role_name, role_color FROM discord_role_pairs WHERE hackos_role_id = $1",
      [sponsors],
    );
    expect(rows).toEqual([{ role_name: "Companies", role_color: "#00ff7f" }]);
  });

  it("offers every role with what stops it, the highest first as Discord orders them", async () => {
    fake.addRole("400000000000000004", "Helper", { position: 2, permissions: String(1n << 1n) });
    fake.addRole("100000000000000002", "Before the bot", { position: 50 });
    fake.addRole("400000000000000006", "After the bot", { position: 50 });
    fake.addRole("400000000000000005", "Another bot", { position: 2, managed: true });
    const { roleOptions } = await read();
    expect(
      roleOptions.roles.map(({ name, problem }: { name: string; problem: string }) => [
        ...[name, problem],
      ]),
    ).toEqual([
      ["Before the bot", "above_bot"],
      ["After the bot", null],
      ["Sponsor", null],
      ["Organizer", null],
      ["Company", null],
      ["Helper", null],
      ["Admin", "administrator"],
    ]);
    expect(roleOptions.hackosRoles).toContainEqual({ id: team, name: "Team" });
    for (const discordRoleId of ["400000000000000004", "200000000000000009"]) {
      const pairs = [{ hackosRoleId: team, discordRoleId }];
      expect((await save({ ...roles(), pairs })).statusCode).toBe(200);
    }
  });

  it("offers the visible roles of hackOS, and a hidden one only while it is paired (H8)", async () => {
    const offered = async () =>
      (await read()).roleOptions.hackosRoles
        .map(({ name }: { name: string }) => name)
        .filter((name: string) => ["Companies", "Team"].includes(name));
    expect(await offered()).toEqual(["Companies", "Team"]);
    await save(only(ORGANIZER));
    await pool.query("UPDATE roles SET is_visible = false");
    expect(await offered()).toEqual(["Team"]);
    expect(codeOf(await save(only(SPONSOR, sponsors)))).toBe("discord_roles_refused");
    expect((await save(OFF)).statusCode).toBe(200);
    expect(await offered()).toEqual([]);
  });

  it("refuses what cannot work", async () => {
    fake.addRole("400000000000000004", "Helper", { position: 2, permissions: String(1n << 1n) });
    fake.addRole("400000000000000006", "Above", { position: 99 });
    const refused = [
      only(FAKE_GUILD.id),
      { pairs: [{ hackosRoleId: team, discordRoleId: "400000000000000006" }] },
      { pairs: [{ hackosRoleId: 999999, discordRoleId: ORGANIZER }] },
      { pairs: [...roles().pairs, { hackosRoleId: team, discordRoleId: OTHER }] },
    ];
    for (const change of refused) {
      expect(codeOf(await save({ ...roles(), ...change }))).toBe("discord_roles_refused");
    }
    expect(fake.commands).toEqual([]);
  });

  it("says what is missing and does not turn on without it", async () => {
    fake.botPermissions &= ~PERMISSIONS.manageRoles;
    fake.redirects = [];
    config.DISCORD_CLIENT_SECRET = undefined;
    const { inviteUrl, needsSecret, missingRedirect } = (await read()).roleOptions;
    const permissions = BigInt(new URL(inviteUrl).searchParams.get("permissions") ?? 0);
    expect(permissions & PERMISSIONS.manageRoles).toBe(PERMISSIONS.manageRoles);
    expect([needsSecret, missingRedirect]).toEqual([true, PAGE]);
    expect(codeOf(await save(roles()))).toBe("discord_roles_refused");
  });

  it("saves nothing when Discord cannot call this hackOS", async () => {
    fake.failNext("PATCH /applications/@me", { status: 400, body: { message: "Invalid" } });
    expect(codeOf(await save(roles()))).toBe("discord_cannot_reach");
    expect((await read()).roles).toEqual(OFF);
  });

  it("still takes the server for campaigns then, and says that the commands do not work", async () => {
    await save(OFF, null);
    fake.interactionsUrl = null;
    fake.failNext("PATCH /applications/@me", { status: 400, body: { message: "Invalid" } });
    const saved = await save(OFF);
    expect(saved.json()).toMatchObject({
      ...{ serverId: FAKE_GUILD.id, roleOptions: { answersCommands: false } },
    });
    expect((await read()).roleOptions.answersCommands).toBe(false);
    await keepDiscordCommands();
    expect(fake.commands).toEqual(FOR_ANYBODY);
    expect((await read()).roleOptions.answersCommands).toBe(true);
  });

  it("leaves the command as the settings that won when two people save at once", async () => {
    await Promise.all([save(roles()), save(only(OTHER))]);
    expect((await read()).roles.pairs).not.toEqual([]);
    expect(fake.commands).toEqual(ALL_COMMANDS);
  });
});
