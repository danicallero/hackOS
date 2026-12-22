import { EDITION_CLOSED_CODE } from "@hackos/shared/editions";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { MAINTENANCE_CODE, MAINTENANCE_STATUS } from "@hackos/shared/maintenance";

/**
 * Explicit business errors, never silent failures. The global handler
 * (lib/error-handler.ts) maps AppError subclasses to `{ error: { code, message,
 * details } }`.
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

/** Clients show the limit from `maxMb` (H12, H16, H28, H44). */
export class FileTooLargeError extends AppError {
  constructor(maxBytes: number) {
    const maxMb = maxBytes / (1024 * 1024);
    super(413, "payload_too_large", `File exceeds maximum size of ${maxMb} MB`, {
      code: ERROR_REASONS.FILE_TOO_LARGE,
      maxMb,
    });
  }
}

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

/** #999 */
export class UpgradeRequiredError extends AppError {
  constructor(details: { minBuild: number; build: number; platform?: string }) {
    super(426, "upgrade_required", "This version of the app is no longer supported", details);
  }
}

/** #539 */
export class MaintenanceError extends AppError {
  constructor(details: { phase: string; startedAt: string | null; etaAt: string | null }) {
    super(MAINTENANCE_STATUS, MAINTENANCE_CODE, "hackOS is being restored from a backup", details);
  }
}

/** H28 */
export class ServiceUnavailableError extends AppError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
    public readonly retryAfterSeconds?: number,
  ) {
    super(503, "service_unavailable", message, details);
  }
}

/** H3 */
export class TooManyRequestsError extends AppError {
  constructor(
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(429, "too_many_requests", message, { retryAfterSeconds });
  }
}
