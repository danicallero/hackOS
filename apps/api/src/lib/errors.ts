import { EDITION_CLOSED_CODE } from "@hackos/shared/editions";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { MAINTENANCE_CODE, MAINTENANCE_STATUS } from "@hackos/shared/maintenance";

/**
 * Explicit business-error model (plan/02: "estados de error explícitos, sin
 * silencios"). Route handlers throw AppError subclasses; the global error
 * handler in app.ts maps them to a stable JSON shape:
 *
 *   { "error": { "code": "conflict", "message": "...", "details": {...} } }
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(400, "bad_request", message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(401, "unauthorized", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Missing required capability", details?: Record<string, unknown>) {
    super(403, "forbidden", message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found", details?: Record<string, unknown>) {
    super(404, "not_found", message, details);
  }
}

/** An upload over the limit that applies to it, which clients show from `maxMb` (H12, H16, H28, H44). */
export class FileTooLargeError extends AppError {
  constructor(maxBytes: number) {
    const maxMb = maxBytes / (1024 * 1024);
    super(413, "payload_too_large", `File exceeds maximum size of ${maxMb} MB`, {
      code: ERROR_REASONS.FILE_TOO_LARGE,
      maxMb,
    });
  }
}

/** State conflicts: capacity full (H11), double transition, stale badge… */
export class ConflictError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(409, "conflict", message, details);
  }
}

/**
 * A write into a closed edition (docs/multi-edition-plan.md §3). Closed
 * editions are read-only until reopened; the route guard and the database
 * trigger (migration 1001) both raise this.
 */
export class EditionClosedError extends AppError {
  constructor(eventKey: string | null) {
    super(409, EDITION_CLOSED_CODE, "This edition is closed and read-only", {
      edition: eventKey ?? undefined,
    });
  }
}

/** An installed mobile build is older than the minimum for its platform and must be updated (#999). */
export class UpgradeRequiredError extends AppError {
  constructor(details: { minBuild: number; build: number; platform?: string }) {
    super(426, "upgrade_required", "This version of the app is no longer supported", details);
  }
}

/** A database restore holds the maintenance lock; clients show a waiting screen (#539). */
export class MaintenanceError extends AppError {
  constructor(details: { phase: string; startedAt: string | null; etaAt: string | null }) {
    super(MAINTENANCE_STATUS, MAINTENANCE_CODE, "hackOS is being restored from a backup", details);
  }
}

/** A dependent provider/credential isn't configured, e.g. Apple/Google wallet signing (H28). */
export class ServiceUnavailableError extends AppError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
    /** Sent as `Retry-After` when set (#1367). */
    public readonly retryAfterSeconds?: number,
  ) {
    super(503, "service_unavailable", message, details);
  }
}

/** Rate limits, e.g. H3 verification resend (3/hour, 60s apart). */
export class TooManyRequestsError extends AppError {
  constructor(
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(429, "too_many_requests", message, { retryAfterSeconds });
  }
}
