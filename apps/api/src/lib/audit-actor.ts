import type { AuditEntry } from "./audit.js";
import { getRequestContext } from "./request-context.js";

export type AuditActorKind = "user" | "system" | "token" | "device" | "anonymous" | "unknown";

/** H53: only action/entity pairs whose executor is unambiguously automatic. */
export function intrinsicAuditExecutor(
  entityType: string,
  action: string,
): "system" | "device" | null {
  const systemActions: Record<string, readonly string[]> = {
    presence: ["event_end_auto_exit"],
    application_response: ["expired"],
    schedule: ["scheduled_reveal"],
    challenge: ["scheduled_reveal"],
    enterprise: ["scheduled_reveal"],
    challenge_winner_publication: ["scheduled_publish"],
    event_email_reminder: ["expired", "queued"],
    data_subject_request: [
      "export_completed",
      "export_failed",
      "deletion_completed",
      "deletion_failed",
      "fixture_scope_marked",
    ],
    announcement: ["fixture_scope_marked"],
  };
  if (systemActions[entityType]?.includes(action)) return "system";
  if (
    entityType === "wallet_pass_device" &&
    ["registered", "updated", "unregistered"].includes(action)
  )
    return "device";
  return null;
}

const TOKEN_SOURCES: readonly string[] = ["email", "email_link", "link"];

function fallbackActorKind(entry: AuditEntry, hasContext: boolean): AuditActorKind {
  if (TOKEN_SOURCES.includes(entry.source ?? "")) return "token";
  if (entry.source === "system" || (!hasContext && entry.actorId === null)) return "system";
  return entry.actorId !== null ? "user" : "anonymous";
}

const SOURCE_BY_KIND: Partial<Record<AuditActorKind, string>> = {
  system: "system",
  device: "device",
  token: "link",
};

function defaultSource(kind: AuditActorKind, hasContext: boolean): string {
  return SOURCE_BY_KIND[kind] ?? (hasContext ? "web" : "admin");
}

function actorIdFor(
  kind: AuditActorKind,
  entry: AuditEntry,
  sessionActor: number | null,
): AuditEntry["actorId"] {
  if (kind === "user") return sessionActor ?? entry.actorId;
  return kind === "token" || kind === "device" ? entry.actorId : null;
}

function initiatedByFor(
  entry: AuditEntry,
  kind: AuditActorKind,
  sessionActor: number | null,
): AuditEntry["initiatedBy"] {
  if (entry.initiatedBy !== undefined) return entry.initiatedBy;
  return kind === "system" ? (entry.actorId ?? sessionActor) : null;
}

/**
 * H53: initiator, executor and subject are separate facts; never infer identity
 * from a target. A link or Wallet device acts with a credential issued to one
 * account, so its row names that account while `actor_kind` keeps the channel.
 */
export function resolveAuditActor(entry: AuditEntry) {
  const context = getRequestContext();
  const identityFree = entry.ip === null && entry.userAgent === null;
  const sessionActor = context?.getActorId?.() ?? null;
  const intrinsic = intrinsicAuditExecutor(entry.entityType, entry.action);
  const kind: AuditActorKind = intrinsic ?? entry.actorKind ?? fallbackActorKind(entry, !!context);
  return {
    actorId: actorIdFor(kind, entry, sessionActor),
    kind,
    initiatedBy: identityFree ? null : initiatedByFor(entry, kind, sessionActor),
    source: intrinsic ?? entry.source ?? defaultSource(kind, !!context),
    requestId: identityFree ? null : (context?.requestId ?? null),
  };
}
