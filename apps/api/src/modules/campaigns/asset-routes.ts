import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { sendCampaignFile } from "./asset-files.js";
import { sendCampaignZip } from "./asset-zip.js";
import { deleteAsset, getStoredAsset, listAssets, setAssetStatus, uploadAsset } from "./assets.js";
import { assertNamesPublic } from "./renders.js";
import { actorOf, canRead, canWrite } from "./route-access.js";
import {
  assetFileQuery,
  assetListQuery,
  assetParams,
  assetZipQuery,
  campaignParams,
} from "./schemas.js";

export function registerCampaignAssetRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/:id/assets",
    {
      ...canRead,
      schema: {
        params: campaignParams,
        querystring: assetListQuery,
        summary: "List a campaign's images and videos",
        description:
          "Files of one campaign, newest first: `limit` (1..200, 50 by default), `offset` and `total`. `status` keeps only active or archived ones, `origin` uploaded or generated ones and `kind` images or videos; `q` looks in the file name and in the name of the piece it was made from, ignoring case and accents. `madeFrom` says which piece, version, language and format a generated file comes from. The author is null once their account is removed (H54, #1420).",
      },
    },
    async (req) => listAssets(actorOf(req), req.params.id, req.query),
  );

  r.post(
    "/api/campaigns/:id/assets",
    {
      ...canWrite,
      schema: {
        params: campaignParams,
        summary: "Upload an image or a video",
        description:
          "Multipart upload of one `file`: a PNG, JPEG or WebP image up to 5 MB, or an MP4 video up to 100 MB. The type comes from the bytes, never from the name or the declared type; anything else, or a damaged file, answers 400 `campaign_asset_unsupported`. Over the limit answers 413 `file_too_large` with `details.maxMb`. The name is cleaned and gets the extension of its real type. The file is private. An image is stored without its metadata, such as the place of a photo; a video is stored unchanged and has `mayCarryLocation` when it says where it was taken (H54), and then no delivery can send it. A retry with the same `Idempotency-Key` returns the same asset; an interrupted upload stores nothing. Audited without the name (H53, #1420).",
      },
    },
    async (req, reply) => {
      const asset = await uploadAsset(req, actorOf(req), req.params.id);
      reply.code(201);
      return asset;
    },
  );

  r.get(
    "/api/campaigns/:id/assets/files.zip",
    {
      ...canRead,
      schema: {
        params: campaignParams,
        querystring: assetZipQuery,
        summary: "Download several images and videos as a ZIP",
        description:
          "The files in `ids` (separated by commas), as they were stored, in one ZIP without folders; a repeated name gets a number. Everything is checked before the first byte, and then nothing is left out: 400 `campaign_download_limit` over 50 files or 500 MB, and with the files at fault in `details.assetIds`, 404 `campaign_asset_not_found` and 409 `campaign_name_not_public`. If storage fails halfway the connection is cut, so an incomplete ZIP is never taken for a good one (H18, H60, #1420).",
      },
    },
    async (req, reply) => sendCampaignZip(req, reply, req.params.id, req.query.ids),
  );

  r.get(
    "/api/campaigns/:id/assets/:assetId",
    {
      ...canRead,
      schema: {
        params: assetParams,
        summary: "Read the details of an image or video",
        description:
          "Origin, type, size, dimensions, duration (videos), SHA-256, name, status, author and date of one file, archived or not (#1420).",
      },
    },
    async (req) => (await getStoredAsset(actorOf(req), req.params)).asset,
  );

  r.get(
    "/api/campaigns/:id/assets/:assetId/file",
    {
      ...canRead,
      config: { ...canRead.config, takesEditionInQuery: true },
      schema: {
        params: assetParams,
        querystring: assetFileQuery,
        summary: "Download an image or video",
        description:
          "The bytes as they were stored, after checking access on this request. Always sent as an attachment with its checked type, which still shows in `<img>` and `<video>`. A single `Range` answers 206, so a video can be played from any point. `edition` does what the `X-Edition` header does, which those elements cannot send. A rendered file that shows a name its owner does not share now answers 409 `campaign_name_not_public`; one with a result that is not public yet can be downloaded (H18, H60, #1420).",
      },
    },
    async (req, reply) => {
      const file = await getStoredAsset(actorOf(req), req.params);
      await assertNamesPublic(file.asset);
      return sendCampaignFile(req, reply, file);
    },
  );

  r.post(
    "/api/campaigns/:id/assets/:assetId/archive",
    {
      ...canWrite,
      schema: {
        params: assetParams,
        summary: "Archive an image or video",
        description:
          "Takes the file out of the active ones. It stays readable, and the pieces and deliveries that use it keep it, but a delivery with an archived file cannot be approved or go out. Archiving an archived file returns it unchanged. Audited (H53, #1420).",
      },
    },
    async (req) => setAssetStatus(actorOf(req), req.params, "archived"),
  );

  r.post(
    "/api/campaigns/:id/assets/:assetId/restore",
    {
      ...canWrite,
      schema: {
        params: assetParams,
        summary: "Restore an archived image or video",
        description:
          "Makes an archived file active again. Restoring an active file returns it unchanged. Audited (H53, #1420).",
      },
    },
    async (req) => setAssetStatus(actorOf(req), req.params, "active"),
  );

  r.delete(
    "/api/campaigns/:id/assets/:assetId",
    {
      ...canWrite,
      schema: {
        params: assetParams,
        summary: "Delete an image or video",
        description:
          "Deletes the file for good and answers 204. If any version of a piece uses it, or a delivery that is not canceled, 409 `campaign_asset_in_use`: a version must be able to render the same later and a delivery must send what was approved, so the file can only be archived. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      await deleteAsset(actorOf(req), req.params);
      return reply.code(204).send();
    },
  );
}
