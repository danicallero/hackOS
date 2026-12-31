import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import {
  CAMPAIGN_STARTERS,
  type Campaign,
  type CampaignEmail,
  type CampaignStarter,
  type CampaignStarterState,
} from "@hackos/shared/campaigns";
import { formatInZone } from "@hackos/shared/event-time";
import { LANGS, type Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { pool, type Queryable } from "../../db/pool.js";
import type { AuthorizationContext } from "../../lib/capabilities.js";
import { readEventSettings } from "../../lib/event-info.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { translateEmail } from "../../lib/i18n.js";
import { putObject } from "../../lib/storage.js";
import { insertAsset } from "./assets.js";
import { auditCreated, findDelivery, insertDelivery } from "./deliveries.js";
import { audienceToCopy, saveAudience } from "./delivery-audiences.js";
import { emailChanges, saveEmail } from "./delivery-emails.js";
import { insertItems } from "./delivery-items.js";
import { withNewObjects } from "./file-copies.js";
import { findCampaign, insertCampaign } from "./service.js";

const PLACED = { type: "place" } as const;
/** Who has a place through a form can give it back; the others only get the greeting (H15). */
const EMAILS = [
  { key: "place", include: [PLACED], exclude: [] },
  { key: "access", include: [{ type: "access" }], exclude: [PLACED] },
] as const;

interface Drawing {
  file: string;
  width: number;
  height: number;
}
/** The scene says the year, so each year needs its own. The other one is for a year without it. */
const SCENE = { year: 2027, width: 1600, height: 900 } as const;
const ANY_YEAR: Drawing = { file: "new-year.png", width: 1120, height: 640 };

const drawingIn = (language: Language): Drawing =>
  newYear() === SCENE.year
    ? { ...SCENE, file: `new-year-${SCENE.year}-${language}.png` }
    : ANY_YEAR;

/** On the days before, the year that is about to begin. */
const newYear = (now = new Date()) => now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0);

/** Names are for whoever manages the campaign, so they are in their language. */
async function textsOf(db: Queryable) {
  const { name, event_starts_at: startsAt, timezone } = await readEventSettings(db, "viewed");
  return (language: Language) => {
    const translate = (key: string, vars: Record<string, string> = {}) =>
      translateEmail(`mail.newYear.${key}`, language, {
        eventName: name ?? "hackOS",
        year: String(newYear()),
        url: `${config.WEB_URL}/my-applications`,
        ...vars,
      });
    const month = formatInZone(startsAt, timezone, language, { month: "long" });
    const when = month ? translate("inMonth", { month }) : translate("soon");
    return (key: string, vars: Record<string, string> = {}) => translate(key, { when, ...vars });
  };
}

async function languageOf(db: Queryable, userId: number): Promise<Language> {
  const { rows } = await db.query<{ language: string | null }>(
    "SELECT language FROM users WHERE id = $1",
    [userId],
  );
  return LANGS.find((language) => language === rows[0]?.language) ?? "en";
}

async function insertDrawing(
  client: PoolClient,
  { file: fileName, width, height }: Drawing,
  { actorId, campaignId, storageKey }: { actorId: number; campaignId: number; storageKey: string },
): Promise<number> {
  const bytes = await readFile(join(process.cwd(), "assets", "campaigns", fileName));
  await putObject(storageKey, bytes, "image/png");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = { kind: "image", mimeType: "image/png", durationMs: null } as const;
  const facts = {
    ...{ fileName, width, height, sizeBytes: bytes.length, sha256, mayCarryLocation: false },
    ...file,
  };
  const origin = "uploaded";
  return insertAsset(client, { campaignId, origin, facts, storageKey, createdBy: actorId });
}

async function findStarted(
  db: Queryable,
  actorId: number,
): Promise<{ id: number; starter: CampaignStarter }[]> {
  const { rows } = await db.query<{ id: number; starter: CampaignStarter }>(
    `SELECT c.id, c.starter FROM campaigns c LEFT JOIN users author ON author.id = c.created_by
      WHERE c.event_key = current_edition() AND c.starter IS NOT NULL
        AND COALESCE(author.is_test_account, false) = $1`,
    [await isSyntheticOperator(db, actorId)],
  );
  return rows;
}

export async function listStarters(actorId: number): Promise<{ items: CampaignStarterState[] }> {
  const started = await findStarted(pool, actorId);
  return {
    items: CAMPAIGN_STARTERS.map((starter) => ({
      starter,
      campaignId: started.find((campaign) => campaign.starter === starter)?.id ?? null,
    })),
  };
}

/** #1420: the edition's own copy of a ready-made template. Asking again gives the same one. */
export async function addStarter(
  auth: AuthorizationContext,
  actorId: number,
  starter: CampaignStarter,
): Promise<Campaign> {
  return withNewObjects(async (client, objects) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('campaign-starter'), hashtext($1))", [
      starter,
    ]);
    const made = (await findStarted(client, actorId)).find((one) => one.starter === starter);
    if (made) return findCampaign(client, actorId, made.id);

    const textsIn = await textsOf(client);
    const own = textsIn(await languageOf(client, actorId));
    const campaign = await insertCampaign(client, actorId, {
      ...{ name: own("name"), objective: own("objective"), isTemplate: true, starter },
    });
    const { id: campaignId } = campaign;
    const drawn = new Map<string, number>();
    for (const drawing of LANGS.map(drawingIn)) {
      if (drawn.has(drawing.file)) continue;
      const storageKey = objects.keyIn(campaignId);
      const place = { actorId, campaignId, storageKey };
      drawn.set(drawing.file, await insertDrawing(client, drawing, place));
    }
    for (const { key, ...groups } of [...EMAILS].reverse()) {
      const audience: CampaignAudience = {
        ...{ version: 1, purpose: "event" },
        ...{ include: [...groups.include], exclude: [...groups.exclude] },
      };
      const email: CampaignEmail = Object.fromEntries(
        LANGS.map((to) => {
          const text = textsIn(to);
          const image = `![${text("alt")}](asset:${drawn.get(drawingIn(to).file)})`;
          const body = text(`${key}.body`, { image, greeting: text("greeting") });
          const line = { subject: text("subject"), preheader: text(`${key}.preheader`) };
          return [to, { ...line, format: "markdown" as const, body }];
        }),
      );
      const kind = "email";
      const name = own(`${key}.name`);
      const deliveryId = await insertDelivery(client, actorId, { campaignId, kind, name });
      const items = [...drawn.values()].map((assetId) => ({ assetId }));
      await insertItems(client, { id: deliveryId, campaignId, kind }, items);
      const empty = await findDelivery(client, { id: campaignId, deliveryId }, null);
      await saveEmail(client, deliveryId, emailChanges(empty, email));
      const chosen = await audienceToCopy(client, auth, campaignId, audience);
      if (chosen) await saveAudience(client, auth, empty, chosen);
      await auditCreated(client, actorId, { id: campaignId, deliveryId });
    }
    return campaign;
  });
}
