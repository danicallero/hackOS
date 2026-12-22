import type { Readable } from "node:stream";
import { sponsorShareKey } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ZipArchive } from "archiver";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { audit, auditMany } from "../../lib/audit.js";
import { requireCapability } from "../../lib/capabilities.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { getObject, objectExists } from "../../lib/storage.js";
import { BadRequestError, NotFoundError } from "../../runtime/errors.js";
import type { TemplateField } from "./schemas.js";

const exportParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  fieldKey: z.string().min(1),
});

const exportQuerySchema = z.object({
  scope: z.enum(["all", "shared"]).default("all"),
});

function keyExtension(key: string): string {
  const name = key.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

interface ExportRow {
  response_id: number;
  user_id: number;
  email: string;
  file_key: string;
}

interface ExportFailure {
  responseId: number;
  userId: number;
  email: string;
}

/** Response headers cannot grow unbounded; audit_log keeps every failure. */
const MAX_FAILURES_IN_HEADER = 50;

function assertExportableFileField(
  template: TemplateField[],
  fieldKey: string,
  scope: string,
): void {
  const field = template.find((f) => f.key === fieldKey);
  if (field?.kind !== "file") {
    throw new BadRequestError("No file field found with that key");
  }
  if (scope === "shared" && !field.shareable_with_sponsors) {
    throw new BadRequestError("This field is not configured as shareable with sponsors");
  }
}

async function partitionReadable(
  rows: ExportRow[],
): Promise<{ goodRows: ExportRow[]; failures: ExportFailure[] }> {
  const goodRows: ExportRow[] = [];
  const failures: ExportFailure[] = [];
  for (const row of rows) {
    if (!row.file_key) continue;
    if (await objectExists(row.file_key)) {
      goodRows.push(row);
    } else {
      failures.push({ responseId: row.response_id, userId: row.user_id, email: row.email });
    }
  }
  return { goodRows, failures };
}

function unreadableAudit(actorId: number | null, responseId: number, fieldKey: string) {
  return {
    actorId,
    entityType: "application_response",
    entityId: responseId,
    action: "export_file_unreadable",
    reason: `Field '${fieldKey}' upload missing from storage during export`,
  };
}

async function appendReadableFiles(
  archive: ZipArchive,
  rows: ExportRow[],
  fieldKey: string,
  actorId: number | null,
  log: FastifyBaseLogger,
): Promise<void> {
  for (const row of rows) {
    try {
      const obj = await getObject(row.file_key);
      if (!obj.Body) continue;
      // Already-compressed uploads are stored, not deflated again.
      archive.append(obj.Body as Readable, {
        name: `${row.email}${keyExtension(row.file_key)}`,
        store: true,
      });
    } catch (err) {
      log.warn(
        { err, fieldKey, fileKey: row.file_key, email: row.email },
        "files-export: skipping a file that could not be read from storage",
      );
      await audit(pool, unreadableAudit(actorId, row.response_id, fieldKey));
    }
  }
}

/** H56: gated by exports:run like the other operational CSV exports (H54). */
export function registerFilesExportRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/applications/:id/fields/:fieldKey/files.zip",
    {
      preHandler: requireCapability(CAPABILITIES.EXPORTS_RUN),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.EXPORTS_RUN }),
      schema: {
        summary: "Bulk-export a file field's uploads as a zip",
        description:
          "Streams every uploaded file for a template field of kind 'file' as a zip, one entry per applicant named '<email><ext>' (H56). `scope=shared` restricts the export to responses where the applicant consented to share that file with sponsors — only valid for fields the organizer marked shareable_with_sponsors. Any upload missing from storage is skipped rather than failing the whole export; when that happens the response carries an `x-export-file-failures` header (JSON: `{ total, items: [{ responseId, userId, email }] }`, capped at 50 items) and each failure is recorded in the audit log against its response, so staff can find and fix the affected applications.",
        params: exportParamsSchema,
        querystring: exportQuerySchema,
      },
    },
    async (req, reply) => {
      const { id: applicationId, fieldKey } = req.params;
      const { scope } = req.query;

      const { rows: appRows } = await pool.query(
        `SELECT template FROM applications WHERE id = $1`,
        [applicationId],
      );
      if (!appRows[0]) throw new NotFoundError("Application not found");

      assertExportableFileField(appRows[0].template as TemplateField[], fieldKey, scope);

      const consentKey = sponsorShareKey(fieldKey);
      const { rows } = await pool.query<ExportRow>(
        `SELECT r.id AS response_id, r.user_id, u.email, r.responses->>$2 AS file_key
           FROM application_responses r
           JOIN users u ON u.id = r.user_id
          WHERE r.application_id = $1
            AND u.account_state = 'active' AND u.anonymized_at IS NULL
            AND u.is_test_account = false
            AND r.responses ? $2
            AND ($3::text <> 'shared' OR (r.responses->>$4)::boolean IS TRUE)
          ORDER BY u.email`,
        [applicationId, fieldKey, scope, consentKey],
      );

      // Once the zip streams, headers are sent and a missing object can only hang the connection (a 502 at
      // the proxy), so unreadable files are found and reported first.
      const { goodRows, failures } = await partitionReadable(rows);

      await auditMany(
        pool,
        failures.map((failure) => unreadableAudit(req.userId, failure.responseId, fieldKey)),
      );
      await audit(pool, {
        actorId: req.userId,
        entityType: "application_field_export",
        entityId: `${applicationId}:${fieldKey}`,
        action: "export",
        after: {
          scope,
          field_key: fieldKey,
          file_count: goodRows.length,
          failed_count: failures.length,
        },
      });

      const filename = `${fieldKey}-${scope}.zip`;
      reply.header("content-type", "application/zip");
      reply.header("content-disposition", contentDisposition(filename));
      reply.header("cache-control", "private, no-store");
      // Set before reply.send(): headers cannot change once streaming starts.
      if (failures.length > 0) {
        reply.header(
          "x-export-file-failures",
          JSON.stringify({
            total: failures.length,
            items: failures.slice(0, MAX_FAILURES_IN_HEADER),
          }),
        );
      }

      const archive = new ZipArchive({ zlib: { level: 9 } });
      // An object can still vanish after the check above.
      const sent = reply.send(archive);
      try {
        await appendReadableFiles(archive, goodRows, fieldKey, req.userId, req.log);
        await archive.finalize();
      } catch (err) {
        req.log.error({ err, fieldKey }, "files-export: failed to finalize the zip");
      }
      return sent;
    },
  );
}
