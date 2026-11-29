import type { ResponseRow } from "@/lib/applications";
import type { Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

// Three workspaces instead of four: "review" also makes the internal
// accept/reject call (score → decide, no separate "decisions" tab that
// duplicated review's own row set); "outbox" is every internal decision not
// yet communicated; "sent" is every response whose decision has been
// communicated, whatever its final state (accepted/rejected/confirmed/
// declined/expired) — one filterable list instead of splitting "communication"
// and "confirmation" across two tabs that each only showed part of a status's
// lifecycle.
export type ApplicationWorkspace = "review" | "outbox" | "sent";

interface ApplicationWorkspaceCapabilities {
  manage: boolean;
  review: boolean;
  decide: boolean;
}

export function availableApplicationWorkspaces(
  capabilities: ApplicationWorkspaceCapabilities,
): Array<"builder" | ApplicationWorkspace> {
  return [
    ...(capabilities.manage ? (["builder"] as const) : []),
    ...(capabilities.review ? (["review"] as const) : []),
    ...(capabilities.decide ? (["outbox", "sent"] as const) : []),
  ];
}

/** First accessible workspace, preserving builder → review → decision priority. */
export function defaultApplicationWorkspace(
  capabilities: ApplicationWorkspaceCapabilities,
): "builder" | ApplicationWorkspace | null {
  return availableApplicationWorkspaces(capabilities)[0] ?? null;
}

const WORKSPACE_STATUSES: Record<ApplicationWorkspace, ReadonlySet<string>> = {
  // Waitlisted responses still await a decision when a place frees up (H14).
  review: new Set(["review", "waitlist"]),
  outbox: new Set(["accepted_internal", "rejected_internal", "waitlist_internal"]),
  sent: new Set(["accepted", "rejected", "confirmed", "declined", "expired"]),
};

export function rowsForWorkspace(
  rows: ResponseRow[],
  workspace: ApplicationWorkspace,
): ResponseRow[] {
  const statuses = WORKSPACE_STATUSES[workspace];
  return rows.filter((row) => statuses.has(row.status));
}

/** Status filter options for a workspace — only statuses that tab can show. */
export function statusesForWorkspace(workspace: ApplicationWorkspace): string[] {
  return [...WORKSPACE_STATUSES[workspace]];
}

/** Response statuses in workflow order (H12-H15): sort lists by this, not by key. */
export const APPLICATION_STATUS_ORDER: readonly string[] = [
  "draft",
  "review",
  "waitlist",
  "waitlist_internal",
  "accepted_internal",
  "accepted",
  "confirmed",
  "rejected_internal",
  "rejected",
  "declined",
  "expired",
];

const STATUS_TONE: Record<string, Tone> = {
  draft: "neutral",
  review: "warning",
  waitlist: "info",
  waitlist_internal: "warning",
  accepted_internal: "warning",
  rejected_internal: "warning",
  accepted: "success",
  rejected: "danger",
  confirmed: "success",
  declined: "neutral",
  expired: "warning",
};

/**
 * Staff-facing tone for a response status. A declined seat is neutral (the
 * applicant's own choice, not a failure); unsent internal decisions and
 * expiries are warnings. This is the one table: the applicant list, users
 * directory and review views previously disagreed on declined/accepted.
 */
export function applicationStatusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "neutral";
}

/** `returnOnSend` marks an unsent reject-and-return (H14). */
export function applicationStatusLabel(status: string, t: Translate, returnOnSend = false): string {
  if (status === "rejected_internal" && returnOnSend) return t("rejectedForResubmission");
  const labels: Record<string, string> = {
    draft: t("dataStatusDraft"),
    review: t("dataStatusReview"),
    waitlist: t("waitlist"),
    waitlist_internal: t("waitlistInternalOnly"),
    accepted_internal: t("acceptedInternalOnly"),
    rejected_internal: t("rejectedInternalOnly"),
    accepted: t("acceptanceSent"),
    rejected: t("rejectionSent"),
    confirmed: t("confirmed"),
    declined: t("declined"),
    expired: t("dataStatusExpired"),
  };
  return labels[status] ?? t("unknownStatus");
}

export function generatedFieldKey(label: string, existing: string[] = []): string {
  const base =
    label
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.join("_") || "question";
  if (!existing.includes(base)) return base;
  let suffix = 2;
  while (existing.includes(`${base}_${suffix}`)) suffix++;
  return `${base}_${suffix}`;
}

export function applicantTimelineState(status: string, submittedAt: string | null) {
  const decisionReached = ["accepted", "rejected", "confirmed", "declined", "expired"].includes(
    status,
  );
  return {
    application: true,
    submitted: Boolean(submittedAt),
    review: Boolean(submittedAt),
    decision: decisionReached,
    place: ["confirmed", "declined", "expired"].includes(status),
  };
}
