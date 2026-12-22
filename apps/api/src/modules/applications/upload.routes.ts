import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireAuth,
  userHasCapability,
} from "../../lib/capabilities.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { fieldUploadMaxBytes, receiveUpload, UPLOAD_MAX_BYTES } from "../../lib/profile-files.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { getObjectIfPresent, putObject } from "../../lib/storage.js";
import { uploadPhaseTimer, withUploadTransaction } from "../../lib/upload-phases.js";
import {
  BadRequestError,
  FileTooLargeError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../../runtime/errors.js";
import { type TemplateField, uploadQuerySchema } from "./schemas.js";

const uploadParamsSchema = z.object({
  applicationId: z.coerce.number().int().positive(),
  fieldKey: z.string().min(1),
});

const downloadQuerySchema = z.object({ key: z.string().min(1) });

function isValidUploadKey(key: string): boolean {
  return key.startsWith("uploads/") && !key.includes("..");
}

/** H12 */
const requireApplicationUploadAccess: preHandlerHookHandler = async (req) => {
  if (req.userId == null) throw new UnauthorizedError();
  const key = (req.query as { key?: string }).key;
  if (!key || !isValidUploadKey(key)) {
    throw new BadRequestError("Not a downloadable file key");
  }
  const ownerId = Number(key.split("/")[2]);
  if (!Number.isInteger(ownerId)) throw new BadRequestError("Malformed file key");

  const userId = req.userId as number;
  // H54: a stale or guessed key must not let reviewers cross between synthetic fixtures and real
  // participants. Fails closed if the encoded owner no longer exists.
  await assertFixtureSubjectScope(pool, userId, ownerId);
  if (
    userId === ownerId ||
    (await userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.APPLICATIONS_REVIEW))
  ) {
    return;
  }
  throw new ForbiddenError("You don't have access to this file");
};

/** Keeps the applicant's filename, path-safe, as the key's last segment. */
function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  return base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[-.]+/, "")
    .slice(0, 120);
}

/** H12 */
export function registerUploadRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/applications/:applicationId/upload/:fieldKey",
    {
      preHandler: [requireAuth, idempotencyGuard],
      config: routeAccess({ kind: "authenticated", emailVerification: "none" }),
      schema: {
        summary: "Upload a file for an application field",
        description:
          "Uploads a file for a template field of kind 'file' on the caller's application form, or on a specified response while staff correct it (H12). Validated against that field's allowed_file_types and max_file_size_mb (5 MB when unset; a stored limit above 5 MB counts as 5) before being stored privately in MinIO; the response key is not a public URL — reads go through GET /api/files/download. A file over its limit answers 413 `file_too_large` with `details.maxMb`.",
        params: uploadParamsSchema,
        querystring: uploadQuerySchema,
      },
    },
    async (req) => {
      const { applicationId, fieldKey } = req.params;
      const actorId = req.userId as number;

      const timed = uploadPhaseTimer("application_field");
      const { file, bytes, truncated } = await timed("receive", () =>
        receiveUpload(req, UPLOAD_MAX_BYTES),
      );

      const name = file.filename ?? "upload";
      const ext = `.${(name.split(".").pop() ?? "").toLowerCase()}`;

      // A retry must address the same object, including when the connection drops after MinIO accepted the
      // bytes but before the response is persisted.
      const operation = createHash("sha256")
        .update(req.idempotency?.key ?? `${Date.now()}-${Math.random()}`)
        .digest("hex")
        .slice(0, 32);
      const key = await withUploadTransaction("application_field", async (client, phase) => {
        // H54: removal takes the same user row lock, so it cannot delete the account between this check and
        // putObject. The field definition comes from the response's pinned form version, except for staff
        // correction, which uses the current template like PUT /api/responses/:id.
        const responseId = req.query.responseId;
        if (
          responseId !== undefined &&
          !(await phase("authorize", () =>
            userHasCapability(
              getRequestAuthorizationContext(req),
              CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
            ),
          ))
        ) {
          throw new ForbiddenError("You don't have permission to edit this response");
        }
        const { rows: responseRows } = await phase("lock_wait", () =>
          client.query<{ template: unknown; user_id: number }>(
            `SELECT CASE WHEN $3::int IS NULL THEN fv.template ELSE a.template END AS template,
                  r.user_id
             FROM application_responses r
             JOIN applications a ON a.id = r.application_id
             JOIN users u ON u.id = r.user_id
             JOIN application_form_versions fv
               ON fv.id = r.application_form_version_id
              AND fv.application_id = r.application_id
            WHERE r.application_id = $2
              AND (($3::int IS NULL AND r.user_id = $1) OR r.id = $3)
              AND u.account_state = 'active' AND u.anonymized_at IS NULL
            LIMIT 1
            FOR UPDATE OF u, r`,
            [actorId, applicationId, responseId ?? null],
          ),
        );
        const responseRow = responseRows[0];
        if (!responseRow) {
          throw new ForbiddenError("Create the application response before uploading a file");
        }
        const ownerId = responseRow.user_id;
        await phase("validate", async () => {
          await assertFixtureSubjectScope(client, actorId, ownerId);

          const template = Array.isArray(responseRow.template)
            ? (responseRow.template as TemplateField[])
            : [];
          const field = template.find((candidate) => candidate.key === fieldKey);
          if (field?.kind !== "file") {
            throw new BadRequestError("No file field found with that key");
          }
          const allowedTypes = field.allowed_file_types ?? [
            ".pdf",
            ".doc",
            ".docx",
            ".png",
            ".jpg",
            ".jpeg",
          ];
          if (!allowedTypes.includes(ext)) {
            throw new BadRequestError(
              `File type ${ext} is not allowed. Allowed: ${allowedTypes.join(", ")}`,
            );
          }
          const maxBytes = fieldUploadMaxBytes(field);
          if (truncated || bytes.length > maxBytes) throw new FileTooLargeError(maxBytes);
        });

        // H12: uploads/ is private, so the response stores the key, not a URL.
        const storageKey = `uploads/${applicationId}/${ownerId}/${fieldKey}/${operation}/${safeFilename(name)}`;
        await phase("put", () => putObject(storageKey, bytes, file.mimetype));
        return storageKey;
      });

      return { key, filename: safeFilename(name) };
    },
  );

  // H12: proxied, not presigned, so the owner-or-reviewer check runs on every request and a copied link
  // gives nothing to anyone else.
  r.get(
    "/api/files/download",
    {
      preHandler: requireApplicationUploadAccess,
      config: routeAccess({
        kind: "contextual",
        policy: "application-upload-access",
        resource: { source: "query", field: "key" },
      }),
      schema: {
        summary: "Download a private application upload",
        description:
          "Proxies the bytes for an uploads/ storage key (H12) — never a presigned URL. Access is checked on this request: the caller must be the upload's owner (from the userId segment encoded in the key) or hold APPLICATIONS_REVIEW.",
        querystring: downloadQuerySchema,
      },
    },
    async (req, reply) => {
      const { key } = req.query;
      if (!isValidUploadKey(key)) {
        throw new BadRequestError("Not a downloadable file key");
      }
      const obj = await getObjectIfPresent(key);
      if (!obj?.Body) throw new NotFoundError("File not found");

      const filename = (key.split("/").pop() ?? "file").replace(/["\\]/g, "");
      reply.header("content-type", obj.ContentType ?? "application/octet-stream");
      if (obj.ContentLength != null) reply.header("content-length", String(obj.ContentLength));
      reply.header("content-disposition", `inline; filename="${filename}"`);
      // H12
      reply.header("cache-control", "private, no-store");
      return reply.send(obj.Body as Readable);
    },
  );
}
