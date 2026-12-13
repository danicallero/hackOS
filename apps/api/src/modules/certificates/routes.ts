import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { requireAuth, requireCapability } from "../../lib/capabilities.js";
import { sendCsv } from "../../lib/csv.js";
import { ForbiddenError, TooManyRequestsError } from "../../lib/errors.js";
import { assertFixtureSubjectScope } from "../../lib/fixture-subject-scope.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { optionalPageQuery } from "../../lib/pagination.js";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { presenceTimeline } from "../logistics/presence.js";
import {
  approveCertificateHours,
  assertCertificateInViewedEdition,
  availableCertificateTypes,
  certificateIdByCode,
  certificateOwner,
  certificateParticipantsPage,
  eligibilityFor,
  exportCertificateParticipants,
  issueForSelf,
  issueForStaff,
  issueInBulk,
  listForUser,
  PARTICIPANT_SORTS,
  PARTICIPANT_STATUSES,
  readSettings,
  renderCertificate,
  revokeCertificate,
  updateSettings,
  verifyByHash,
  verifyCode,
} from "./service.js";
import { registerCertificateTypeRoutes } from "./type-routes.js";

const variant = z.enum(["participation", "hours", "activities"]);
const locale = z.enum(["es", "gl", "en"]);
const idParams = z.object({ id: z.coerce.number().int().positive() });

const editionSchema = z.object({ eventKey: z.string(), name: z.string() });

const verificationSchema = z.object({
  status: z.enum(["valid", "revoked"]),
  variant,
  issuedAt: z.string(),
  issuerName: z.string().nullable(),
  name: z.string().nullable(),
  surname: z.string().nullable(),
  eventName: z.string().nullable(),
  eventStartsAt: z.string().nullable(),
  eventEndsAt: z.string().nullable(),
  hours: z.number().nullable(),
  sha256: z.string().nullable(),
  generatedAt: z.string().nullable(),
  supersededAt: z.string().nullable(),
  edition: editionSchema,
});

const settingsSchema = z.object({
  minHours: z.number().nullable(),
  minReviewHours: z.number().nullable(),
  awardHours: z.number().nullable(),
  issuerName: z.string(),
  issuerTaxId: z.string().nullable(),
});
const eligibilitySchema = z.object({
  hours: z.number(),
  certifiedHours: z.number().nullable(),
  reviewRequired: z.boolean(),
  approval: z
    .object({
      certifiedHours: z.number(),
      reason: z.string(),
      approvedBy: z.number().nullable(),
      approvedAt: z.string(),
    })
    .nullable(),
  eligible: z.boolean(),
  reason: z.enum(["not_available", "hours_not_met", "review_required"]).nullable(),
});
const certificateSchema = z.object({
  id: z.number(),
  code: z.string(),
  userId: z.number().nullable(),
  typeId: z.number(),
  typeName: z.string().nullable(),
  recipientName: z.string(),
  activityName: z.string(),
  variant,
  locale,
  source: z.enum(["self", "bulk", "staff"]),
  overrideReason: z.string().nullable(),
  issuedAt: z.string(),
  revokedAt: z.string().nullable(),
  revokedReason: z.string().nullable(),
  supersededAt: z.string().nullable(),
  outdated: z.boolean(),
  edition: editionSchema,
});

/**
 * #1083: the public routes answer by code. Codes are 24 random characters, so guessing is
 * hopeless; the limit per client address still stops anyone from iterating at speed.
 */
async function limitVerification(req: FastifyRequest): Promise<void> {
  const result = await consumeRateLimit("certificate-verify", req.ip, {
    windowSeconds: 60,
    max: 60,
  });
  if (!result.allowed) {
    throw new TooManyRequestsError("Too many requests, try again later.", result.retryAfterSeconds);
  }
}

