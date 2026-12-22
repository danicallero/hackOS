import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H45/H47, H8 */

const getApp = useTestApp();

describe("event config (H45/H47)", () => {
  it("serves public defaults with no auth even after truncation", async () => {
    const a = await getApp();
    const res = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      hackingStartsAt: null,
      hackingEndsAt: null,
      timezone: "Europe/Madrid",
      showStartCountdown: false,
      judgingStartsAt: null,
      judgingEndsAt: null,
      shirtSizes: ["XS", "S", "M", "L", "XL", "XXL"],
    });
  });

  it("requires an authenticated session, then an event-settings capability, to edit", async () => {
    const a = await getApp();
    expect(
      (await a.inject({ method: "PUT", url: "/api/event", payload: { name: "hackOS" } }))
        .statusCode,
    ).toBe(401);
    const pleb = await createUser();
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(pleb),
      payload: { name: "hackOS" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("H8: a capability from one field group cannot write another group's fields", async () => {
    const a = await getApp();
    const venueOnly = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(venueOnly),
      payload: { name: "Should be rejected" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.details.missing).toEqual([
      { field: "name", capability: CAPABILITIES.EVENT_MANAGE },
    ]);

    const ok = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(venueOnly),
      payload: { venueName: "Facultade de Informática, UDC" },
    });
    expect(ok.statusCode).toBe(200);
  });

  it("H8: GET is readable by anyone holding at least one event-settings capability", async () => {
    const a = await getApp();
    const presenceOnly = await createUserWithCapabilities([CAPABILITIES.PRESENCE_MANAGE]);
    const res = await a.inject({ method: "GET", url: "/api/event", headers: asUser(presenceOnly) });
    expect(res.statusCode).toBe(200);
  });

  it("accepts the administrator wildcard for event configuration", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(admin),
      payload: { name: "Wildcard event" },
    });
    expect(res.statusCode).toBe(200);
  });

  it("upserts the hacking window and reveals it publicly", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const start = "2026-07-04T09:00:00.000Z";
    const end = "2026-07-05T09:00:00.000Z";
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { name: "hackOS 2026", hackingStartsAt: start, hackingEndsAt: end },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().name).toBe("hackOS 2026");

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(new Date(pub.json().hackingStartsAt).toISOString()).toBe(start);
    expect(new Date(pub.json().hackingEndsAt).toISOString()).toBe(end);
  });

  it("rejects an end before the start", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        hackingStartsAt: "2026-07-05T09:00:00.000Z",
        hackingEndsAt: "2026-07-04T09:00:00.000Z",
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("round-trips showStartCountdown, defaulting to false", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { showStartCountdown: true },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().showStartCountdown).toBe(true);

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(pub.json().showStartCountdown).toBe(true);
  });

  it("upserts the venue and Wallet pass back fields", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([
      CAPABILITIES.VENUE_MANAGE,
      CAPABILITIES.WALLET_MANAGE,
    ]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        venueName: "Facultade de Informática, UDC",
        venueLatitude: 43.3332,
        venueLongitude: -8.4115,
        passBackFields: [
          { label: "Schedule", value: "https://example.com/schedule" },
          { label: "Code of Conduct", value: "https://example.com/conduct" },
        ],
      },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({
      venueName: "Facultade de Informática, UDC",
      venueLatitude: 43.3332,
      venueLongitude: -8.4115,
      passBackFields: [
        { label: "Schedule", value: "https://example.com/schedule" },
        { label: "Code of Conduct", value: "https://example.com/conduct" },
      ],
    });

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(pub.json().venueName).toBe("Facultade de Informática, UDC");
  });

  it("saves up to four custom Wallet pass front fields (H28)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const fields = [
      { label: "Table", value: "B12" },
      { label: "Track", value: "AI" },
    ];
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passFrontFields: fields },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().passFrontFields).toEqual(fields);
    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(pub.json().passFrontFields).toEqual(fields);

    const other = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passBackFields: [] },
    });
    expect(other.json().passFrontFields).toEqual(fields);

    const tooMany = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        passFrontFields: Array.from({ length: 5 }, (_, i) => ({ label: `L${i}`, value: "v" })),
      },
    });
    expect(tooMany.statusCode).toBe(400);
  });

  it("requires wallet:manage to change pass front fields (H8, H28)", async () => {
    const a = await getApp();
    const venue = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(venue),
      payload: { passFrontFields: [{ label: "Table", value: "B12" }] },
    });
    expect(res.statusCode).toBe(403);
  });

  it("round-trips the venue Wi-Fi without leaking it to the public feed (H42)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        wifiSsid: "hackos-guest",
        wifiPassword: "s3cr3t",
      },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ wifiSsid: "hackos-guest", wifiPassword: "s3cr3t" });

    const admin = await a.inject({ method: "GET", url: "/api/event", headers: asUser(manager) });
    expect(admin.json().wifiPassword).toBe("s3cr3t");
    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(JSON.stringify(pub.json())).not.toContain("s3cr3t");

    const tv = await a.inject({ method: "GET", url: "/api/tv/config" });
    expect(tv.json()).toEqual({
      wifi: { ssid: "hackos-guest", password: "s3cr3t" },
      language: null,
    });
  });

  it("audits a Wi-Fi password change without recording the password (H53)", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const manager = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { wifiSsid: "hackos-guest", wifiPassword: "s3cr3t" },
    });

    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE entity_type = 'event_config' ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0].after.wifiSsid).toBe("hackos-guest");
    expect(rows[0].after.wifiPassword).toBe("[private]");
  });

  it("upserts Wallet pass field-label overrides", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passFieldLabels: { participant: "Hacker", email: "Contact" } },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().passFieldLabels).toEqual({ participant: "Hacker", email: "Contact" });

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(pub.json().passFieldLabels).toEqual({ participant: "Hacker", email: "Contact" });
  });

  it("round-trips the event start (doors open) independently of the hacking window", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const doorsOpen = "2026-07-04T08:00:00.000Z";
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { eventStartsAt: doorsOpen, hackingStartsAt: "2026-07-04T10:00:00.000Z" },
    });
    expect(put.statusCode).toBe(200);
    expect(new Date(put.json().eventStartsAt).toISOString()).toBe(doorsOpen);

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(new Date(pub.json().eventStartsAt).toISOString()).toBe(doorsOpen);
  });

  it("round-trips the event end (pass expiry) independently of the hacking end", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const eventEnd = "2026-07-06T18:00:00.000Z";
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        eventStartsAt: "2026-07-04T08:00:00.000Z",
        eventEndsAt: eventEnd,
        hackingEndsAt: "2026-07-05T09:00:00.000Z",
      },
    });
    expect(put.statusCode).toBe(200);
    expect(new Date(put.json().eventEndsAt).toISOString()).toBe(eventEnd);
    expect(new Date(put.json().hackingEndsAt).toISOString()).toBe("2026-07-05T09:00:00.000Z");
  });

  it("rejects an event end before the event start", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: {
        eventStartsAt: "2026-07-05T09:00:00.000Z",
        eventEndsAt: "2026-07-04T09:00:00.000Z",
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("round-trips Wallet pass field-visibility toggles, defaulting to visible", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);

    const before = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(before.json().passFieldVisibility).toEqual({});

    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passFieldVisibility: { email: false, university: false } },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().passFieldVisibility).toEqual({ email: false, university: false });
  });

  it("rejects an unknown Wallet pass field-visibility key", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passFieldVisibility: { event: false } },
    });
    expect(res.statusCode).toBe(400);
  });

  it("exposes the organizer name the pass's 'Organized by' field is filled with", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const res = await a.inject({ method: "GET", url: "/api/event", headers: asUser(manager) });
    expect(res.statusCode).toBe(200);
    expect(typeof res.json().organizerName).toBe("string");
    expect(res.json().organizerName.length).toBeGreaterThan(0);
  });

  it("rejects an unknown Wallet pass field-label key", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { passFieldLabels: { notARealKey: "x" } },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects venue coordinates set on only one axis", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { venueLatitude: 43.3332 },
    });
    expect(res.statusCode).toBe(400);
  });

  it("round-trips the shirt-size catalog via INTOLERANCES_MANAGE (H12)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { shirtSizes: ["S", "M", "L", "3XL"] },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().shirtSizes).toEqual(["S", "M", "L", "3XL"]);

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(pub.json().shirtSizes).toEqual(["S", "M", "L", "3XL"]);
  });

  it("reorders shirt sizes without touching assigned values, but refuses to drop one in use (H12)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const holder = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET shirt_size = 'XL' WHERE id = $1`, [holder]);
    const put = (shirtSizes: string[]) =>
      a.inject({
        method: "PUT",
        url: "/api/event",
        headers: { ...asUser(manager), "idempotency-key": crypto.randomUUID() },
        payload: { shirtSizes },
      });

    const reordered = await put(["XXL", "XL", "L", "M", "S", "XS"]);
    expect(reordered.statusCode).toBe(200);
    expect(reordered.json().shirtSizes).toEqual(["XXL", "XL", "L", "M", "S", "XS"]);
    const { rows } = await pool.query(`SELECT shirt_size FROM users WHERE id = $1`, [holder]);
    expect(rows[0].shirt_size).toBe("XL");

    const dropped = await put(["XXL", "L", "M", "S", "XS"]);
    expect(dropped.statusCode).toBe(409);
    expect(dropped.json().error.details.shirtSizesInUse).toEqual([{ value: "XL", count: 1 }]);

    expect((await put(["XXL", "XL", "L"])).statusCode).toBe(200);
  });

  it("round-trips the sponsor/staff invite-claim requirements via INVITES_MANAGE (H10)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.INVITES_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { requireStaffShirtSize: true, requireStaffDietary: true },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({
      requireStaffShirtSize: true,
      requireStaffDietary: true,
    });
  });

  it("round-trips the presence policy via PRESENCE_MANAGE (H24)", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.PRESENCE_MANAGE]);
    const put = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: asUser(manager),
      payload: { presenceCertaintyWindowMinutes: 90 },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().presenceCertaintyWindowMinutes).toBe(90);
  });

  it("exposes the judging window (queue_settings) publicly, read-only", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const start = "2026-07-05T18:00:00.000Z";
    const end = "2026-07-05T22:00:00.000Z";
    const patch = await a.inject({
      method: "PATCH",
      url: "/api/queue/settings",
      headers: asUser(admin),
      payload: { scheduleStartAt: start, scheduleEndAt: end },
    });
    expect(patch.statusCode).toBe(200);

    const pub = await a.inject({ method: "GET", url: "/api/public/event" });
    expect(new Date(pub.json().judgingStartsAt).toISOString()).toBe(start);
    expect(new Date(pub.json().judgingEndsAt).toISOString()).toBe(end);
  });

  it("H53: a key change applies the same request's edits to the target edition, not the one it leaves", async () => {
    const a = await getApp();
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('e2026', 'Old name', 'active')",
    );
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('e2027', 'e2027', 'draft')",
    );
    await pool.query(
      `INSERT INTO event_config (id, event_key, name, hacking_starts_at, hacking_ends_at)
       VALUES (1, 'e2026', 'Old name', '2026-03-01T10:00:00Z', '2026-03-02T10:00:00Z')`,
    );
    const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);

    const res = await a.inject({
      method: "PUT",
      url: "/api/event",
      headers: { ...asUser(manager), "idempotency-key": crypto.randomUUID() },
      payload: {
        eventKey: "e2027",
        name: "New name",
        hackingStartsAt: "2027-03-01T10:00:00Z",
        hackingEndsAt: "2027-03-02T10:00:00Z",
        projectDraftsOpenAt: "2027-02-01T10:00:00Z",
      },
    });
    expect(res.statusCode).toBe(200);

    const live = await pool.query(
      "SELECT event_key, name, hacking_starts_at, project_drafts_open_at FROM event_config WHERE id = 1",
    );
    expect(live.rows[0]).toMatchObject({ event_key: "e2027", name: "New name" });
    expect(live.rows[0].hacking_starts_at.toISOString()).toBe("2027-03-01T10:00:00.000Z");
    expect(live.rows[0].project_drafts_open_at.toISOString()).toBe("2027-02-01T10:00:00.000Z");
    const editions = await pool.query(
      "SELECT event_key, name, settings_snapshot FROM editions WHERE event_key <> 'default' ORDER BY event_key",
    );
    expect(editions.rows.map((r) => [r.event_key, r.name])).toEqual([
      ["e2026", "Old name"],
      ["e2027", "New name"],
    ]);
    expect(editions.rows[0].settings_snapshot).toMatchObject({
      name: "Old name",
      hacking_starts_at: "2026-03-01T10:00:00+00:00",
    });
  });

  describe("multilingual tagline (H49)", () => {
    async function manage() {
      const a = await getApp();
      const manager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
      return async (payload: Record<string, unknown>) =>
        a.inject({ method: "PUT", url: "/api/event", headers: asUser(manager), payload });
    }

    it("stores each language and mirrors the first non-empty one", async () => {
      const put = await manage();
      const saved = await put({ taglineI18n: { en: " ", es: " Crea en equipo ", gl: "" } });
      expect(saved.statusCode).toBe(200);
      const expected = {
        tagline: "Crea en equipo",
        taglineI18n: { en: "", es: "Crea en equipo", gl: "" },
      };
      expect(saved.json()).toMatchObject(expected);
      const feed = await (await getApp()).inject({ method: "GET", url: "/api/public/event" });
      expect(feed.json()).toMatchObject(expected);
    });

    it("clears the tagline when every language is empty", async () => {
      const put = await manage();
      await put({ taglineI18n: { en: "Build", es: "Crea", gl: "Crea" } });
      const cleared = await put({ taglineI18n: { en: "", es: " ", gl: "" } });
      expect(cleared.json()).toMatchObject({ tagline: null, taglineI18n: null });
    });

    it("keeps translations when a plain tagline is unchanged and drops them when it differs", async () => {
      const put = await manage();
      const taglineI18n = { en: "Build", es: "Crea", gl: "Fai" };
      await put({ taglineI18n });
      expect((await put({ name: "Event", tagline: "Build" })).json()).toMatchObject({
        tagline: "Build",
        taglineI18n,
      });
      expect((await put({ tagline: "Ship" })).json()).toMatchObject({
        tagline: "Ship",
        taglineI18n: null,
      });
    });

    it("rejects a missing language and a caller without event:manage (H8)", async () => {
      const put = await manage();
      expect((await put({ taglineI18n: { en: "Build" } })).statusCode).toBe(400);
      const venueOnly = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
      const denied = await (await getApp()).inject({
        method: "PUT",
        url: "/api/event",
        headers: asUser(venueOnly),
        payload: { taglineI18n: { en: "Build", es: "Crea", gl: "Fai" } },
      });
      expect(denied.statusCode).toBe(403);
    });
  });
});
