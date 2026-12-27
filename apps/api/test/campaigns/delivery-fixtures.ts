import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignDeliveryKind,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, type useTestApp } from "../helpers.js";
import { campaignFiles } from "./files.js";
import { type Headers, renderWorld, work } from "./render-fixtures.js";

export const POST_ON_X = {
  channel: { id: "account-x", network: "x", name: "examplehack" },
  placement: "feed",
  language: "en",
  text: "",
};
export const AUDITED_POST = {
  channelId: "account-x",
  network: "x",
  placement: "feed",
  language: "en",
};

/** On X, which takes any small image. The provider is off here, so nobody asks it. */
export const giveChannel = (deliveryId: number) =>
  pool.query(
    `INSERT INTO campaign_delivery_posts
       (delivery_id, channel_id, network, channel_name, placement, language, text)
     VALUES ($1, 'account-x', 'x', 'examplehack', 'feed', 'en', '')`,
    [deliveryId],
  );

export function deliveryWorld(getApp: ReturnType<typeof useTestApp>) {
  const world = renderWorld(getApp);
  const { call, producerWithPiece, asked, read } = world;
  const { uploaded } = campaignFiles(getApp);

  const detail = async (headers: Headers, path: string): Promise<CampaignDeliveryDetail> =>
    (await call(headers, "GET", path)).json();

  /** The file of the first version of a piece. */
  async function rendered(headers: Headers, campaignId: number, piece: string): Promise<number> {
    const [render] = await asked(headers, piece);
    await work();
    return (await read(headers, `/${campaignId}/renders/${render?.id}`)).assetId as number;
  }

  async function create(
    headers: Headers,
    campaignId: number,
    assetIds: number[],
    kind: CampaignDeliveryKind = "social",
  ): Promise<CampaignDeliveryDetail> {
    const res = await call(headers, "POST", `/${campaignId}/deliveries`, {
      ...{ kind, name: "Post" },
      items: assetIds.map((assetId) => ({ assetId })),
    });
    expect(res.statusCode, res.body).toBe(201);
    const { id } = res.json();
    if (kind === "social") await giveChannel(id);
    return detail(headers, `/${campaignId}/deliveries/${id}`);
  }

  async function createApprover() {
    const approver = await createUserWithCapabilities([
      CAPABILITIES.CAMPAIGNS_READ,
      CAPABILITIES.CAMPAIGNS_APPROVE,
    ]);
    return { approver, approverHeaders: asUser(approver) };
  }

  const approve = (headers: Headers, path: string, revision = 1, confirm: object = {}) =>
    call(headers, "POST", `${path}/approve`, { revision, ...confirm });

  /** A draft with one uploaded file. */
  async function withDraft() {
    const context = { ...(await producerWithPiece()), ...(await createApprover()) };
    const file: CampaignAsset = await uploaded(context.headers, context.id);
    const delivery = await create(context.headers, context.id, [file.id]);
    return { ...context, file, delivery, path: `/${context.id}/deliveries/${delivery.id}` };
  }

  async function withApproved() {
    const context = await withDraft();
    const res = await approve(context.approverHeaders, context.path);
    expect(res.statusCode, res.body).toBe(200);
    return { ...context, delivery: res.json() as CampaignDeliveryDetail };
  }

  return {
    ...world,
    ...{ uploaded, rendered, create, createApprover, approve, withDraft, withApproved, detail },
  };
}

export const filesOf = ({ items }: CampaignDeliveryDetail) => items.map(({ asset }) => asset.id);
