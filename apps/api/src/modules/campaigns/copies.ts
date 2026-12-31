import type {
  Campaign,
  CampaignDeliveryDetail,
  CampaignEmail,
  CampaignPieceContent,
  CampaignPieceDetail,
} from "@hackos/shared/campaigns";
import { CAMPAIGN_NAME_MAX_LENGTH } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import type { AuthorizationContext } from "../../lib/capabilities.js";
import { NotFoundError } from "../../runtime/errors.js";
import { findAssets, type StoredAsset } from "./assets.js";
import { auditCreated, createIn, findDelivery, insertDelivery, itemsOf } from "./deliveries.js";
import { audienceToCopy, saveAudience } from "./delivery-audiences.js";
import { emailChanges, saveEmail } from "./delivery-emails.js";
import { insertItems } from "./delivery-items.js";
import { savePost } from "./delivery-posts.js";
import { copyFiles, type NewObjects, withNewObjects } from "./file-copies.js";
import { findPiece, findVersion, getPiece, insertPiece } from "./pieces.js";
import type {
  CopyCampaignInput,
  CreateDeliveryInput,
  CreateOutgoingInput,
  NewDeliveryInput,
  PieceCopyInput,
} from "./schemas.js";
import { findCampaign, insertCampaign, lockActiveCampaign } from "./service.js";

type FileIds = ReadonlyMap<number, number>;

/** An image that was not copied keeps its old number, so the editor marks it as missing. */
const withCopiedImages = (email: CampaignEmail, ids: FileIds): CampaignEmail =>
  Object.fromEntries(
    Object.entries(email).map(([language, content]) => [
      language,
      {
        ...content,
        body: content.body.replace(
          /\basset:(\d{1,10})\b/g,
          (whole, id) => `asset:${ids.get(Number(id)) ?? whole.slice("asset:".length)}`,
        ),
      },
    ]),
  );

const pieceWithCopiedImages = (content: CampaignPieceContent, ids: FileIds): CampaignPieceContent =>
  Object.fromEntries(
    Object.entries(content).map(([language, variant]) => [
      language,
      {
        ...variant,
        images: Object.fromEntries(
          Object.entries(variant.images).flatMap(([slot, id]) => {
            const copy = ids.get(id);
            return copy === undefined ? [] : [[slot, copy]];
          }),
        ),
      },
    ]),
  );

interface Target {
  auth: AuthorizationContext;
  actorId: number;
  campaignId: number;
  ids: FileIds;
}

async function copyDelivery(
  client: PoolClient,
  source: CampaignDeliveryDetail,
  { auth, actorId, campaignId, ids }: Target,
  { name = source.name, plannedOn }: { name?: string; plannedOn?: string } = {},
): Promise<CampaignDeliveryDetail> {
  const { kind, email, audience, post } = source;
  const deliveryId = await insertDelivery(client, actorId, {
    ...{ campaignId, kind, name, plannedOn },
  });
  const items = itemsOf(source).flatMap(({ assetId, ...item }) => {
    const copy = ids.get(assetId);
    return copy === undefined ? [] : [{ ...item, assetId: copy }];
  });
  await insertItems(client, { id: deliveryId, campaignId, kind }, items);
  if (email) {
    const empty = await findDelivery(client, { id: campaignId, deliveryId }, null);
    await saveEmail(client, deliveryId, emailChanges(empty, withCopiedImages(email, ids)));
    const chosen = await audienceToCopy(client, auth, campaignId, audience);
    if (chosen) await saveAudience(client, auth, empty, chosen);
  }
  if (post) await savePost(client, deliveryId, post);
  return auditCreated(client, actorId, { id: campaignId, deliveryId });
}

const filesOf = async (
  db: Queryable,
  { campaignId, items }: CampaignDeliveryDetail,
): Promise<StoredAsset[]> =>
  findAssets(
    db,
    campaignId,
    items.map(({ asset }) => asset.id),
  );

/** #1420: a new draft with what another one has, of this campaign or of any other, templates too. */
export async function createDeliveryCopy(
  auth: AuthorizationContext,
  actorId: number,
  campaignId: number,
  input: CreateDeliveryInput,
  copyFrom: NonNullable<CreateDeliveryInput["copyFrom"]>,
): Promise<CampaignDeliveryDetail> {
  return withNewObjects(async (client, objects) => {
    await lockActiveCampaign(client, actorId, campaignId);
    return copyInto(client, objects, { auth, actorId, campaignId }, input, copyFrom);
  });
}

/** #1420: an email or a post on its own. Its campaign is only where its files are kept. */
export async function createOutgoing(
  auth: AuthorizationContext,
  actorId: number,
  { isTemplate, copyFrom, ...input }: CreateOutgoingInput,
): Promise<CampaignDeliveryDetail> {
  return withNewObjects(async (client, objects) => {
    const { name } = input;
    const { id: campaignId } = await insertCampaign(client, actorId, { name, isTemplate });
    return copyFrom
      ? copyInto(client, objects, { auth, actorId, campaignId }, input, copyFrom)
      : createIn(client, auth, actorId, campaignId, input);
  });
}

