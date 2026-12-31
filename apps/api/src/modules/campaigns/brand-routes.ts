import { BRAND_SLOTS, type BrandSlot, brandSlot } from "@hackos/shared/brand";
import type { CampaignBrandResources } from "@hackos/shared/campaigns";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { deploymentBrand } from "../brand/deployment.js";
import { sendBrandFile } from "../brand/files.js";
import { canRead } from "./route-access.js";

const slotParams = z.object({ slot: z.enum(BRAND_SLOTS.map(({ key }) => key)) });

async function readResources(): Promise<CampaignBrandResources> {
  const { files, colors } = await deploymentBrand();
  return {
    files: BRAND_SLOTS.flatMap(({ key: slot }) => {
      const file = files.get(slot);
      return file ? [{ slot, sha256: file.sha256 }] : [];
    }),
    colors,
  };
}

/** #1420: whoever lays out a piece chooses among the drawings of the brand. */
export function registerCampaignBrandRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/brand",
    {
      ...canRead,
      schema: {
        summary: "Read what a piece can be laid out with",
        description:
          "The `slot` and SHA-256 of each logo, character, illustration and organizer logo the brand of the deployment has, and the `colors` it has chosen, by name; one it has not chosen is left out and pieces use the one of hackOS. The drawings that belong to a template are not listed. Read only: they come from the folder in `BRAND_DIR` (#1420, #2138).",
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
        summary: "Read a drawing of the brand",
        description:
          "The bytes, to choose it for a piece. `edition` does what the `X-Edition` header does, which an `<img>` cannot send, and `v` is ignored: it only makes the address of a new file different. 404 `brand_file_not_found` when the brand has none there (#1420, #2138).",
      },
    },
    async (req, reply) => sendBrandFile(reply, brandSlot(req.params.slot) as BrandSlot),
  );
}
