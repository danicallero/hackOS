import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import {
  getRequestAuthorizationContext,
  requireAuth,
  requireCapability,
  userHasAnyCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { assertFixtureSubjectScope } from "../../../lib/fixture-subject-scope.js";
import { idempotencyGuard } from "../../../lib/idempotency.js";
import {
  deleteReplacedObject,
  PHOTO_MAX_BYTES,
  photoContentType,
  photoUrl,
  profilePrefix,
  readUpload,
  sendProfileObject,
  sniffPhoto,
  uploadOperation,
} from "../../../lib/profile-files.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import { putObject } from "../../../lib/storage.js";
import { uploadPhaseTimer, withUploadTransaction } from "../../../lib/upload-phases.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from "../../../runtime/errors.js";
import { hasEventAccess } from "../../access/role.js";
import {
  photoPublishedInDirectory,
  photoPublishedOnPublicSurface,
  savedByReader,
  showPhotoOnMyProfile,
} from "../../directory/service.js";
import { helperPhotoShown, mayOpenHelper, mayOpenRequester } from "../../helpdesk/helpers.js";
import { SCANNER_ROSTER_CAPABILITIES } from "../../logistics/scanner-sync.js";

/** #934: never served from a public bucket URL; access is rechecked on every request. */

const photoParams = z.object({ id: z.coerce.number().int().positive() });
const ownPhotoQuery = z.object({ showOnProfile: z.enum(["true", "false"]).default("false") });
const photoResponse = z.object({ image: z.string().nullable() });

type PhotoGrant = (req: FastifyRequest, readerId: number, subjectId: number) => Promise<boolean>;

async function isStaffReader(req: FastifyRequest): Promise<boolean> {
  const context = getRequestAuthorizationContext(req);
  return (
    (await userHasCapability(context, CAPABILITIES.USERS_READ)) ||
    (await userHasAnyCapability(context, SCANNER_ROSTER_CAPABILITIES))
  );
}

async function staffMaySee(readerId: number, subjectId: number): Promise<boolean> {
  try {
    await assertFixtureSubjectScope(pool, readerId, subjectId);
    return true;
  } catch (err) {
    if (err instanceof AppError) return false;
    throw err;
  }
}

const READER_PHOTO_GRANTS: PhotoGrant[] = [
  async (_req, readerId, subjectId) =>
    (await savedByReader(pool, readerId, subjectId)) &&
    (await hasEventAccess(pool, readerId)) &&
    (await photoPublishedInDirectory(pool, subjectId)),
  // H44, H48
  (_req, _readerId, subjectId) => photoPublishedOnPublicSurface(pool, subjectId),
  // H63
  async (req, _readerId, subjectId) =>
    (await mayOpenHelper(req, pool, subjectId)) && (await helperPhotoShown(pool, subjectId)),
  // H64, H66
  async (req, _readerId, subjectId) =>
    (await photoPublishedInDirectory(pool, subjectId)) &&
    (await mayOpenRequester(req, pool, subjectId)),
];

/** 404 for everyone else, so a photo's existence cannot be probed. */
async function canSeePhoto(req: FastifyRequest, subjectId: number): Promise<boolean> {
  const readerId = req.userId as number;
  if (readerId === subjectId) return true;
  if (await isStaffReader(req)) return staffMaySee(readerId, subjectId);
  for (const grant of READER_PHOTO_GRANTS) {
    if (await grant(req, readerId, subjectId)) return true;
  }
  return false;
}

/** H54 removal takes the same row lock. */
async function lockPhotoOwner(
  db: Queryable,
  userId: number,
  missing: () => AppError,
): Promise<string | null> {
  const { rows } = await db.query<{ account_state: string; photo_key: string | null }>(
    `SELECT account_state, photo_key FROM users
      WHERE id = $1 AND anonymized_at IS NULL
      FOR NO KEY UPDATE`,
    [userId],
  );
  if (!rows[0]) throw missing();
  if (rows[0].account_state === "removal_pending") {
    throw new ConflictError("This account is being removed");
  }
  return rows[0].photo_key;
}

/** H8, H53 */
interface PhotoChange {
  actorId: number;
  subjectId: number;
  source: "participant" | "admin";
  missing: () => AppError;
}

async function replacePhoto(req: FastifyRequest, change: PhotoChange, showOnProfile = false) {
  const { actorId, subjectId, source, missing } = change;
  const timed = uploadPhaseTimer("profile_photo");
  const { bytes } = await timed("receive", () => readUpload(req, PHOTO_MAX_BYTES));
  const type = await timed("validate", () => {
    const sniffed = sniffPhoto(bytes);
    if (!sniffed) throw new BadRequestError("The photo must be a PNG, JPEG or WebP image");
    return sniffed;
  });
  const key = `${profilePrefix(subjectId)}photo/${uploadOperation(req)}.${type.ext}`;
  const previous = await withUploadTransaction("profile_photo", async (db, phase) => {
    const before = await phase("lock_wait", () => lockPhotoOwner(db, subjectId, missing));
    await phase("put", () => putObject(key, bytes, type.contentType));
    await phase("audit", async () => {
      await db.query(`UPDATE users SET photo_key = $2, photo_updated_at = now() WHERE id = $1`, [
        subjectId,
        key,
      ]);
      if (actorId !== subjectId) {
        await audit(db, {
          actorId,
          entityType: "user",
          entityId: subjectId,
          action: "user.photo_updated",
          before: { hasPhoto: before !== null },
          after: { hasPhoto: true },
          source,
        });
      }
      if (showOnProfile) await showPhotoOnMyProfile(db, subjectId);
    });
    return before;
  });
  await timed("cleanup", () => deleteReplacedObject(req, previous !== key ? previous : null));
  return { image: photoUrl(subjectId, key) };
}

async function clearPhoto(req: FastifyRequest, change: PhotoChange) {
  const { actorId, subjectId, source, missing } = change;
  const removed = await withTransaction(async (db) => {
    const before = await lockPhotoOwner(db, subjectId, missing);
    if (!before) return null;
    await db.query(`UPDATE users SET photo_key = NULL, photo_updated_at = NULL WHERE id = $1`, [
      subjectId,
    ]);
    if (actorId !== subjectId) {
      await audit(db, {
        actorId,
        entityType: "user",
        entityId: subjectId,
        action: "user.photo_removed",
        before: { hasPhoto: true },
        after: { hasPhoto: false },
        source,
      });
    }
    return before;
  });
  req.domainUnchanged = removed === null;
  await deleteReplacedObject(req, removed);
  return { image: null };
}

function ownChange(req: FastifyRequest): PhotoChange {
  const userId = req.userId as number;
  return {
    actorId: userId,
    subjectId: userId,
    source: "participant",
    missing: () => new UnauthorizedError(),
  };
}

async function staffChange(req: FastifyRequest, subjectId: number): Promise<PhotoChange> {
  const actorId = req.userId as number;
  await assertFixtureSubjectScope(pool, actorId, subjectId);
  return {
    actorId,
    subjectId,
    source: "admin",
    missing: () => new NotFoundError("User not found"),
  };
}

const usersWriter = routeAccess({
  kind: "capability",
  capability: CAPABILITIES.USERS_WRITE,
  edition: "global",
});

export function registerPhotoRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/me/photo",
    {
      config: routeAccess({ kind: "authenticated", edition: "global" }),
      preHandler: [requireAuth, idempotencyGuard],
      schema: {
        querystring: ownPhotoQuery,
        summary: "Upload my photo",
        description:
          "Multipart upload of the caller's account photo: PNG, JPEG or WebP (identified from the bytes, not the declared type), up to 5 MB; clients compress larger photos before uploading. Stored privately under the caller's profile prefix and served only through GET /api/users/:id/photo; the previous photo object is deleted. Returns the new `image` route. Audited without the file. `showOnProfile=true`, sent by the public profile editors, also turns on that profile's `showPhoto` in the same transaction (audited as `public_profile.updated`; 403 without event access, storing nothing); it never changes `directoryVisible`. Without it the profile is untouched. Accounts being removed (H54) are refused (#934).",
        response: { 200: photoResponse },
      },
    },
    async (req) => replacePhoto(req, ownChange(req), req.query.showOnProfile === "true"),
  );

  r.delete(
    "/api/me/photo",
    {
      config: routeAccess({ kind: "authenticated", edition: "global" }),
      preHandler: [requireAuth, idempotencyGuard],
      schema: {
        summary: "Remove my photo",
        description:
          "Clears the caller's account photo and deletes its object. Removing when there is no photo changes nothing (#934).",
        response: { 200: photoResponse },
      },
    },
    async (req) => clearPhoto(req, ownChange(req)),
  );

  r.post(
    "/api/users/:id/photo",
    {
      config: usersWriter,
      preHandler: [requireCapability(CAPABILITIES.USERS_WRITE), idempotencyGuard],
      schema: {
        params: photoParams,
        summary: "Upload a person's photo",
        description:
          "Staff replace someone's account photo from user management, with the same rules as POST /api/me/photo: PNG, JPEG or WebP identified from the bytes, up to 5 MB, stored privately under that person's profile prefix; the previous object is deleted. Returns the new `image` route. Audited as an admin change without the file. 404 for an unknown or out-of-scope account; accounts being removed (H54) answer 409 (#934, H8).",
        response: { 200: photoResponse },
      },
    },
    async (req) => replacePhoto(req, await staffChange(req, req.params.id)),
  );

  r.delete(
    "/api/users/:id/photo",
    {
      config: usersWriter,
      preHandler: [requireCapability(CAPABILITIES.USERS_WRITE), idempotencyGuard],
      schema: {
        params: photoParams,
        summary: "Remove a person's photo",
        description:
          "Staff clear someone's account photo from user management and delete its object, audited as an admin change. Removing when there is no photo changes nothing. 404 for an unknown or out-of-scope account; accounts being removed (H54) answer 409 (#934, H8).",
        response: { 200: photoResponse },
      },
    },
    async (req) => clearPhoto(req, await staffChange(req, req.params.id)),
  );

  r.get(
    "/api/users/:id/photo",
    {
      config: routeAccess({
        kind: "contextual",
        policy: "profile-photo-access",
        resource: { source: "params", field: "id" },
      }),
      preHandler: requireAuth,
      schema: {
        params: photoParams,
        summary: "Read a person's photo",
        description:
          "Streams an account photo after checking this request: the person themself, a user reader, a logistics-capability holder (scanner roster), an attendee with event access who saved the person in their diary while the person shares the photo in their public profile, or an authorized help desk reader. Any other case, and a missing photo, answer 404. The `v` query parameter only versions the URL. Cached privately for 5 minutes (#934).",
      },
    },
    async (req, reply) => {
      const subjectId = req.params.id;
      if (!(await canSeePhoto(req, subjectId))) throw new NotFoundError("Photo not found");
      const { rows } = await pool.query<{ photo_key: string | null }>(
        `SELECT photo_key FROM users WHERE id = $1 AND anonymized_at IS NULL`,
        [subjectId],
      );
      const key = rows[0]?.photo_key;
      if (!key) throw new NotFoundError("Photo not found");
      return sendProfileObject(reply, key, {
        contentType: photoContentType(key),
        cacheControl: "private, max-age=300",
      });
    },
  );
}
