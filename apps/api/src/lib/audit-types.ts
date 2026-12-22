export type AuditActorKind = "user" | "system" | "token" | "device" | "anonymous" | "unknown";

export interface AuditEntry {
  actorId: number | null;
  actorKind?: AuditActorKind;
  initiatedBy?: number | null;
  entityType: string;
  entityId: string | number;
  action: string;
  source?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  changedFields?: string[];
  ip?: string | null;
  userAgent?: string | null;
}
