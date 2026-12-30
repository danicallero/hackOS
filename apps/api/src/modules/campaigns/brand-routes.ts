import { BRAND_SLOTS, type BrandSlot, brandSlot } from "@hackos/shared/brand";
import type { CampaignBrandResources } from "@hackos/shared/campaigns";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { readBrandColors } from "../brand/colors.js";
import { listBrandFiles, sendBrandFile } from "../brand/files.js";
import { canRead } from "./route-access.js";

const slotParams = z.object({ slot: z.enum(BRAND_SLOTS.map(({ key }) => key)) });

async function readResources(): Promise<CampaignBrandResources> {
  const { items } = await listBrandFiles();
  return {
    files: items
      .filter(({ slot }) => brandSlot(slot) !== null)
      .map(({ slot, sha256 }) => ({ slot, sha256 })),
    colors: await readBrandColors(pool),
  };
}

/** #1420: whoever lays out a piece chooses among the drawings of the edition, without managing them. */
export function registerCampaignBrandRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/brand",
    {
      ...canRead,
      schema: {
        summary: "Read what a piece can be laid out with",
        description:
          "The `slot` and SHA-256 of each logo, character, illustration and partner logo the viewed edition has, and the brand `colors` it has chosen, by name; one it has not chosen is left out and pieces use the one of hackOS. The drawings hackOS brings are not listed. Read only: `brand:manage` changes them (#1420, #2138).",
      },
    },
    readResources,
  );

  r.get(
    "/api/campaigns/brand/:slot",
    {
      ...canRead,
      config: { ...canRead.config, takesEditionInQuery: true },
      schema: {
        params: slotParams,
        querystring: z.object({ edition: z.string().optional(), v: z.string().optional() }),
        summary: "Read a drawing of the edition's brand",
        description:
          "The stored bytes, to choose it for a piece. `edition` does what the `X-Edition` header does, which an `<img>` cannot send, and `v` is ignored: it only makes the address of a new file different. 404 `brand_file_not_found` when the edition has none there (#1420, #2138).",
      },
    },
    async (req, reply) => sendBrandFile(reply, brandSlot(req.params.slot) as BrandSlot),
  );
}
