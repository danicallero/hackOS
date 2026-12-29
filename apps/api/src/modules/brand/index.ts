import { BRAND_FILE_MAX_MB, BRAND_PLACES, type BrandPlace, brandPlace } from "@hackos/shared/brand";
import { brandColorChangesSchema } from "@hackos/shared/brand-colors";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { requireCapability } from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { changeBrandColors, readBrandColors } from "./colors.js";
import { deleteBrandFile, listBrandFiles, putBrandFile, sendBrandFile } from "./files.js";

const manage = access({ kind: "capability", capability: CAPABILITIES.BRAND_MANAGE });
const canRead = { ...manage, preHandler: requireCapability(CAPABILITIES.BRAND_MANAGE) };
const canWrite = {
  ...manage,
  preHandler: [requireCapability(CAPABILITIES.BRAND_MANAGE), idempotencyGuard],
};

const slotParams = z.object({ slot: z.enum(BRAND_PLACES.map(({ key }) => key)) });
const slotOf = ({ slot }: z.infer<typeof slotParams>) => brandPlace(slot) as BrandPlace;

/** #2138 */
export function registerBrandModule(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/brand/colors",
    {
      ...canRead,
      schema: {
        summary: "Read an edition's brand colors",
        description:
          "The colors the viewed edition has chosen for its campaign pieces, by name (`dark`, `light`, `sky`, `accent`, `highlight`) as `#rrggbb`. One it has not chosen is left out: pieces use the one hackOS has. Requires brand:manage (#2138).",
      },
    },
    async () => readBrandColors(pool),
  );

  r.patch(
    "/api/brand/colors",
    {
      ...canWrite,
      schema: {
        body: brandColorChangesSchema,
        summary: "Change an edition's brand colors",
        description:
          "Takes only the colors that change, as `#rrggbb` in lower case, and `null` to go back to the one hackOS has. Answers what the edition has chosen then. 400 `brand_colors_unreadable` with `details.pairs` when a text would have less contrast than 4.5 to 1, 400 `brand_dark_too_light` with `details.colors` when `dark` is not darker than `light`, `sky` and `highlight`, 409 in a closed edition. Pieces already made do not change. Audited (H53). Requires brand:manage (#2138).",
      },
    },
    async (req) => changeBrandColors(req, req.userId as number, req.body),
  );

  r.get(
    "/api/brand/files",
    {
      ...canRead,
      schema: {
        summary: "List an edition's brand files",
        description:
          "The typefaces, logos, characters, illustrations and partner logos the viewed edition has, with their type, size, measures (null for a typeface) and SHA-256. A slot of the catalogue without a file is left out. Requires brand:manage (#2138).",
      },
    },
    async () => listBrandFiles(),
  );

  r.get(
    "/api/brand/files/:slot",
    {
      ...canRead,
      config: { ...canRead.config, takesEditionInQuery: true },
      schema: {
        params: slotParams,
        querystring: z.object({ edition: z.string().optional(), v: z.string().optional() }),
        summary: "Read a brand file",
        description:
          "The stored bytes. `edition` does what the `X-Edition` header does, which an `<img>` cannot send, and `v` is ignored: it only makes the address of a new file different. 404 `brand_file_not_found` when the edition has none there. Requires brand:manage (#2138).",
      },
    },
    async (req, reply) => sendBrandFile(reply, slotOf(req.params)),
  );

  r.put(
    "/api/brand/files/:slot",
    {
      ...canWrite,
      schema: {
        params: slotParams,
        summary: "Upload or replace a brand file",
        description: `Multipart upload of one \`file\` up to ${BRAND_FILE_MAX_MB} MB; its type comes from its bytes. A \`fonts.\` slot takes a TTF or an OTF of one weight (400 \`brand_font_unsupported\`) with the characters of Spanish, Galician and English (400 \`brand_font_incomplete\` with \`details.characters\`). The others take a PNG or an SVG. It must have the proportions of the slot (400 \`brand_file_proportions\`), and a PNG also its size (400 \`brand_file_too_small\`), both with \`details.width\` and \`details.height\`. A PNG is stored without metadata and an SVG without scripts or links; one that loads something from outside it, or whose styles could, is refused (400 \`brand_file_reaches_out\`). Pieces made from now on use it; the ones already made do not change. Uploading the same file again changes nothing. A closed edition answers 409. Audited (H53). Requires brand:manage (#2138).`,
      },
    },
    async (req) => putBrandFile(req, req.userId as number, slotOf(req.params)),
  );

  r.delete(
    "/api/brand/files/:slot",
    {
      ...canWrite,
      schema: {
        params: slotParams,
        summary: "Delete a brand file",
        description:
          "Leaves the slot empty and answers 204. Pieces already made do not change. 404 `brand_file_not_found` when it was empty, 409 in a closed edition. Audited (H53). Requires brand:manage (#2138).",
      },
    },
    async (req, reply) => {
      await deleteBrandFile(req, req.userId as number, slotOf(req.params));
      return reply.code(204).send();
    },
  );
}
