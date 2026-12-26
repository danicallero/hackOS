import type { AuditEvent } from "@hackos/shared/audit-events";

export type AuditActorKind = "user" | "system" | "token" | "device" | "anonymous" | "unknown";

interface AuditFacts {
  actorId: number | null;
  actorKind?: AuditActorKind;
  initiatedBy?: number | null;
  entityId: string | number;
  source?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  changedFields?: string[];
  ip?: string | null;
  userAgent?: string | null;
}

/** H53: the pair of entity and action comes from the catalogue in `@hackos/shared/audit-events`. */
export type AuditEntry = AuditFacts & AuditEvent;