/** #1083: attendance certificates. Staff routes need `presence:manage`, the capability behind verified hours. */
export function registerCertificateRoutes(app: FastifyInstance): void {
  registerCertificateTypeRoutes(app);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const staff = requireCapability(CAPABILITIES.PRESENCE_MANAGE);
  const staffPolicy = { kind: "capability" as const, capability: CAPABILITIES.PRESENCE_MANAGE };
  const own = { routeAccessPolicy: { kind: "authenticated" as const } };

  const sendPdf = async (
    reply: { header(name: string, value: string): unknown },
    id: number,
    disposition: "attachment" | "inline" = "attachment",
  ): Promise<Buffer> => {
    const { pdf, filename } = await renderCertificate(id);
    reply.header("content-type", "application/pdf");
    reply.header(
      "content-disposition",
      contentDisposition(filename).replace(/^attachment/, disposition),
    );
    reply.header("cache-control", "private, no-store");
    return Buffer.from(pdf);
  };

  r.get(
    "/api/certificates/participants",
    {
      ...routeAccess(staffPolicy),
      preHandler: staff,
      schema: {
        summary: "Attendance certificate review roster",
        description:
          "Event attendees with university, secured attendance, automatic eligibility, review candidacy and the awarded hours. Raw scans are preserved. Default order is surname, name, id. Optional filters: `universityId`, `q` (words matched against name, surname and university, accent-insensitive) and `status` (`review` awaiting review, `approved` eligible, `participated` with attendance or an award, `all`). `sort` (`name`, `university`, `measured`, `certified`) with `dir` reorders, ties keeping the default order. Without `limit` every matching attendee is returned; with `limit` (1-200) and `offset` the response is one page and adds `total`, the size of the set after all filters, and `counts`, the attendees per status after `universityId` and `q`, and `universities`, every university on the roster for the picker (#1083).",
        querystring: z.object({
          universityId: z.coerce.number().int().positive().optional(),
          q: z.string().trim().max(100).optional(),
          status: z.enum(PARTICIPANT_STATUSES).optional(),
          sort: z.enum(PARTICIPANT_SORTS).optional(),
          dir: z.enum(["asc", "desc"]).optional(),
          ...optionalPageQuery,
        }),
        response: {
          200: z.object({
            total: z.number().optional(),
            universities: z.array(z.object({ id: z.number(), name: z.string() })).optional(),
            counts: z
              .object({
                review: z.number(),
                approved: z.number(),
                participated: z.number(),
                all: z.number(),
              })
              .optional(),
            items: z.array(
              z.object({
                userId: z.number(),
                name: z.string(),
                surname: z.string().nullable(),
                universityId: z.number().nullable(),
                universityName: z.string().nullable(),
                eligibility: eligibilitySchema,
              }),
            ),
          }),
        },
      },
    },
    async (req) => {
      const { limit, offset, ...filters } = req.query;
      const { items, total, counts, universities } = await certificateParticipantsPage(
        req.userId as number,
        filters,
        { limit, offset },
      );
      return limit === undefined ? { items } : { items, total, counts, universities };
    },
  );

  r.get(
    "/api/certificates/participants/export.csv",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.LOGISTICS_STATS }),
      preHandler: requireCapability(CAPABILITIES.LOGISTICS_STATS),
      schema: {
        summary: "Export participant attendance and certified hours",
        description:
          "CSV of attendees with secured time or a manual award, optionally filtered by university. General format separates measured and certified hours. UDC format matches Modelo Rexistro Actividades and includes only automatic/approved awards; its hours are exactly those used on certificates. Audited and never cached (#1083, H54).",
        querystring: z.object({
          universityId: z.coerce.number().int().positive().optional(),
          format: z.enum(["general", "udc"]).default("general"),
        }),
      },
    },
    async (req, reply) =>
      sendCsv(
        reply,
        `certificate-attendance-${req.query.format}.csv`,
        await exportCertificateParticipants(req.userId as number, req.query),
      ),
  );

  r.post(
    "/api/users/:id/certificate-approval",
    {
      ...routeAccess(staffPolicy),
      preHandler: [staff, idempotencyGuard],
      schema: {
        params: idParams,
        body: z.object({
          certifiedHours: z.number().positive().max(999),
          reason: z.string().trim().min(1).max(2000),
        }),
        summary: "Approve a participant's certified hours",
        description:
          "Records a case-by-case attendance award with explicit hours and reason, without changing presence scans. The award unlocks self-service certificates and feeds university CSVs. Existing documents with different hours are revoked so their public codes cannot verify an obsolete award. Audited and serialized with issuance and account removal (#1083, H53, H54).",
        response: { 200: eligibilitySchema },
      },
    },
    async (req) =>
      approveCertificateHours(
        req.userId as number,
        req.params.id,
        req.body.certifiedHours,
        req.body.reason,
      ),
  );

  r.get(
    "/api/users/:id/certificate-evidence",
    {
      ...routeAccess(staffPolicy),
      preHandler: staff,
      schema: {
        params: idParams,
        summary: "Review attendance evidence for certificates",
        description:
          "All door and activity signals, including meals, in the existing presence timeline. Staff assess activity context before recording certified hours. Does not change the measured attendance (#1083).",
      },
    },
    async (req) => {
      await assertFixtureSubjectScope(pool, req.userId as number, req.params.id);
      return presenceTimeline(req.params.id, { actorId: req.userId as number });
    },
  );

  r.get(
    "/api/me/certificates",
    {
      config: own,
      preHandler: requireAuth,
      schema: {
        summary: "My certificate eligibility and certificates",
        description:
          "The caller's secured venue hours in the viewed edition, whether they meet the certificate policy (and why not), which certificate types are available to them now (and the reason when not) and the certificates already issued to them in every edition, each with its `edition` (#1083).",
        response: {
          200: z.object({
            settings: settingsSchema,
            eligibility: eligibilitySchema,
            certificates: z.array(certificateSchema),
            types: z.array(z.unknown()),
          }),
        },
      },
    },
    async (req) => {
      const userId = req.userId as number;
      const [settings, eligibility, certificates] = await Promise.all([
        readSettings(),
        eligibilityFor(userId),
        listForUser(userId),
      ]);
      return {
        settings,
        eligibility,
        certificates,
        types: await availableCertificateTypes(userId, true),
      };
    },
  );

  r.post(
    "/api/me/certificates",
    {
      // A participant may obtain their certificate after the edition closed.
      config: {
        routeAccessPolicy: { kind: "authenticated" as const, edition: "self-service" as const },
      },
      preHandler: [requireAuth, idempotencyGuard],
      schema: {
        body: z.object({ variant, locale }),
        summary: "Issue my certificate",
        description:
          "Issues the caller's certificate in the chosen variant (participation, hours or activities) and language, or returns the one already issued in that language. 409 with a reason when certificates are off, the venue-hours threshold is not met, the policy requires a presented project or an activities certificate has no attended activities to list. Works in the viewed edition even after it closed (#1083, H53).",
        response: { 200: certificateSchema },
      },
    },
    async (req) => issueForSelf(req.userId as number, req.body.variant, req.body.locale),
  );

  r.get(
    "/api/me/certificates/:id/pdf",
    {
      config: own,
      preHandler: requireAuth,
      schema: {
        params: idParams,
        summary: "Download my certificate",
        description:
          "The certificate's single PDF copy, with a footer carrying a verification QR, the CSV code and the generation date on every page. The first download generates it; every later download returns the same file. Only its owner can download it; a revoked certificate answers 409 (#1083).",
      },
    },
    async (req, reply) => {
      if ((await certificateOwner(req.params.id)) !== req.userId) {
        throw new ForbiddenError("Not your certificate");
      }
      return sendPdf(reply, req.params.id);
    },
  );

  r.get(
    "/api/certificates/settings",
    {
      ...routeAccess(staffPolicy),
      preHandler: staff,
      schema: {
        summary: "Certificate policy",
        description:
          "Automatic and review hours thresholds (null disables each path) and the issuer name printed on certificates. Project-presentation and event-end requirements are set per certificate type (#1083).",
        response: { 200: settingsSchema },
      },
    },
    async () => readSettings(),
  );

  r.put(
    "/api/certificates/settings",
    {
      ...routeAccess({ ...staffPolicy, edition: "current" }),
      preHandler: [staff, idempotencyGuard],
      schema: {
        body: z
          .object({
            minHours: z.number().min(0).max(999).nullable().optional(),
            minReviewHours: z.number().min(0).max(999).nullable().optional(),
            awardHours: z.number().positive().max(999).nullable().optional(),
            issuerName: z.string().trim().min(1).max(200).optional(),
            issuerTaxId: z
              .string()
              .trim()
              .max(30)
              .transform((value) => value || null)
              .nullable()
              .optional(),
          })
          .strict(),
        summary: "Update the certificate policy",
        description:
          "Changes the optional certified-hours award, automatic/review hours thresholds, or the issuer's name and tax ID (NIF; empty omits it from new documents). Already issued certificates keep what they were issued with. Audited as `certificate_settings.update` (#1083, H53).",
        response: { 200: settingsSchema },
      },
    },
    async (req) => updateSettings(req.userId as number, req.body),
  );

  r.get(
    "/api/users/:id/certificates",
    {
      ...routeAccess(staffPolicy),
      preHandler: staff,
      schema: {
        params: idParams,
        summary: "A person's certificates and eligibility",
        description:
          "Staff view of one person: their hours, whether they meet the policy and every certificate issued to them, revoked ones included (#1083).",
        response: {
          200: z.object({
            settings: settingsSchema,
            eligibility: eligibilitySchema,
            certificates: z.array(certificateSchema),
            types: z.array(z.unknown()),
          }),
        },
      },
    },
    async (req) => ({
      settings: await readSettings(),
      eligibility: await eligibilityFor(req.params.id),
      certificates: await listForUser(req.params.id),
      types: await availableCertificateTypes(req.params.id, false),
    }),
  );

  r.post(
    "/api/certificates",
    {
      ...routeAccess(staffPolicy),
      preHandler: [staff, idempotencyGuard],
      schema: {
        body: z.object({
          userId: z.number().int().positive(),
          variant,
          locale,
          overrideReason: z.string().trim().min(1).max(500).nullish(),
          certifiedHours: z.number().positive().max(999).optional(),
        }),
        summary: "Issue a certificate to a person",
        description:
          "Issues a certificate to one person. Below the policy it needs explicit `certifiedHours` and `overrideReason`, recorded on the certificate and in the audit log; without it the request answers 409 with the unmet rule. Returns the existing certificate when one is already live in that language (#1083, H53).",
        response: { 200: certificateSchema },
      },
    },
    async (req) => issueForStaff(req.userId as number, req.body),
  );

  r.post(
    "/api/certificates/bulk",
    {
      ...routeAccess(staffPolicy),
      preHandler: [staff, idempotencyGuard],
      schema: {
        body: z.object({ variant, locale }),
        summary: "Issue certificates to everyone eligible",
        description:
          "Issues the variant to every attendee who meets the policy. People who already hold a live certificate of that variant and language are counted as `existing`, everyone else as `skipped`. Manual awards remain eligible when automatic issue is off (#1083, H53).",
        response: {
          200: z.object({ issued: z.number(), existing: z.number(), skipped: z.number() }),
        },
      },
    },
    async (req) => issueInBulk(req.userId as number, req.body.variant, req.body.locale),
  );

  r.post(
    "/api/certificates/:id/revoke",
    {
      ...routeAccess(staffPolicy),
      preHandler: [staff, idempotencyGuard],
      schema: {
        params: idParams,
        body: z.object({ reason: z.string().trim().min(1).max(500) }),
        summary: "Revoke a certificate",
        description:
          "Revokes a live certificate with a reason. The public verification page then reports it as revoked and the PDF can no longer be downloaded. A certificate of another edition than the viewed one answers 404. Audited as `certificate.revoke` (#1083, H53).",
        response: { 200: certificateSchema },
      },
    },
    async (req) => revokeCertificate(req.userId as number, req.params.id, req.body.reason),
  );

  r.get(
    "/api/certificates/:id/pdf",
    {
      ...routeAccess(staffPolicy),
      preHandler: staff,
      schema: {
        params: idParams,
        summary: "Download anyone's certificate",
        description:
          "Staff download of a certificate's single PDF copy, the same file the recipient and the public viewer get. Generated on first use. A revoked certificate answers 409; a certificate of another edition than the viewed one answers 404 (#1083).",
      },
    },
    async (req, reply) => {
      await assertCertificateInViewedEdition(req.params.id);
      return sendPdf(reply, req.params.id);
    },
  );

  r.get(
    "/api/public/certificates/:code",
    {
      config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } },
      preHandler: limitVerification,
      schema: {
        params: z.object({ code: z.string().min(16).max(64) }),
        summary: "Verify a certificate",
        description:
          "Public check of a certificate by the code printed on it: whether it is valid or revoked, who it was issued to, the event and its dates, the hours only for documents that state them (the Attendance hours variant or an awarded custom type) and the SHA-256 and generation time of the stored copy, so a third party can compare the file they hold, and the `edition` it was issued in. Works for any edition, closed ones included. Never returns a DNI/NIE; a revoked certificate shows no personal data. 404 for an unknown code (also the answer for a person whose account was deleted or anonymized), 429 past 60 requests a minute from one address (#1083, H54).",
        response: {
          200: verificationSchema,
        },
      },
    },
    async (req) => verifyCode(req.params.code),
  );

  r.get(
    "/api/public/certificates/by-hash/:sha256",
    {
      config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } },
      preHandler: limitVerification,
      schema: {
        params: z.object({ sha256: z.string().regex(/^[a-f0-9]{64}$/) }),
        summary: "Find the certificate a PDF file belongs to",
        description:
          "Looks up a SHA-256 (lowercase hex) of a downloaded PDF among the stored copies of live certificates and answers like the verification by code, plus the code. The file is hashed in the browser, never uploaded. 404 when no live copy has that fingerprint, including revoked certificates, and 429 past 60 requests a minute from one address (#1083).",
        response: { 200: verificationSchema.extend({ code: z.string() }) },
      },
    },
    async (req) => verifyByHash(req.params.sha256),
  );

  r.get(
    "/api/public/certificates/:code/pdf",
    {
      config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } },
      preHandler: limitVerification,
      schema: {
        params: z.object({ code: z.string().min(16).max(64) }),
        querystring: z.object({ download: z.literal("1").optional() }),
        summary: "View the official certificate",
        description:
          "The certificate PDF itself (the same stored copy, with the CSV footer), shown inline or, with `download=1`, as an attachment (browsers such as iOS Safari cannot save an embedded PDF), for anyone holding its verification code (the code is printed on every copy). 404 for an unknown code, 409 once revoked and 429 past 60 requests a minute from one address (#1083).",
      },
    },
    async (req, reply) =>
      sendPdf(
        reply,
        await certificateIdByCode(req.params.code),
        req.query.download ? "attachment" : "inline",
      ),
  );
}
