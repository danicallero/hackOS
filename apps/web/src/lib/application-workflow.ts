import type { Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

export type ApplicationWorkspace = "review" | "waitlist" | "outbox" | "sent";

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
    ...(capabilities.review ? (["review", "waitlist"] as const) : []),
    ...(capabilities.decide ? (["outbox", "sent"] as const) : []),
  ];
}

export function defaultApplicationWorkspace(
  capabilities: ApplicationWorkspaceCapabilities,
): "builder" | ApplicationWorkspace | null {
  return availableApplicationWorkspaces(capabilities)[0] ?? null;
}

const WORKSPACE_STATUSES: Record<ApplicationWorkspace, ReadonlySet<string>> = {
  review: new Set(["review"]),
  waitlist: new Set(["waitlist"]),
  outbox: new Set(["accepted_internal", "rejected_internal", "waitlist_internal"]),
  sent: new Set(["accepted", "rejected", "confirmed", "declined", "expired"]),
};

export function statusesForWorkspace(workspace: ApplicationWorkspace): string[] {
  return [...WORKSPACE_STATUSES[workspace]];
}

/** H12-H15: sort by this, not by status key. */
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
 * The one tone table for staff views. A declined seat is the applicant's choice,
 * not a failure.
 */
export function applicationStatusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "neutral";
}

/**
 * H12-H15: whether the viewer, or the applicant they act for, still has something to do about it.
 */
export function applicationStatusNeedsAction(
  status: string,
  viewer: "staff" | "applicant",
): boolean {
  if (viewer === "applicant") return ["draft", "accepted", "waitlist"].includes(status);
  return status === "review" || status.endsWith("_internal");
}

/** H14. */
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

export type ApplicantStepState = "done" | "current" | "ended" | "upcoming";

/**
 * H12, H14, H15: the current step is the one still waiting on someone. An application that stops
 * ends on the step that stopped it, so it never reads as a place won.
 */
export function applicantTimeline(
  status: string,
): Record<"application" | "review" | "place", ApplicantStepState> {
  switch (status) {
    case "draft":
      return { application: "current", review: "upcoming", place: "upcoming" };
    case "accepted":
      return { application: "done", review: "done", place: "current" };
    case "confirmed":
      return { application: "done", review: "done", place: "done" };
    case "rejected":
      return { application: "done", review: "ended", place: "upcoming" };
    case "declined":
    case "expired":
      return { application: "done", review: "done", place: "ended" };
    default:
      return { application: "done", review: "current", place: "upcoming" };
  }
}
