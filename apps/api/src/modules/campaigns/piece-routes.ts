import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { createPieceCopy } from "./copies.js";
import {
  createPiece,
  deletePiece,
  getPiece,
  getPieceVersion,
  listAllPieces,
  listPieces,
  listPieceVersions,
  renamePiece,
  savePieceVersion,
  setPieceStatus,
} from "./pieces.js";
import { actorOf, canRead, canWrite } from "./route-access.js";
import {
  campaignListQuery,
  campaignParams,
  createPieceBody,
  pieceOverviewQuery,
  pieceParams,
  pieceVersionListQuery,
  pieceVersionParams,
  renamePieceBody,
  savePieceVersionBody,
} from "./schemas.js";

export function registerCampaignPieceRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/:id/pieces",
    {
      ...canRead,
      schema: {
        params: campaignParams,
        querystring: campaignListQuery,
        summary: "List a campaign's pieces",
        description:
          "Pieces of one campaign, newest first, without their content: `limit` (1..200, 50 by default), `offset` and `total`. `languages` are the ones the latest version has. `status` keeps only active or archived pieces (#1420).",
      },
    },
    async (req) => listPieces(actorOf(req), req.params.id, req.query),
  );

  r.get(
    "/api/campaigns/pieces",
    {
      ...canRead,
      schema: {
        querystring: pieceOverviewQuery,
        summary: "List the pieces of every template or campaign",
        description:
          "Active pieces of the active templates of the viewed edition or, with `template=false`, of its active campaigns, each with its `campaign`, the ones changed last first: `limit` (1..200, 50 by default), `offset` and `total`. `copyFrom` starts a piece from one of them (#1420).",
      },
    },
    async (req) => listAllPieces(actorOf(req), req.query),
  );

  r.post(
    "/api/campaigns/:id/pieces",
    {
      ...canWrite,
      schema: {
        params: campaignParams,
        body: createPieceBody,
        summary: "Create a piece",
        description:
          "Creates a piece and its version 1. `content` has one variant per language (`es`, `gl`, `en`; at least one), each with text `fields` and `images` by name; an image is a campaign asset id. Blank fields are left out. The names and the asset ids are not checked against the template or the campaign here. The template of a piece never changes. A piece of the `design` template also has a `design`: its background, its layers from back to front with their box in pixels of its `format`, and the `placements` somebody chose for other formats; the text and image of each layer go in every variant under its id. Any other template answers 400 to a `design`. `copyFrom` starts from the latest version of another piece instead, of this campaign or of any other in the edition, templates too, with copies of its images (#1420).",
      },
    },
    async (req, reply) => {
      const { body } = req;
      const piece =
        "copyFrom" in body
          ? await createPieceCopy(actorOf(req), req.params.id, body)
          : await createPiece(actorOf(req), req.params.id, body);
      reply.code(201);
      return piece;
    },
  );

  r.get(
    "/api/campaigns/:id/pieces/:pieceId",
    {
      ...canRead,
      schema: {
        params: pieceParams,
        summary: "Read a piece with its latest version",
        description:
          "One piece, archived or not, with the content of its latest version. `version.missing` lists each language without a variant, or lacking a field or image another language has; nothing is filled in from another language (#1420).",
      },
    },
    async (req) => getPiece(actorOf(req), req.params),
  );

  r.patch(
    "/api/campaigns/:id/pieces/:pieceId",
    {
      ...canWrite,
      schema: {
        params: pieceParams,
        body: renamePieceBody,
        summary: "Rename a piece",
        description:
          "Changes the name and answers with the piece; its content and versions stay as they are. The same name returns the piece unchanged. An archived piece answers 409 `campaign_piece_archived` (#1420).",
      },
    },
    async (req) => renamePiece(actorOf(req), req.params, req.body.name),
  );

  r.get(
    "/api/campaigns/:id/pieces/:pieceId/versions",
    {
      ...canRead,
      schema: {
        params: pieceParams,
        querystring: pieceVersionListQuery,
        summary: "List a piece's versions",
        description:
          "Version history, newest first, without content: number, template, languages, author and date. The author is null once their account is removed (H54, #1420).",
      },
    },
    async (req) => listPieceVersions(actorOf(req), req.params, req.query),
  );

  r.get(
    "/api/campaigns/:id/pieces/:pieceId/versions/:number",
    {
      ...canRead,
      schema: {
        params: pieceVersionParams,
        summary: "Read one version of a piece",
        description:
          "The content exactly as it was saved, with what each language is missing. A version never changes (#1420).",
      },
    },
    async (req) => getPieceVersion(actorOf(req), req.params, req.params.number),
  );

  r.post(
    "/api/campaigns/:id/pieces/:pieceId/versions",
    {
      ...canWrite,
      schema: {
        params: pieceParams,
        body: savePieceVersionBody,
        summary: "Save a new version of a piece",
        description:
          "Saves the whole content, and the `design` of a piece that has one, as the next version and answers 201 with the piece. `basedOn` is the version the edit started from: if it is not the latest, 409 `campaign_piece_changed` with `latestVersion`, and nothing is saved. A `design` missing in a piece that has one, or in any other, answers 400 `campaign_piece_design`. Content, design and template version equal to the latest answer 200 with the piece and save nothing (#1420).",
      },
    },
    async (req, reply) => {
      const { saved, piece } = await savePieceVersion(actorOf(req), req.params, req.body);
      reply.code(saved ? 201 : 200);
      return piece;
    },
  );

  r.post(
    "/api/campaigns/:id/pieces/:pieceId/archive",
    {
      ...canWrite,
      schema: {
        params: pieceParams,
        summary: "Archive a piece",
        description:
          "Makes the piece read-only until it is restored; its versions stay. Archiving an archived piece returns it unchanged (#1420).",
      },
    },
    async (req) => setPieceStatus(actorOf(req), req.params, "archived"),
  );

  r.post(
    "/api/campaigns/:id/pieces/:pieceId/restore",
    {
      ...canWrite,
      schema: {
        params: pieceParams,
        summary: "Restore an archived piece",
        description:
          "Makes an archived piece editable again. Restoring an active piece returns it unchanged (#1420).",
      },
    },
    async (req) => setPieceStatus(actorOf(req), req.params, "active"),
  );

  r.delete(
    "/api/campaigns/:id/pieces/:pieceId",
    {
      ...canWrite,
      schema: {
        params: pieceParams,
        summary: "Delete a piece",
        description:
          "Deletes for good the piece, archived or not, with its versions, its renders and the files made from it, and answers 204. The images it was made with stay in the campaign. 409 `campaign_piece_in_use` if an email or a post that is not canceled, or a version of another piece, uses any of its files: it can only be archived. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      await deletePiece(actorOf(req), req.params);
      return reply.code(204).send();
    },
  );
}