async function copyInto(
  client: PoolClient,
  objects: NewObjects,
  { auth, actorId, campaignId }: Omit<Target, "ids">,
  { kind, name, plannedOn }: NewDeliveryInput,
  { campaignId: fromId, deliveryId }: NonNullable<CreateDeliveryInput["copyFrom"]>,
): Promise<CampaignDeliveryDetail> {
  await findCampaign(client, actorId, fromId);
  const source = await findDelivery(client, { id: fromId, deliveryId }, null);
  if (source.kind !== kind) {
    throw new NotFoundError("Delivery not found", {
      code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_FOUND,
    });
  }
  const ids =
    fromId === campaignId
      ? new Map(source.items.map(({ asset }) => [asset.id, asset.id]))
      : await copyFiles(client, objects, { actorId, campaignId }, await filesOf(client, source));
  return copyDelivery(client, source, { auth, actorId, campaignId, ids }, { name, plannedOn });
}

async function copyPiece(
  client: PoolClient,
  { campaignId: fromId, pieceId }: PieceCopyInput["copyFrom"],
  { actorId, campaignId, ids }: Omit<Target, "auth">,
  name?: string,
): Promise<number> {
  const piece = await findPiece(client, fromId, pieceId);
  const { template, content, design } = await findVersion(client, pieceId, piece.latestVersion);
  return insertPiece(client, actorId, campaignId, {
    ...{ name: name ?? piece.name, template, design },
    content: pieceWithCopiedImages(content, ids),
  });
}

/** #1420: a new piece with the latest version of another one, of any campaign, templates too. */
export async function createPieceCopy(
  actorId: number,
  campaignId: number,
  { name, copyFrom }: PieceCopyInput,
): Promise<CampaignPieceDetail> {
  const pieceId = await withNewObjects(async (client, objects) => {
    await lockActiveCampaign(client, actorId, campaignId);
    await findCampaign(client, actorId, copyFrom.campaignId);
    const { latestVersion } = await findPiece(client, copyFrom.campaignId, copyFrom.pieceId);
    const { content } = await findVersion(client, copyFrom.pieceId, latestVersion);
    const used = Object.values(content).flatMap(({ images }) => Object.values(images));
    const ids =
      copyFrom.campaignId === campaignId
        ? new Map(used.map((id) => [id, id]))
        : await copyFiles(
            client,
            objects,
            { actorId, campaignId },
            await findAssets(client, copyFrom.campaignId, [...new Set(used)]),
          );
    return copyPiece(client, copyFrom, { actorId, campaignId, ids }, name);
  });
  return getPiece(actorId, { id: campaignId, pieceId });
}

const idsOf = async (db: Queryable, sql: string, campaignId: number): Promise<number[]> => {
  const { rows } = await db.query<{ id: number }>(sql, [campaignId]);
  return rows.map(({ id }) => id);
};

/** Oldest first, so the copy lists them in the same order. */
const ACTIVE = {
  deliveries: `SELECT id FROM campaign_deliveries
                WHERE campaign_id = $1 AND status <> 'canceled' ORDER BY id`,
  pieces: `SELECT id FROM campaign_pieces
            WHERE campaign_id = $1 AND status = 'active' ORDER BY created_at, id`,
  // Also the archived ones that something copied still shows.
  files: `SELECT a.id FROM campaign_assets a
           WHERE a.campaign_id = $1 AND a.origin = 'uploaded' AND (a.status = 'active'
             OR EXISTS (SELECT 1 FROM campaign_delivery_items i
                          JOIN campaign_deliveries d ON d.id = i.delivery_id
                         WHERE i.asset_id = a.id AND d.status <> 'canceled'))
           ORDER BY a.created_at, a.id`,
} as const;

/** Several from one template are told apart in the lists, where nothing else says they go together. */
const nameInGroup = (group: string, own: string): string =>
  own.startsWith(group) ? own : `${group}: ${own}`.slice(0, CAMPAIGN_NAME_MAX_LENGTH);

/**
 * #1420: a new campaign, or a template, with all another one has: files, pieces in their latest
 * version, emails and posts. Everything is a draft, and nothing goes out.
 */
export async function copyCampaign(
  auth: AuthorizationContext,
  actorId: number,
  fromId: number,
  { name, isTemplate, plannedOn }: CopyCampaignInput,
): Promise<Campaign> {
  return withNewObjects(async (client, objects) => {
    // Nobody changes it halfway through the copy.
    const { objective } = await findCampaign(client, actorId, fromId, "FOR UPDATE OF c");
    const campaign = await insertCampaign(client, actorId, { name, objective, isTemplate }, fromId);
    const { id: campaignId } = campaign;
    const fileIds = await idsOf(client, ACTIVE.files, fromId);
    const newestFirst = await findAssets(client, fromId, fileIds);
    const ids = await copyFiles(client, objects, { actorId, campaignId }, newestFirst.reverse());
    for (const pieceId of await idsOf(client, ACTIVE.pieces, fromId)) {
      await copyPiece(client, { campaignId: fromId, pieceId }, { actorId, campaignId, ids });
    }
    const deliveryIds = await idsOf(client, ACTIVE.deliveries, fromId);
    for (const deliveryId of deliveryIds) {
      const source = await findDelivery(client, { id: fromId, deliveryId }, null);
      await copyDelivery(
        client,
        source,
        { auth, actorId, campaignId, ids },
        {
          plannedOn,
          ...(!isTemplate && deliveryIds.length > 1 && { name: nameInGroup(name, source.name) }),
        },
      );
    }
    return campaign;
  });
}
